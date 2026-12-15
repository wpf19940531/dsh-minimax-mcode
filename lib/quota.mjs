import { createHash } from 'node:crypto';

export const QUOTA_PATH = '/v1/api/openplatform/coding_plan/remains';
export const SIGNED_PATHS = Object.freeze({
  identity: '/v1/api/user/info',
  workspace: '/matrix/api/v1/user/get_user_extra_info',
  membership: '/matrix/api/v1/commerce/get_membership_info',
});
export const REGIONS = Object.freeze({
  cn: Object.freeze({ quota: 'https://www.minimaxi.com', agent: 'https://agent.minimaxi.com', language: 'zh' }),
  en: Object.freeze({ quota: 'https://platform.minimax.io', agent: 'https://agent.minimax.io', language: 'en' }),
});
export const AUTH_EXPIRED_CODE = 1000048;
export const DEFAULT_TIMEOUT_MS = 3000;
// These constants and the signatures below transcribe the MCode 0.8.8 client.
const SIGNATURE_KEY = 'I*7Cf%WZ#S&%1RlZJ&C2';
const md5 = (value) => createHash('md5').update(value).digest('hex');
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const positive = (value) => { const n = finite(value); return n !== undefined && n > 0 ? n : undefined; };
const nonempty = (value) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

export const quotaErrorCodes = Object.freeze({
  INVALID_INPUT: 'INVALID_INPUT',
  HTTP_ERROR: 'HTTP_ERROR',
  AUTH_EXPIRED: 'AUTH_EXPIRED',
  API_ERROR: 'API_ERROR',
  MALFORMED_RESPONSE: 'MALFORMED_RESPONSE',
  ABORTED: 'ABORTED',
});

/** Errors from quota requests. `code`, `status`, and numeric `apiCode` are JSON-safe. */
export class QuotaError extends Error {
  constructor(code, message, { status, apiCode, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'QuotaError';
    this.code = code;
    if (status !== undefined) this.status = status;
    if (apiCode !== undefined) this.apiCode = apiCode;
  }
}

function checkedOptions(options) {
  if (!isObject(options) || !nonempty(options.token)) {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'A non-empty MCode access token is required.');
  }
  const { region = 'cn', timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  if (!Object.hasOwn(REGIONS, region)) {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'region must be "cn" or "en".');
  }
  if (finite(timeoutMs) === undefined || timeoutMs < 0) {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'timeoutMs must be a finite non-negative number.');
  }
  if (options.fetch !== undefined && typeof options.fetch !== 'function') {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'fetch must be a function when supplied.');
  }
  if (options.now !== undefined && typeof options.now !== 'function') {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'now must be a function when supplied.');
  }
  if (options.signal !== undefined && !(options.signal instanceof AbortSignal)) {
    throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'signal must be an AbortSignal when supplied.');
  }
  return options;
}

// Mirrors Sr(e, timeoutMs) in chunk-4FC4RJSV.js; the timer is always cleared.
function requestSignal(signal, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal, dispose: () => clearTimeout(timer) };
}

async function requestJson(fetchImpl, url, init, { signal, timeoutMs, label }) {
  const request = requestSignal(signal, timeoutMs);
  try {
    let response;
    let payload;
    try {
      response = await fetchImpl(url, { ...init, signal: request.signal });
    } catch (error) {
      if (signal?.aborted) throw new QuotaError(quotaErrorCodes.ABORTED, 'MCode request was aborted.', { cause: error });
      if (request.signal.aborted) throw new QuotaError(quotaErrorCodes.HTTP_ERROR, 'MCode request timed out.', { cause: error });
      throw error;
    }
    if (!isObject(response) || typeof response.ok !== 'boolean') {
      throw new QuotaError(quotaErrorCodes.MALFORMED_RESPONSE, 'MCode returned an invalid HTTP response.');
    }
    if (!response.ok) {
      throw new QuotaError(quotaErrorCodes.HTTP_ERROR, `MCode ${label} failed with HTTP ${response.status}.`, { status: response.status });
    }
    try {
      const text = await response.text();
      payload = JSON.parse(text);
    } catch (error) {
      if (signal?.aborted || request.signal.aborted) {
        throw new QuotaError(quotaErrorCodes.ABORTED, 'MCode request was aborted while reading the response.', { cause: error });
      }
      throw new QuotaError(quotaErrorCodes.MALFORMED_RESPONSE, `MCode ${label} did not return JSON.`, { cause: error });
    }
    if (!isObject(payload)) {
      throw new QuotaError(quotaErrorCodes.MALFORMED_RESPONSE, `MCode ${label} returned a non-object JSON response.`);
    }
    return payload;
  } finally {
    request.dispose();
  }
}

