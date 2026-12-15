/**
 * Host-side runtime for the MiniMax MCode DSH plugin.
 *
 * The runtime owns the OAuth device grant, its durable credentials record, the
 * short-lived quota snapshot, and the synchronous token cache used by the
 * pi-ai request-headers seam. It never returns a token to the browser.
 */
import {
  OAuthClient, OAuthProtocolError, TimeoutError,
  refreshToken as refreshOAuthToken, revokeToken as revokeOAuthToken, resolveOAuthConfig,
} from './oauth.mjs';
import { getQuota, QuotaError } from './quota.mjs';

export const PROVIDER_ID = 'minimax-mcode';
export const CREDENTIAL_KEY = 'minimax-mcode/oauth';
export const SUPPORTED_REGIONS = Object.freeze(['cn', 'en']);

const PAYLOAD_VERSION = 1;
const OAUTH_TIMEOUT_MS = 15_000;
const QUOTA_TIMEOUT_MS = 3_000;
const QUOTA_AUTO_REFRESH_MS = 5 * 60_000;
const QUOTA_RETRY_MS = 60_000;
const TICK_MS = 30_000;
const MAX_TOKEN_LEEWAY_MS = 5 * 60_000;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;
const finite = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Reduce an OAuth token set to the exact JSON payload we persist. Every field
 * read from a stored grant passes through this same validation, so a corrupt
 * or foreign record can never become an authenticated session.
 */
export function sanitizeGrant(value, { requireVersion = false } = {}) {
  if (!isObject(value)) return null;
  if (requireVersion && value.version !== PAYLOAD_VERSION) return null;
  const accessToken = nonempty(value.accessToken);
  const refreshToken = nonempty(value.refreshToken);
  const tokenType = value.tokenType;
  const scopes = Array.isArray(value.scopes)
    ? [...new Set(value.scopes.filter((scope) => typeof scope === 'string' && scope.length > 0))]
    : null;
  const expiresAtMs = finite(value.expiresAtMs);
  const obtainedAtMs = finite(value.obtainedAtMs);
  if (!accessToken || !refreshToken || tokenType !== 'Bearer') return null;
  if (!scopes || !scopes.includes('agent.default')) return null;
  if (expiresAtMs === null || obtainedAtMs === null || expiresAtMs <= obtainedAtMs) return null;
  if (!SUPPORTED_REGIONS.includes(value.region)) return null;
  const payload = {
    version: PAYLOAD_VERSION,
    accessToken,
    refreshToken,
    tokenType: 'Bearer',
    scopes,
    expiresAtMs,
    obtainedAtMs,
    region: value.region,
  };
  const subject = nonempty(value.subject);
  const accountId = nonempty(value.accountId);
  if (subject) payload.subject = subject;
  if (accountId) payload.accountId = accountId;
  return payload;
}

/** Read and validate a credentials record of kind "grant". Returns undefined if malformed. */
export function grantFromRecord(record) {
  if (!isObject(record) || record.kind !== 'grant' || !isObject(record.payload)) return null;
  if (record.payload.version !== PAYLOAD_VERSION) return null;
  return sanitizeGrant(record.payload, { requireVersion: true });
}

