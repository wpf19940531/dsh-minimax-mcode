/** MiniMax MCode public OAuth client (RFC 8628 + PKCE), with no storage or UI side effects. */
import { createHash, randomBytes } from "node:crypto";

export const CLIENT_ID = "mcode-public";
export const SCOPE = "agent.default";
export const AUDIENCE = "agent-backend";
export const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";
export const ACCOUNT_BASES = Object.freeze({ cn: "https://account.minimax.cn", en: "https://account.minimax.io" });
export const OAUTH_PATHS = Object.freeze({ deviceAuthorizationEndpoint: "/oauth2/device/code", tokenEndpoint: "/oauth2/token", revocationEndpoint: "/oauth2/revoke" });
export const DEFAULT_TIMEOUT_MS = 30_000;
export const SLOW_DOWN_INCREMENT_MS = 5_000;

export class OAuthProtocolError extends Error {
  constructor(code, message, { status, httpStatus, oauthError } = {}) {
    // Never include raw token responses, parsed error descriptions, or credentials here.
    super(message ?? "The OAuth server rejected the request.", { cause: oauthError });
    this.name = "OAuthProtocolError";
    this.code = code;
    const statusCode = httpStatus ?? status;
    if (statusCode !== undefined) this.httpStatus = statusCode;
    if (oauthError !== undefined) this.cause = oauthError;
  }
}

export class TimeoutError extends Error {
  constructor(timeoutMs, { phase, cause } = {}) {
    super("The OAuth request did not complete within " + timeoutMs + " ms.", { cause });
    this.name = "TimeoutError";
    this.timeoutMs = timeoutMs;
    if (phase !== undefined) this.phase = phase;
  }
}

/** Resolve account endpoints. Endpoint overrides are HTTPS-only and must not embed credentials or fragments. */
export function resolveOAuthConfig({ region = "cn", env = process.env, signal, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, sleep, now = () => Date.now(), random = randomBytes, previousGrant } = {}) {
  if (!Object.hasOwn(ACCOUNT_BASES, region)) throw new TypeError("OAuth region must be cn or en.");
  const base = ACCOUNT_BASES[region];
  const envNames = {
    deviceAuthorizationEndpoint: "MCODE_OAUTH_DEVICE_AUTHORIZATION_ENDPOINT",
    tokenEndpoint: "MCODE_OAUTH_TOKEN_ENDPOINT",
    revocationEndpoint: "MCODE_OAUTH_REVOCATION_ENDPOINT",
  };
  const names = Object.values(envNames);
  const configured = names.map((name) => env?.[name]?.trim());
  if (configured.some(Boolean) && !configured.every(Boolean)) {
    throw new TypeError("Shared MCode OAuth requires all three public OAuth endpoints to be configured.");
  }
  const endpoints = {};
  for (const [key, name] of Object.entries(envNames)) {
    const raw = env?.[name]?.trim();
    if (!raw) { endpoints[key] = base + OAUTH_PATHS[key]; continue; }
    if (raw.includes("#") || /^https:\/\/[^/@?]*@/i.test(raw)) {
      throw new TypeError("OAuth endpoints must be HTTPS URLs with no userinfo or fragment.");
    }
    let url;
    try { url = new URL(raw); } catch { throw new TypeError("OAuth endpoint is not a valid URL."); }
    if (url.protocol !== "https:" || url.username || url.password || url.hash) {
      throw new TypeError("OAuth endpoints must be HTTPS URLs with no userinfo or fragment.");
    }
    endpoints[key] = url.toString();
  }
  return { region, ...endpoints, signal, fetchImpl, timeoutMs, sleep, now, random, previousGrant };
}

/** 32 bytes of CSPRNG data, encoded as unpadded base64url. */
export function createPkcePair(random = randomBytes) {
  const bytes = random(32);
  const verifier = Buffer.from(bytes).toString("base64url");
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32 || verifier.length !== 43 || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) {
    throw new TypeError("PKCE randomness must provide 32 bytes.");
  }
  const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
  return { verifier, challenge, method: "S256" };
}