function selectedMembershipSummary(creditSources, tier, expiresAtMs) {
  let creditBalance;
  for (const source of creditSources) {
    if (source.length === 0) continue;
    const raw = source.find((value) => nonempty(value) !== undefined || typeof value === 'number' && Number.isFinite(value));
    if (raw === undefined) continue;
    creditBalance = typeof raw === 'number' ? String(raw) : nonempty(raw);
    break;
  }
  const summary = { tier: nonempty(tier), expiresAtMs: positive(expiresAtMs), creditBalance };
  return Object.values(summary).some((value) => value !== undefined) ? sanitizeView(summary) : undefined;
}

function sanitizeView(value) {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined).map(([key, field]) => [
    key, field !== null && typeof field === 'object' && !Array.isArray(field) ? sanitizeView(field) : field,
  ]));
}

// Mirrors Fe, vh, Eh, wh, Kn and gh without depending on minified helpers.
function membershipView(payload, fallback) {
  const groups = [payload, payload.data, fallback?.raw, fallback?.raw?.data].filter(isObject);
  const text = (key) => groups.map((row) => nonempty(row[key])).find(Boolean);
  const bool = (key) => groups.map((row) => row[key]).find((value) => typeof value === 'boolean');
  const number = (key) => groups.map((row) => positive(row[key])).find((value) => value !== undefined);
  const summaries = groups.map((row) => row.op_credit_summary).filter(isObject);
  const responseCredits = summaries.map((row) => nonempty(row.total_remaining_amount));
  const responseBalance = groups.map((row) => row.opcredit_balance);
  const summary = selectedMembershipSummary([[responseCredits.find(Boolean), responseBalance], [fallback?.summary?.creditBalance]],
    text('token_plan_tier') ?? fallback?.summary?.tier, number('token_plan_expires_at') ?? positive(fallback?.summary?.expiresAtMs));
  return sanitizeView({
    ...(bool('has_token_plan') === undefined ? {} : { hasTokenPlan: bool('has_token_plan') }),
    ...(text('op_group_id') === undefined ? {} : { opGroupId: text('op_group_id') }),
    ...(summary ? { summary } : {}),
  });
}

function mergeMembership(personal, scoped) {
  const hasTokenPlan = personal.hasTokenPlan === true || scoped.hasTokenPlan === true ? true
    : personal.hasTokenPlan === false || scoped.hasTokenPlan === false ? false : undefined;
  const summary = selectedMembershipSummary([[personal.summary?.creditBalance], [scoped.summary?.creditBalance]],
    personal.summary?.tier ?? scoped.summary?.tier, personal.summary?.expiresAtMs ?? scoped.summary?.expiresAtMs);
  return sanitizeView({
    ...(hasTokenPlan === undefined ? {} : { hasTokenPlan }),
    ...(personal.opGroupId || scoped.opGroupId ? { opGroupId: personal.opGroupId ?? scoped.opGroupId } : {}),
    ...(summary ? { summary } : {}),
  });
}

/** Membership queries use the signed MCode protocol; callers must catch failures separately. */
export async function getMembership(options) {
  if (!isObject(options) || !nonempty(options.token)) throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'A non-empty MCode access token is required.');
  if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'fetch must be a function when supplied.');
  if (typeof (options.fetch ?? globalThis.fetch) !== 'function') throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'A fetch implementation is required.');
  let realUserID = nonempty(options.realUserID);
  if (!realUserID) {
    const identity = await signedJson(options, SIGNED_PATHS.identity, undefined, 'account identity request');
    checkApiError(identity);
    const data = isObject(identity.data) ? identity.data : undefined;
    const user = [data?.userInfo, data?.user_info, identity.userInfo, identity.user_info].find(isObject);
    realUserID = nonempty(user?.realUserID ?? user?.real_user_id);
  }
  let selected;
  try {
    const info = await signedJson(options, SIGNED_PATHS.workspace, {}, 'workspace lookup', realUserID);
    checkApiError(info);
    const workspaces = [info.workspaces, info.data?.workspaces].find(Array.isArray) ?? [];
    const workspace = workspaces.find((row) => isObject(row) && finite(row.workspace_type) === 0 &&
      (finite(row.workspace_id) !== undefined || nonempty(row.workspace_id)));
    if (workspace) {
      const workspaceId = typeof workspace.workspace_id === 'string' ? workspace.workspace_id.trim() : workspace.workspace_id;
      selected = { workspaceId, membership: membershipView(workspace) };
    }
  } catch (error) {
    if (options.signal?.aborted) throw error;
    // The official client falls back to the personal membership if lookup is unavailable.
  }
  const membershipPayload = await signedJson(options, SIGNED_PATHS.membership, selected ? { workspace_id: selected.workspaceId } : {},
    'membership request', realUserID);
  checkApiError(membershipPayload);
  const merged = selected ? mergeMembership(selected.membership, membershipView(membershipPayload)) : membershipView(membershipPayload);
  return JSON.parse(JSON.stringify({ ...merged, ready: true }));
}