/** A user-safe OAuth failure code. Never include server descriptions or tokens. */
export function oauthFailureCode(error, signal) {
  if (signal?.aborted || error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return 'CANCELLED';
  if (error instanceof TimeoutError || error?.name === 'TimeoutError') return 'TIMEOUT';
  if (error instanceof OAuthProtocolError || error?.name === 'OAuthProtocolError') {
    if (error.httpStatus === 429) return 'RATE_LIMITED';
    if (error.code === 'access_denied') return 'ACCESS_DENIED';
    if (error.code === 'expired_token') return 'EXPIRED_TOKEN';
    if (error.code === 'invalid_token_response' || error.code === 'invalid_json_response' || error.code === 'invalid_device_authorization_response') return 'MALFORMED_RESPONSE';
    if (Number.isInteger(error.httpStatus) && error.httpStatus >= 500) return 'HTTP_ERROR';
    const code = String(error.code || 'OAUTH_ERROR').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    return code || 'OAUTH_ERROR';
  }
  return 'NETWORK_ERROR';
}

function isDefinitiveAuthFailure(error) {
  if (!(error instanceof OAuthProtocolError)) return false;
  if (error.code === 'invalid_json_response') return false;
  if (error.httpStatus === 429 || (Number.isInteger(error.httpStatus) && error.httpStatus >= 500)) return false;
  if (['invalid_grant', 'invalid_token', 'access_denied', 'expired_token', 'unauthorized_client', 'invalid_scope', 'invalid_token_response'].includes(error.code)) return true;
  return Number.isInteger(error.httpStatus) && error.httpStatus >= 400 && error.httpStatus < 500;
}

/** Map module errors to stable, public UI codes. */
export function quotaFailureCode(error) {
  if (error instanceof QuotaError) {
    if (error.code === 'HTTP_ERROR') {
      if (error.status === 401) return 'AUTH_EXPIRED';
      if (error.status === 429) return 'RATE_LIMITED';
      if (error.status === undefined) return 'TIMEOUT';
      return 'HTTP_ERROR';
    }
    if (error.code === 'API_ERROR' || error.code === 'AUTH_EXPIRED' || error.code === 'MALFORMED_RESPONSE') return error.code;
    if (error.code === 'ABORTED') return 'ABORTED';
    return 'QUOTA_ERROR';
  }
  return 'NETWORK_ERROR';
}

function quotaNeedsReauth(error) {
  if (!(error instanceof QuotaError)) return false;
  return error.code === 'AUTH_EXPIRED' || (error.code === 'HTTP_ERROR' && error.status === 401);
}

/**
 * Create the host runtime. All I/O dependencies are injectable so the complete
 * flow can be exercised without touching the network or a real credential store.
 *
 * @param {object} [options]
 * @param {{region?: 'cn'|'en'}} [options.config]
 * @param {object} [options.credentials] credentials service (readRecord/modifyRecord/deleteRecord)
 * @param {Function} [options.fetchImpl] fetch implementation
 * @param {Function} [options.now] wall clock in milliseconds
 * @param {Function} [options.sleep] sleep(ms) for device polling
 * @param {object} [options.logger] logger with optional warn/info methods
 */
export function createRuntime(options = {}) {
  const config = options.config ?? {};
  const region = config.region ?? 'cn';
  if (!SUPPORTED_REGIONS.includes(region)) throw new TypeError('minimax-mcode: config.region must be "cn" or "en".');
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new TypeError('minimax-mcode: a fetch implementation is required.');
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const logger = options.logger ?? console;
  const tickMs = finite(options.tickMs) && options.tickMs > 0 ? options.tickMs : TICK_MS;
  const autoQuotaMs = finite(options.autoQuotaMs) && options.autoQuotaMs >= 0 ? options.autoQuotaMs : QUOTA_AUTO_REFRESH_MS;

  let credentials = options.credentials ?? null;
  let initialized = false;
  let initPromise = null;
  let started = false;
  let disposed = false;
  let ticker = null;

  let grantState = null;
  let authenticated = false;
  let accessToken = null;
  let reauthRequired = false;
  let credentialError = null;
  let lastLoginError = null;
  let quota = null;
  let quotaFetchedAtMs = null;
  let quotaError = null;

  let pending = null;
  let loginAbort = null;
  let loginSequence = 0;
  let loginInFlight = false;

  // stateEpoch invalidates results from operations that belonged to a previous
  // sign-in session (logout, a new login, or disposal).
  let stateEpoch = 0;
  let tokenRefreshPromise = null;
  let quotaFetchPromise = null;
  let quotaController = null;
  let lastQuotaAttemptMs = 0;
  const tokenControllers = new Set();

  const warn = (safeText) => {
    try { (logger.warn ?? logger.info)?.call(logger, '[minimax-mcode] ' + safeText); } catch { /* logging must never break a flow */ }
  };

  function oauthConfig(extra = {}) {
    return resolveOAuthConfig({ region, fetchImpl, timeoutMs: OAUTH_TIMEOUT_MS, sleep, now, ...extra });
  }
  function oauthClient() {
    return new OAuthClient({ region, fetchImpl, timeoutMs: OAUTH_TIMEOUT_MS, sleep, now });
  }

  function publicPending() {
    if (!pending) return null;
    const result = {
      userCode: pending.userCode,
      verificationUri: pending.verificationUri,
      expiresAtMs: pending.expiresAtMs,
      intervalSec: pending.intervalSec,
    };
    if (pending.verificationUriComplete) result.verificationUriComplete = pending.verificationUriComplete;
    return result;
  }

  /** Everything the browser may see. Never add a grant, verifier, device code or token here. */
  function getStatus() {
    return {
      ok: true,
      authenticated,
      region,
      pendingLogin: publicPending(),
      lastLoginError,
      credentialError,
      reauthRequired,
      quota,
      quotaFetchedAtMs,
      quotaError,
    };
  }

  function tokenLeeway(grant) {
    return Math.min(MAX_TOKEN_LEEWAY_MS, Math.floor(Math.max(0, grant.expiresAtMs - grant.obtainedAtMs) / 5));
  }
  function refreshDue(grant) {
    return now() >= grant.expiresAtMs - tokenLeeway(grant);
  }

  function markReauth() {
    reauthRequired = true;
    accessToken = null;
    quotaError = null;
    quota = null;
    quotaFetchedAtMs = null;
  }

  /**
   * Cancel pending work from a replaced session. Promise identities stay in
   * their own closures, so their finishers cannot clear a newer operation.
   */
  function beginNewSession() {
    stateEpoch += 1;
    const epoch = stateEpoch;
    for (const controller of tokenControllers) controller.abort();
    tokenControllers.clear();
    tokenRefreshPromise = null;
    quotaFetchPromise = null;
    if (quotaController) quotaController.abort();
    quotaController = null;
    return epoch;
  }

  async function refreshSession({ force = false } = {}) {
    if (tokenRefreshPromise) return tokenRefreshPromise;
    const current = grantState;
    if (!current || !authenticated || reauthRequired) return false;
    if (!force && accessToken && !refreshDue(current)) return true;
    const epoch = stateEpoch;
    const controller = new AbortController();
    tokenControllers.add(controller);
    const task = (async () => {
      try {
        const refreshed = await refreshOAuthToken(oauthConfig({ signal: controller.signal }), current.refreshToken, current);
        if (disposed || epoch !== stateEpoch) return false;
        const payload = sanitizeGrant(refreshed, { requireVersion: false });
        if (!payload) {
          markReauth();
          return false;
        }
        try {
          await credentials.modifyRecord(CREDENTIAL_KEY, async () => {
            // A refresh that raced with logout or a new sign-in must not
            // overwrite that newer decision.
            if (disposed || epoch !== stateEpoch) return undefined;
            return { kind: 'grant', payload };
          });
        } catch {
          // The refreshed token can still serve this process. Report only a
          // safe diagnostic; a later restart will ask for a new sign-in.
          warn('refreshed credentials could not be persisted (CREDENTIAL_WRITE_FAILED)');
        }
        if (disposed || epoch !== stateEpoch) return false;
        grantState = payload;
        authenticated = true;
        reauthRequired = false;
        credentialError = null;
        accessToken = payload.accessToken;
        return true;
      } catch (error) {
        if (disposed || epoch !== stateEpoch) return false;
        if (controller.signal.aborted) return false;
        if (isDefinitiveAuthFailure(error)) {
          warn('OAuth refresh requires a new sign-in (' + oauthFailureCode(error) + ')');
          markReauth();
        } else {
          const code = oauthFailureCode(error, controller.signal);
          warmQuotaAfterTransientRefresh(code);
        }
        return false;
      }
    })();
    tokenRefreshPromise = task;
    const release = () => {
      tokenControllers.delete(controller);
      if (tokenRefreshPromise === task) tokenRefreshPromise = null;
    };
    task.then(release, release);
    return task;
  }

  function warmQuotaAfterTransientRefresh(code) {
    if (accessToken && now() >= grantState.expiresAtMs) accessToken = null;
    if (!accessToken) quotaError = code;
  }

  /**
   * Single-flight quota fetch. On an authentication failure, refresh once and
   * retry; only a second authentication failure requires a new sign-in.
   */
  function refreshQuota() {
    if (quotaFetchPromise) return quotaFetchPromise;
    if (disposed || !authenticated || reauthRequired || !grantState) return Promise.resolve();
    const epoch = stateEpoch;
    const controller = new AbortController();
    const task = (async () => {
      quotaController = controller;
      try {
        let token = accessToken;
        if (!token || refreshDue(grantState)) {
          await refreshSession({ force: false });
          if (disposed || epoch !== stateEpoch || reauthRequired || !authenticated) return;
          token = accessToken;
        }
        if (!token) return;
        let view;
        try {
          view = await getQuota({ token, region, fetch: fetchImpl, timeoutMs: QUOTA_TIMEOUT_MS, signal: controller.signal });
        } catch (error) {
          if (disposed || epoch !== stateEpoch) return;
          if (controller.signal.aborted) return;
          if (!quotaNeedsReauth(error)) throw error;
          const refreshed = await refreshSession({ force: true });
          if (disposed || epoch !== stateEpoch || !refreshed || reauthRequired || !accessToken) return;
          token = accessToken;
          view = await getQuota({ token, region, fetch: fetchImpl, timeoutMs: QUOTA_TIMEOUT_MS, signal: controller.signal });
        }
        if (disposed || epoch !== stateEpoch) return;
        quota = view;
        quotaFetchedAtMs = now();
        quotaError = null;
      } catch (error) {
        if (disposed || epoch !== stateEpoch) return;
        if (controller.signal.aborted) return;
        if (quotaNeedsReauth(error)) {
          markReauth();
          return;
        }
        const code = quotaFailureCode(error);
        quotaError = code;
        warn('quota request failed (' + code + ')');
      }
    })();
    quotaFetchPromise = task;
    const release = () => {
      if (quotaController === controller) quotaController = null;
      if (quotaFetchPromise === task) quotaFetchPromise = null;
    };
    task.then(release, release);
    lastQuotaAttemptMs = now();
    return task;
  }

  async function initialize() {
    if (initPromise) return initPromise;
    if (!credentials) return;
    const epoch = stateEpoch;
    initPromise = (async () => {
      let record;
      try {
        record = await credentials.readRecord(CREDENTIAL_KEY);
      } catch {
        if (disposed || epoch !== stateEpoch) return;
        credentialError = 'CREDENTIAL_READ_FAILED';
        warn('could not read OAuth credentials (CREDENTIAL_READ_FAILED)');
        return;
      }
      // A sign-in or sign-out that began while this read was pending is newer.
      if (disposed || epoch !== stateEpoch || loginInFlight || pending) return;
      if (record === undefined || record === null) return;
      const grant = grantFromRecord(record);
      if (!grant || grant.region !== region) {
        credentialError = grant ? 'REGION_MISMATCH' : 'CREDENTIAL_INVALID';
        return;
      }
      grantState = grant;
      authenticated = true;
      credentialError = null;
      accessToken = now() < grant.expiresAtMs ? grant.accessToken : null;
      if (!accessToken || refreshDue(grant)) await refreshSession();
      if (disposed || !authenticated || reauthRequired) return;
      if (accessToken) void refreshQuota();
    })().catch(() => {
      credentialError = 'CREDENTIAL_READ_FAILED';
      warn('could not initialize OAuth credentials');
    }).finally(() => { initialized = true; });
    return initPromise;
  }

  function attachCredentials(service) {
    if (!service || service === credentials) return;
    credentials = service;
    if (credentialError === 'CREDENTIALS_UNAVAILABLE') credentialError = null;
    if (!disposed) void initialize();
  }

  async function login() {
    if (disposed) return { ok: false, error: { code: 'UNAVAILABLE' } };
    if (pending) return { ok: true, status: getStatus() };
    if (loginInFlight) return { ok: true, status: getStatus() };
    if (!credentials) return { ok: false, error: { code: 'CREDENTIALS_UNAVAILABLE' } };
    const sequence = ++loginSequence;
    const controller = new AbortController();
    loginAbort = controller;
    loginInFlight = true;
    lastLoginError = null;
    credentialError = null;
    try {
      const client = oauthClient();
      const authorization = await client.startDeviceAuthorization({ signal: controller.signal });
      loginInFlight = false;
      if (disposed || sequence !== loginSequence || controller.signal.aborted) {
        return { ok: true, status: getStatus() };
      }
      pending = {
        userCode: authorization.userCode,
        verificationUri: authorization.verificationUri,
        ...(authorization.verificationUriComplete ? { verificationUriComplete: authorization.verificationUriComplete } : {}),
        expiresAtMs: authorization.expiresAtMs,
        intervalSec: authorization.intervalSec,
      };
      void pollForGrant(client, authorization, sequence, controller.signal);
      return { ok: true, status: getStatus() };
    } catch (error) {
      loginInFlight = false;
      if (loginAbort === controller) loginAbort = null;
      if (disposed || sequence !== loginSequence || controller.signal.aborted) return { ok: true, status: getStatus() };
      const code = oauthFailureCode(error, controller.signal);
      warn('could not start device authorization (' + code + ')');
      return { ok: false, error: { code } };
    }
  }

  async function pollForGrant(client, authorization, sequence, signal) {
    try {
      const tokenSet = await client.pollDeviceToken(authorization, { signal });
      if (disposed || sequence !== loginSequence || signal.aborted) return;
      const payload = sanitizeGrant(tokenSet);
      if (!payload) {
        pending = null;
        loginAbort = null;
        lastLoginError = 'MALFORMED_RESPONSE';
        return;
      }
      // Invalidate old refreshes before writing so they cannot overwrite the new grant.
      const epoch = beginNewSession();
      pending = null;
      loginAbort = null;
      try {
        await credentials.modifyRecord(CREDENTIAL_KEY, async () => {
          if (disposed || epoch !== stateEpoch) return undefined;
          return { kind: 'grant', payload };
        });
      } catch {
        if (disposed || epoch !== stateEpoch) return;
        lastLoginError = 'CREDENTIAL_WRITE_FAILED';
        warn('could not save OAuth credentials (CREDENTIAL_WRITE_FAILED)');
        return;
      }
      if (disposed || epoch !== stateEpoch || sequence !== loginSequence) return;
      grantState = payload;
      authenticated = true;
      reauthRequired = false;
      credentialError = null;
      lastLoginError = null;
      accessToken = payload.accessToken;
      quota = null;
      quotaFetchedAtMs = null;
      quotaError = null;
      lastQuotaAttemptMs = 0;
      void refreshQuota();
    } catch (error) {
      if (disposed) return;
      if (sequence !== loginSequence || signal.aborted) return;
      pending = null;
      loginAbort = null;
      const code = oauthFailureCode(error, signal);
      lastLoginError = code;
      if (code !== 'CANCELLED') warn('device authorization did not complete (' + code + ')');
    }
  }

  async function cancelLogin() {
    loginSequence += 1;
    if (loginAbort) loginAbort.abort();
    loginAbort = null;
    pending = null;
    loginInFlight = false;
    return { ok: true, status: getStatus() };
  }

  async function logout() {
    if (disposed) return { ok: true, status: getStatus() };
    // Stop a pending sign-in too: signing out means no login may complete after it.
    loginSequence += 1;
    if (loginAbort) loginAbort.abort();
    loginAbort = null;
    pending = null;
    loginInFlight = false;
    const refresh = grantState ? grantState.refreshToken : null;
    beginNewSession();
    // End the local session before any await so a ticking refresh or quota
    // request can never observe the old grant while revocation is pending.
    grantState = null;
    authenticated = false;
    reauthRequired = false;
    credentialError = null;
    lastLoginError = null;
    accessToken = null;
    quota = null;
    quotaFetchedAtMs = null;
    quotaError = null;
    lastQuotaAttemptMs = 0;
    let deleteFailed = false;
    try {
      await credentials.deleteRecord(CREDENTIAL_KEY);
    } catch {
      deleteFailed = true;
      warn('could not delete the OAuth credentials record (CREDENTIAL_DELETE_FAILED)');
    }
    let revokeFailed = false;
    if (refresh) {
      try {
        await revokeOAuthToken(oauthConfig(), refresh);
      } catch (error) {
        // invalid_token is already treated as success by the OAuth module.
        revokeFailed = true;
        warn('OAuth token revocation failed (' + oauthFailureCode(error) + ')');
      }
    }
    if (deleteFailed) return { ok: false, error: { code: 'CREDENTIAL_DELETE_FAILED' } };
    if (revokeFailed) return { ok: false, error: { code: 'REVOKE_FAILED' } };
    return { ok: true, status: getStatus() };
  }

  async function refresh() {
    if (disposed) return { ok: true, status: getStatus() };
    if (authenticated && !reauthRequired) await refreshQuota();
    return { ok: true, status: getStatus() };
  }

  /**
   * Synchronous pi-ai request-headers contributor. Only this route is touched.
   * Throwing (not awaiting) is intentional: this seam is a synchronous waterfall.
   */
  function authorizeHeaders(request, headers) {
    if (request?.provider !== PROVIDER_ID) return;
    if (authenticated && accessToken && !reauthRequired && grantState && now() < grantState.expiresAtMs) {
      headers.set('authorization', 'Bearer ' + accessToken);
      return;
    }
    if (authenticated && !reauthRequired) {
      throw new Error('MiniMax MCode is refreshing its sign-in token. Try again shortly, or open Settings → MiniMax MCode.');
    }
    throw new Error('MiniMax MCode is not signed in. Open Settings → MiniMax MCode and sign in first.');
  }

  function tick() {
    if (disposed || !authenticated || !grantState || reauthRequired) return;
    if (!accessToken && grantState && now() < grantState.expiresAtMs) accessToken = grantState.accessToken;
    if (!accessToken || refreshDue(grantState)) {
      void refreshSession().then((ok) => {
        if (ok && !disposed && authenticated && !reauthRequired && quota === null) void refreshQuota();
      });
      return;
    }
    const stale = quota === null || quotaFetchedAtMs === null || now() - quotaFetchedAtMs >= autoQuotaMs;
    if (stale && !quotaFetchPromise && now() - lastQuotaAttemptMs >= QUOTA_RETRY_MS) void refreshQuota();
  }

  function start() {
    if (started || disposed) return;
    started = true;
    if (!credentials) credentialError = 'CREDENTIALS_UNAVAILABLE';
    if (credentials) void initialize();
    ticker = setInterval(tick, tickMs);
    if (ticker && typeof ticker.unref === 'function') ticker.unref();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (ticker) clearInterval(ticker);
    ticker = null;
    loginSequence += 1;
    if (loginAbort) loginAbort.abort();
    loginAbort = null;
    pending = null;
    beginNewSession();
  }

  return {
    start, dispose, attachCredentials, getStatus, login, cancelLogin, logout, refresh,
    authorizeHeaders,
    // Read-only convenience for diagnostics/tests; not exposed over HTTP.
    get accessTokenCache() { return accessToken; },
  };
}