function objectValue(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : undefined;
}
function nonemptyString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
function positiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}
function decodeJwtBody(token) {
  const pieces = token.split(".");
  if (pieces.length !== 3 || !pieces[1]) return undefined;
  try {
    return objectValue(JSON.parse(Buffer.from(pieces[1], "base64url").toString("utf8")));
  } catch { return undefined; }
}
function scopesFrom(value) {
  return typeof value === "string" ? value.split(/\s+/u).filter(Boolean)
    : Array.isArray(value) && value.every((item) => typeof item === "string") ? [...value] : undefined;
}

/** Validate a successful OAuth token body and produce a provider-neutral token set. */
export function validateTokenResponse(body, { region, nowMs = Date.now(), previousRefreshToken } = {}) {
  if (!Object.hasOwn(ACCOUNT_BASES, region)) throw new TypeError("region must be cn or en.");
  if (!Number.isFinite(nowMs)) throw new TypeError("nowMs must be finite.");
  const payload = objectValue(body);
  const accessToken = nonemptyString(payload?.access_token);
  const hasRefreshField = payload?.refresh_token !== undefined;
  const refresh_token = hasRefreshField ? nonemptyString(payload.refresh_token) : undefined;
  const refreshToken = hasRefreshField ? refresh_token : nonemptyString(previousRefreshToken);
  const expiresIn = positiveNumber(payload?.expires_in);
  const jwt = accessToken ? decodeJwtBody(accessToken) : undefined;
  const rawScopes = payload?.scope ?? jwt?.scope ?? jwt?.scp;
  const jwtScopes = scopesFrom(jwt?.scope ?? jwt?.scp);
  const scopes = scopesFrom(rawScopes);
  if (!scopes?.includes(SCOPE) || (jwtScopes && !jwtScopes.includes(SCOPE))) {
    throw new OAuthProtocolError("invalid_token_response", "The OAuth token does not grant the required scope.");
  }
  if (!accessToken || !refreshToken || nonemptyString(payload?.token_type)?.toLowerCase() !== "bearer" || !expiresIn || !scopes?.includes(SCOPE)) {
    throw new OAuthProtocolError("invalid_token_response", "The OAuth token response failed validation.");
  }
  const expiresAtMs = nowMs + expiresIn * 1000;
  const subject = nonemptyString(jwt?.sub);
  const accountId = nonemptyString(jwt?.account_id);
  return { accessToken, refreshToken, tokenType: "Bearer", scopes, expiresAtMs, obtainedAtMs: nowMs, ...(subject ? { subject } : {}), ...(accountId ? { accountId } : {}), region };
}

/** Preserve optional/OIDC-derived fields only when a refresh rotates the refresh token. */
function mergeRefresh(grant, previous) {
  const sameRefreshToken = grant.refreshToken === previous.refreshToken;
  const merged = { ...grant };
  if (sameRefreshToken) {
    if (typeof previous.subject === "string" && previous.subject.trim() && !merged.subject) merged.subject = previous.subject;
    if (typeof previous.accountId === "string" && previous.accountId.trim() && !merged.accountId) merged.accountId = previous.accountId;
  }
  merged.refreshTokenRotated = !sameRefreshToken;
  return merged;
}

function responseError(status, error, hasOAuthError) {
  return new OAuthProtocolError(error ?? "oauth_request_failed", undefined, { status, oauthError: hasOAuthError ? error : undefined });
}

function timerPromise(promise, timeoutMs, { signal, phase, controller }) {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer;
    const finish = (fn, value) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener("abort", abort); fn(value); };
    const abort = () => finish(reject, signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
    timer = setTimeout(() => { controller.abort(new TimeoutError(timeoutMs, { phase })); finish(reject, controller.signal.reason); }, timeoutMs);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    // Promise.resolve also attaches a handler to fetch's late settle after cancellation.
    Promise.resolve(promise).then((value) => finish(resolve, value), (error) => finish(reject, error));
  });
}

function absoluteTime(value, nowMs) {
  if (value === undefined) return undefined;
  if (value < 1e12) return value;
  const seconds = value - nowMs;
  return seconds > 0 ? Math.ceil(seconds / 1e3) : undefined;
}

function positiveInterval(value) {
  return value !== undefined && value >= 0 ? value : undefined;
}