function checkApiError(payload) {
  const base = isObject(payload.base_resp) ? payload.base_resp : undefined;
  const statusInfo = isObject(payload.statusInfo) ? payload.statusInfo : undefined;
  if ((typeof statusInfo?.code === 'number' && statusInfo.code !== 0) ||
      (typeof base?.status_code === 'number' && base.status_code !== 0)) {
    const apiCode = typeof statusInfo?.code === 'number' && statusInfo.code !== 0 ? statusInfo.code : base.status_code;
    const expired = apiCode === AUTH_EXPIRED_CODE;
    throw new QuotaError(expired ? quotaErrorCodes.AUTH_EXPIRED : quotaErrorCodes.API_ERROR,
      expired ? 'MiniMax sign-in expired. Run /login, then retry.' : `MCode returned API code ${apiCode}.`,
      { apiCode });
  }
}

/** Parse the first model's quotas into a JSON-safe { fiveHour, weekly, video? } view. */
export function parseQuota(payload) {
  if (!isObject(payload)) throw new QuotaError(quotaErrorCodes.MALFORMED_RESPONSE, 'Quota payload must be a JSON object.');
  checkApiError(payload);
  const first = Array.isArray(payload.model_remains) ? payload.model_remains[0] : undefined;
  if (!first) throw new QuotaError(quotaErrorCodes.MALFORMED_RESPONSE, 'Quota payload has no model_remains entry.');

  // Mirrors Gi(t, e) in chunk-4FC4RJSV.js for both windows.
  function quotaWindow(kind) {
    const prefix = kind === 'interval' ? 'current_interval' : 'current_weekly';
    const unlimited = finite(first[`${prefix}_status`]) === 3;
    const reported = finite(first[`${prefix}_remaining_percent`]);
    const total = finite(first[`${prefix}_total_count`]);
    const used = finite(first[`${prefix}_usage_count`]);
    // An explicit percentage, including zero, takes precedence over the fallback.
    const remaining = reported ?? (total > 0 && used !== undefined ? used / total * 100 : undefined);
    const resetAtMs = positive(first[kind === 'interval' ? 'end_time' : 'weekly_end_time']);
    return {
      unlimited,
      // Used only while finite. Report as the rounded whole-number 0..100 percentage.
      ...(unlimited || remaining === undefined ? {} : { remainingPercent: Math.round(Math.min(100, Math.max(0, remaining))) }),
      ...(resetAtMs === undefined ? {} : { resetAtMs }),
    };
  }

  const video = payload.model_remains.find((entry) => isObject(entry) && /video/iu.test(nonempty(entry.model_name) ?? '')
    && (finite(entry.current_interval_total_count) ?? 0) > 0);
  if (!video) return { fiveHour: quotaWindow('interval'), weekly: quotaWindow('weekly') };
  const remaining = finite(video.current_interval_usage_count);
  const total = finite(video.current_interval_total_count);
  const resetAtMs = positive(video.end_time);
  // Preserve the official client's counter semantics: source `usage_count` -> remainingCount.
  return {
    fiveHour: quotaWindow('interval'),
    weekly: quotaWindow('weekly'),
    video: {
      ...(remaining === undefined ? {} : { remainingCount: Math.max(0, remaining) }),
      ...(total === undefined ? {} : { totalCount: Math.max(0, total) }),
      ...(resetAtMs === undefined ? {} : { resetAtMs }),
      unlimited: finite(video.current_interval_status) === 3,
    },
  };
}