/** POST form data, inspect a JSON object when supplied, and never echo response bodies. */
async function formRequest(config, endpoint, fields, { phase, allowOAuthError = false, allowEmptySuccess = false } = {}) {
  const { fetchImpl = fetch, timeoutMs, signal, now } = config;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
  const onAbortThrow = () => { throw signal.reason ?? new DOMException("The operation was aborted.", "AbortError"); };
  if (signal?.aborted) onAbortThrow();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const response = await timerPromise(controller.signal.aborted ? Promise.resolve() : (async () => {
      // Invoke fetch in an async continuation so synchronous throws are timed race rejections too.
      const result = await Promise.resolve().then(() => fetchImpl(endpoint, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(fields),
        signal: controller.signal,
      }));
      if (typeof result?.text !== "function") throw new OAuthProtocolError("invalid_json_response");
      const text = await result.text();
      return { result, text };
    })(), timeoutMs, { signal, phase, controller });
    signal?.throwIfAborted();
    if (!Number.isInteger(response.result.status) || response.result.status < 100 || response.result.status > 599) {
      throw new OAuthProtocolError("invalid_json_response");
    }
    const raw = response.text;
    const parsed = raw.trim() ? (() => { try { return objectValue(JSON.parse(raw)); } catch { return undefined; } })() : undefined;
    const httpStatus = response.result.status;
    if (parsed === undefined) {
      if (allowEmptySuccess && response.result.ok && !raw.trim()) return { ok: true, status: httpStatus, body: {} };
      throw new OAuthProtocolError("invalid_json_response", undefined, { status: httpStatus });
    }
    // Token responses can carry OAuth errors (e.g. authorization_pending) with a non-2xx status.
    const code = nonemptyString(parsed.error);
    if (allowOAuthError && code) return { ok: false, status: httpStatus, body: parsed, error: code };
    if (!response.result.ok) {
      if (code) throw responseError(httpStatus, code, true);
      throw new OAuthProtocolError("invalid_json_response", undefined, { status: httpStatus });
    }
    if (code) throw responseError(httpStatus, code, true);
    return { ok: true, status: httpStatus, body: parsed };
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Begin a device authorization. One call: the returned verifier must be kept in memory for polling, never persisted in config or logs. */
export async function startDeviceAuthorization(config) {
  const { now, random } = config;
  const { verifier, challenge, method } = createPkcePair(random);
  const startedAt = now();
  if (!Number.isFinite(startedAt)) throw new TypeError("now() must return milliseconds.");
  const response = await formRequest(config, config.deviceAuthorizationEndpoint, {
    client_id: CLIENT_ID, scope: SCOPE, audience: AUDIENCE, code_challenge: challenge, code_challenge_method: method,
  }, { phase: "device_authorization" });
  const body = response.body;
  const userCode = nonemptyString(body.user_code);
  const deviceCode = nonemptyString(body.device_code);
  const legacyExpiry = positiveNumber(body.expired_in);
  const validRefresh = positiveNumber(body.expires_in);
  const verificationUri = nonemptyString(body.verification_uri) ?? nonemptyString(body.verification_url);
  if (body.device_code !== undefined && !deviceCode) throw new OAuthProtocolError("invalid_device_authorization_response");
  const relativeLegacyExpiry = legacyExpiry !== undefined && legacyExpiry < 1e12 ? legacyExpiry : undefined;
  const hasAbsoluteLegacyExpiry = legacyExpiry !== undefined && !relativeLegacyExpiry;
  const legacyPolling = !deviceCode && !!userCode && !!verificationUri &&
    (legacyExpiry !== undefined || (body.expired_in === undefined && validRefresh !== undefined));
  const code = deviceCode ?? (legacyPolling ? userCode : undefined);
  const absoluteExpiry = absoluteTime(legacyExpiry ?? validRefresh, now());
  const expiresInSec = legacyPolling ? relativeLegacyExpiry ?? absoluteExpiry : absoluteTime(legacyExpiry ?? validRefresh, now());
  const interval = positiveInterval(body.interval);
  const intervalSec = legacyPolling && interval !== undefined ? interval / 1000 : interval ?? 5;
  if (body.interval !== undefined && interval === undefined) throw new OAuthProtocolError("invalid_device_authorization_response");
  if (!code || !userCode || !verificationUri || expiresInSec === undefined || (legacyPolling && (!Number.isFinite(intervalSec) || intervalSec <= 0))) {
    throw new OAuthProtocolError("invalid_device_authorization_response");
  }
  const verificationUriComplete = nonemptyString(body.verification_uri_complete);
  return {
    deviceCode: code, codeVerifier: verifier, ...(legacyPolling ? { tokenPollingParameter: "user_code" } : {}),
    userCode, verificationUri, ...(verificationUriComplete || legacyPolling ? { verificationUriComplete: verificationUriComplete ?? verificationUri } : {}),
    expiresInSec, intervalSec, expiresAtMs: startedAt + expiresInSec * 1000, region: config.region,
  };
}

/** Race a host sleep against cancellation; wake promptly on AbortSignal. */
function waitPoll(sleep, ms, signal) {
  if (!signal) return sleep(ms);
  throwableIfAborted(signal);
  return new Promise((resolve, reject) => {
    let done = false;
    let timer;
    const settle = (fn, value) => { if (done) return; done = true; clearTimeout(timer); signal.removeEventListener("abort", abort); fn(value); };
    const abort = () => settle(reject, signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    // Do not unref the fallback: it releases a host sleep that ignores AbortSignal.
    timer = setTimeout(() => settle(resolve, undefined), Math.min(ms, 2_147_483_647));
    Promise.resolve().then(() => sleep(ms)).then((value) => settle(resolve, value), (error) => settle(reject, error));
  });
}
function throwableIfAborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
}

export async function pollDeviceToken(config, authorization, { signal = config.signal } = {}) {
  const { now, sleep, region } = config;
  const legacy = typeof authorization?.userCode === "string" && typeof authorization?.deviceCode !== "string" && authorization.userCode.trim().length > 0;
  const pollingCode = legacy ? authorization.userCode : authorization?.deviceCode;
  if (typeof sleep !== "function" || !Number.isFinite(authorization?.intervalSec) || authorization.intervalSec < 0 || !Number.isFinite(authorization.expiresInSec) || authorization.expiresInSec <= 0 || !nonemptyString(pollingCode)) {
    throw new TypeError("Invalid device authorization.");
  }
  const maxExpiry = now() + authorization.expiresInSec * 1000;
  let deadline = maxExpiry;
  if (Number.isFinite(authorization.expiresAtMs)) deadline = Math.min(deadline, authorization.expiresAtMs);
  let intervalMs = authorization.intervalSec * 1000;
  for (;;) {
    throwableIfAborted(signal);
    if (now() >= deadline) throw new OAuthProtocolError("expired_token", "The OAuth device authorization expired.");
    const pollingField = legacy ? { user_code: pollingCode } : { device_code: pollingCode };
    let response;
    try {
      response = await formRequest({ ...config, signal }, config.tokenEndpoint, { grant_type: DEVICE_GRANT_TYPE, ...pollingField, client_id: CLIENT_ID, ...(legacy ? {} : { code_verifier: authorization.codeVerifier }) }, { phase: "token_poll", allowOAuthError: true });
    } catch (error) {
      if (error instanceof TimeoutError && error.httpStatus === undefined && now() >= deadline) throw new OAuthProtocolError("expired_token", "The OAuth device authorization expired.");
      throw error;
    }
    const body = response.body;
    const httpStatus = response.status;
    const status = nonemptyString(body.status);
    if (response.ok) {
      if (status === "pending" || status === "slow_down") {
        if (status === "slow_down") intervalMs += SLOW_DOWN_INCREMENT_MS;
      } else if (status === "denied" || status === "access_denied") {
        throw new OAuthProtocolError("access_denied", undefined, { httpStatus });
      } else if (status === "expired" || status === "expired_token") {
        throw new OAuthProtocolError("expired_token", "The OAuth device authorization expired.", { httpStatus });
      } else if (status === undefined) {
        return validateTokenResponse(body, { region: config.region, nowMs: now() });
      } else {
        throw new OAuthProtocolError("device_authorization_failed", undefined, { httpStatus });
      }
    } else if (response.error === "authorization_pending" || response.error === "slow_down") {
      if (response.error === "slow_down") intervalMs += SLOW_DOWN_INCREMENT_MS;
    } else if (response.error === "expired" || response.error === "expired_token") {
      throw new OAuthProtocolError("expired_token", "The OAuth device authorization expired.", { httpStatus });
    } else if (response.error === "access_denied" || response.error === "denied") {
      throw new OAuthProtocolError("access_denied", undefined, { httpStatus });
    } else throw responseError(httpStatus, response.error, true);
    const remainingMs = deadline - now();
    if (remainingMs <= 0) throw new OAuthProtocolError("expired_token", "The OAuth device authorization expired.");
    await waitPoll(sleep, Math.min(intervalMs, remainingMs), signal);
  }
}