/** GET the coding-plan quota. Throws QuotaError; membership is never fetched here. */
export async function getQuota(options) {
  const { token, region = 'cn', groupId, fetch: fetchImpl = globalThis.fetch, now = Date.now, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = checkedOptions(options);
  const url = new URL(QUOTA_PATH, REGIONS[region].quota);
  url.searchParams.set('business', 'Agent');
  url.searchParams.set('device_platform', 'mcode');
  const headers = { Accept: 'application/json', Authorization: `Bearer ${nonempty(token)}` };
  const group = nonempty(groupId);
  if (group !== undefined) headers['X-Group-Id'] = group;
  if (typeof fetchImpl !== 'function') throw new QuotaError(quotaErrorCodes.INVALID_INPUT, 'A fetch implementation is required.');
  void now; // Reserved for callers injecting a clock; the quota request itself is unsigned.
  return parseQuota(await requestJson(fetchImpl, url, { method: 'GET', headers }, { signal, timeoutMs, label: 'quota request' }));
}

// Mirrors buildUrl(e, r, n) and routingHeaders() in chunk-4FC4RJSV.js.
export function buildUrl(path, unixMs, userId, { region = 'cn', timezoneOffsetSeconds = () => new Date().getTimezoneOffset() * -60, platform = process.platform, lane } = {}) {
  if (!Object.hasOwn(REGIONS, region)) throw new TypeError('region must be "cn" or "en".');
  if (!Number.isFinite(unixMs) || typeof timezoneOffsetSeconds !== 'function') throw new TypeError('unixMs and timezoneOffsetSeconds are required.');
  const s = new URL(path, REGIONS[region].agent);
  const language = region === 'cn' ? 'zh' : 'en';
  s.search = new URLSearchParams({ device_platform: 'mcode', biz_id: '3', app_id: '3001', version_code: '22201', unix: String(unixMs), timezone_offset: String(timezoneOffsetSeconds()), sys_language: language, lang: language, device_id: '0', os_name: platform, browser_name: 'mcode', user_id: nonempty(userId) || '0', client: 'mcode' }).toString();
  const route = nonempty(lane);
  return { url: s, headers: route ? { lane: route, bedrock_lane: route, 'bedrock-lane': route } : {} };
}

// Mirrors the GET and POST signature expressions in chunk-4FC4RJSV.js.
export function signMCodeRequest(url, unixMs, { body, bearer } = {}) {
  const s = url instanceof URL ? url : new URL(url, 'https://agent.minimaxi.com');
  const pathAndQuery = `${s.pathname}${s.search}`;
  const timestamp = Math.floor(unixMs / 1000);
  const common = {
    Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'MiniMaxCode',
    ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    'x-timestamp': String(timestamp),
  };
  if (body !== undefined) {
    const encodedBody = body;
    return {
      ...common,
      yy: md5(`${encodeURIComponent(pathAndQuery)}_${encodedBody}${md5(String(unixMs))}ooui`),
      'x-signature': md5(`${timestamp}${SIGNATURE_KEY}${encodedBody}`),
      body: encodedBody,
    };
  }
  return {
    ...common,
    yy: md5(`${encodeURIComponent(pathAndQuery)}_{}${md5(String(unixMs))}ooui`),
    'x-signature': md5(`${timestamp}${SIGNATURE_KEY}`),
  };
}

async function signedJson(options, path, payload, label, id) {
  const serializedBody = payload === undefined ? undefined : JSON.stringify(payload);
  const { token, region = 'cn', fetch: fetchImpl = globalThis.fetch, now = Date.now, signal, timeoutMs = DEFAULT_TIMEOUT_MS,
    timezoneOffsetSeconds = () => new Date().getTimezoneOffset() * -60, platform = process.platform, lane } = options;
  const timestampMs = now();
  const { url, headers: routeHeaders } = buildUrl(path, timestampMs, id, { region, timezoneOffsetSeconds, platform, lane });
  const signed = signMCodeRequest(url, timestampMs, { bearer: nonempty(token), body: serializedBody });
  const { body: serialized, ...signedHeaders } = signed;
  return requestJson(fetchImpl, url, { method: 'POST', headers: { ...signedHeaders, ...routeHeaders }, ...(serialized === undefined ? {} : { body: serialized }) },
    { signal, timeoutMs, label });
}