/** Begin callback-based device authorization while keeping the polling secret in memory. */
export async function authorizeDevice(config, { onAuthorization = () => {}, signal = config.signal } = {}) {
  const authorization = await startDeviceAuthorization({ ...config, signal });
  const publicGrant = authorization.verificationUriComplete ? {
    userCode: authorization.userCode, verificationUri: authorization.verificationUri, verificationUriComplete: authorization.verificationUriComplete,
  } : { userCode: authorization.userCode, verificationUri: authorization.verificationUri };
  await onAuthorization({ ...publicGrant, expiresInSec: authorization.expiresInSec, region: authorization.region });
  return pollDeviceToken(config, authorization, { signal });
}
/** Retain an omitted refresh token and preserved identity only when refreshing the validated grant. */
export async function refreshToken(config, previousRefreshToken, previousGrant) {
  const previous = previousGrant ?? config?.previousGrant ?? config?.object;
  if (previousGrant !== undefined && config?.object !== undefined && previousGrant !== config.object) throw new TypeError("The previous grant is ambiguous.");
  const previousRefresh = nonemptyString(previous?.refreshToken);
  let token = previousRefresh ?? nonemptyString(previousRefreshToken);
  if (previousRefreshToken !== undefined && nonemptyString(previousRefreshToken) !== token) throw new TypeError("The refresh token does not match the previous grant.");
  if (!token) throw new TypeError("A refresh token is required.");
  const response = await formRequest(config, config.tokenEndpoint, {
    grant_type: "refresh_token", refresh_token: token, client_id: CLIENT_ID, scope: SCOPE, audience: AUDIENCE,
  }, { phase: "token_refresh" });
  const body = response.body;
  // RFC 6749 section 6 permits omission; never use the previous grant to override an explicit blank replacement.
  const grant = validateTokenResponse(body.refresh_token === undefined && previous !== undefined ? { ...body, refresh_token: previous.refreshToken } : body, { region: config.region, nowMs: config.now() });
  if (previous && grant.refreshToken === previous.refreshToken) {
    const old = decodeJwtBody(previous.accessToken);
    if (grant.accountId === undefined) { const oldId = nonemptyString(old?.account_id); if (oldId) grant.accountId = oldId; }
    if (grant.subject === undefined) { const oldSubject = nonemptyString(previous.subject) ?? nonemptyString(old?.sub); if (oldSubject) grant.subject = oldSubject; }
  }
  return mergeRefresh(grant, previous ?? { refreshToken: token });
}
export async function revokeToken(config, token) {
  if (typeof token !== "string" || !token.trim()) throw new TypeError("A refresh token is required.");
  const response = await formRequest(config, config.revocationEndpoint, {
    token: token.trim(), token_type_hint: "refresh_token", client_id: CLIENT_ID,
  }, { phase: "revocation", allowOAuthError: true, allowEmptySuccess: true });
  if (response.ok && response.body && Object.keys(response.body).length) throw new OAuthProtocolError("invalid_revocation_response");
  if (!response.ok && response.error !== "invalid_token") throw responseError(response.status, response.error, true);
  return { revoked: true };
}

export class OAuthClient {
  constructor({ region = "cn", env = process.env, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS, sleep, now = () => Date.now(), random = randomBytes, previousGrant } = {}) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
      throw new TypeError("timeoutMs must be a finite number of milliseconds between 1 and 2147483647.");
    }
    this.region = region;
    this.config = resolveOAuthConfig({ region, env, fetchImpl, timeoutMs, sleep, now, random, previousGrant });
    if (previousGrant !== undefined) this.config.previousGrant = previousGrant;
  }
  startDeviceAuthorization({ signal } = {}) { return startDeviceAuthorization({ ...this.config, signal }); }
  pollDeviceToken(authorization, { signal } = {}) { return pollDeviceToken(this.config, authorization, { signal }); }
  authorizeDevice(options = {}) { return authorizeDevice(this.config, options); }
  refreshToken(refresh, previousGrant) { return refreshToken(this.config, refresh, previousGrant); }
  revokeToken(token) { return revokeToken(this.config, token); }
}
