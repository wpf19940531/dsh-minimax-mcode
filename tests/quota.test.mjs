import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  AUTH_EXPIRED_CODE, QUOTA_PATH, REGIONS, SIGNED_PATHS, QuotaError, buildUrl, getMembership, getQuota,
  parseQuota, quotaErrorCodes, signMCodeRequest,
} from '../lib/quota.mjs';

const md5 = (text) => createHash('md5').update(text).digest('hex');
const stringDigest = (text) => { if (typeof text !== 'string') throw new TypeError('digest input must be a string'); return createHash('md5').update(Buffer.from(text, 'utf8')).digest('hex'); };
const literalUrl = (url) => url instanceof URL ? url.href : String(url);
const expectedUrlSignature = (rawUrl, body, timestamp) => {
  const u = new URL(rawUrl);
  return stringDigest(`${encodeURIComponent(u.pathname + u.search)}_${body}${stringDigest(String(timestamp))}ooui`);
};
const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
const mock = (body, status = 200) => async () => reply(body, status);
const payload = (...models) => ({ base_resp: { status_code: 0 }, model_remains: models });
const withoutField = (row, field) => Object.fromEntries(Object.entries(row).filter(([name]) => name !== field));
const withoutWeekly = (extra) => withoutField(both(extra), 'weekly_end_time');
const both = (extra = {}) => ({
  model_name: 'MiniMax-M4', current_interval_status: 1, current_interval_remaining_percent: 72,
  current_interval_total_count: 100, current_interval_usage_count: 28, end_time: 1760000000000,
  current_weekly_status: 1, current_weekly_remaining_percent: 31, current_weekly_total_count: 1000, current_weekly_usage_count: 690,
  weekly_end_time: 1760600000000, ...extra,
});

const quotaUrl = (region = 'cn') => `${REGIONS[region].quota}${QUOTA_PATH}?business=Agent&device_platform=mcode`;
const asUrl = (url) => url instanceof URL ? url : new URL(url);

test('CN and EN quota requests, bearer and optional group header', async () => {
  for (const region of ['cn', 'en']) {
    let call;
    const fetch = async (...args) => { call = args; return reply(payload(both())); };
    const result = await getQuota({ region, token: '  fixture-token  ', groupId: ' group-1 ', fetch, now: () => 1234567890123 });
    assert.equal(String(call[0]), quotaUrl(region));
    assert.equal(call[1].method, 'GET');
    assert.equal(call[1].headers.Authorization, 'Bearer fixture-token');
    assert.equal(call[1].headers['X-Group-Id'], 'group-1');
    assert.equal(call[1].headers.Accept, 'application/json');
    assert.ok(call[1].signal instanceof AbortSignal);
    assert.deepEqual(result, { fiveHour: { remainingPercent: 72, resetAtMs: 1760000000000, unlimited: false },
      weekly: { remainingPercent: 31, resetAtMs: 1760600000000, unlimited: false } });
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  }
});

test('no group header for absent, blank or null group id', async () => {
  for (const groupId of [undefined, '', '   ', null]) {
    let headers;
    const result = await getQuota({ token: 'fixture', groupId, fetch: async (_, init) => { headers = init.headers; return reply(payload(both())); } });
    assert.equal(Object.hasOwn(headers, 'X-Group-Id'), false);
    assert.equal(result.fiveHour.remainingPercent, 72);
  }
});

test('first model supplies both windows; explicit percent takes precedence, including zero', () => {
  const result = parseQuota(payload(
    { current_interval_remaining_percent: 0, current_interval_usage_count: 9999, current_weekly_remaining_percent: 7, weekly_end_time: 2, end_time: 1 },
    both({ current_interval_remaining_percent: 6, current_weekly_remaining_percent: 44 }),
  ));
  assert.equal(result.fiveHour.remainingPercent, 0);
  assert.equal(result.fiveHour.resetAtMs, 1);
  assert.equal(result.weekly.remainingPercent, 7);
  assert.equal(result.weekly.resetAtMs, 2);
});

test('fallback percentages clamp, round, and are independent for weekly', () => {
  const result = parseQuota(payload({
    current_interval_total_count: 3, current_interval_usage_count: 2,
    current_weekly_total_count: 100, current_weekly_usage_count: 130,
  }));
  assert.equal(result.fiveHour.remainingPercent, 67);
  assert.equal(result.weekly.remainingPercent, 100);
  assert.equal(parseQuota(payload({ current_interval_total_count: 10, current_interval_usage_count: -4 })).fiveHour.remainingPercent, 0);
  assert.equal(parseQuota(payload(both({ current_interval_remaining_percent: 110 }))).fiveHour.remainingPercent, 100);
  assert.equal(parseQuota(payload(both({ current_interval_remaining_percent: -3 }))).fiveHour.remainingPercent, 0);
});

test('unlimited suppresses percentages while preserving reset and weekly', () => {
  const result = parseQuota(payload(both({ current_interval_status: 3 })));
  assert.deepEqual(result.fiveHour, { unlimited: true, resetAtMs: 1760000000000 });
  assert.deepEqual(result.weekly, { unlimited: false, remainingPercent: 31, resetAtMs: 1760600000000 });
  assert.equal(parseQuota(payload(both({ current_weekly_status: 3, current_weekly_remaining_percent: 0 }))).weekly.unlimited, true);
  assert.equal(parseQuota(payload(both({ current_weekly_status: 3 }))).weekly.remainingPercent, undefined);
  assert.equal(parseQuota(payload({ current_weekly_remaining_percent: 31, current_weekly_remaining_percent: 44 })).weekly.remainingPercent, 44);
  assert.equal(parseQuota(payload({ weekly_remaining_percent: 31 })).weekly.remainingPercent, undefined);
  assert.equal(parseQuota(payload(both({ current_interval_status: '3' }))).fiveHour.unlimited, false);
});

test('missing/null/extra fields and optional video follow the extracted behavior', () => {
  const sparse = { current_weekly_status: 1, current_weekly_total_count: 0, current_weekly_usage_count: 0, weekly_end_time: 0 };
  assert.deepEqual(parseQuota(payload(sparse)).weekly, { unlimited: false });
  assert.deepEqual(parseQuota(payload({})).fiveHour, { unlimited: false });
  assert.throws(() => parseQuota(payload(null, both())), (error) => error.code === quotaErrorCodes.MALFORMED_RESPONSE);
  const video = parseQuota(payload(both(), { model_name: 'Hailuo-video', current_interval_status: 3,
    current_interval_usage_count: -7, current_interval_total_count: 42, end_time: 1234 }));
  assert.deepEqual(video.video, { remainingCount: 0, totalCount: 42, resetAtMs: 1234, unlimited: true });
  assert.equal(video.fiveHour.remainingPercent, 72);
  assert.equal(Object.hasOwn(parseQuota(payload(both(), { model_name: 'Video', current_interval_total_count: 0, current_interval_usage_count: 9 })), 'video'), false);
  assert.equal(Object.hasOwn(parseQuota(payload(both(), { model_name: 'Video', current_interval_total_count: 10, current_interval_usage_count: 9, end_time: -1 })).video, 'resetAtMs'), false);
  assert.deepEqual(parseQuota(payload(both(), { model_name: 'Video', current_interval_total_count: 10, current_interval_usage_count: 9, end_time: -1 })).video, { remainingCount: 9, totalCount: 10, unlimited: false });
});

test('HTTP errors, malformed bodies/status/JSON reject with a stable quota error', async () => {
  for (const status of [401, 429, 500]) {
    await assert.rejects(getQuota({ token: 'fixture', fetch: mock({}, status) }),
      (error) => error instanceof QuotaError && error.code === quotaErrorCodes.HTTP_ERROR && error.status === status);
  }
  for (const body of [null, 'not-json', '', [], { model_remains: [] }, { model_remains: [null] }, { data: {} }]) {
    await assert.rejects(getQuota({ token: 'fixture', fetch: mock(body) }),
      (error) => error.code === quotaErrorCodes.MALFORMED_RESPONSE);
  }
  const badRead = async () => ({ ok: true, status: 200, text: async () => { throw new Error('read failed'); } });
  await assert.rejects(getQuota({ token: 'fixture', fetch: badRead }), (error) => error.code === quotaErrorCodes.MALFORMED_RESPONSE);
  const invalidResponse = async () => null;
  await assert.rejects(getQuota({ token: 'fixture', fetch: invalidResponse }), (error) => error.code === quotaErrorCodes.MALFORMED_RESPONSE);
});

test('expired sign-in is distinguishable from other API codes', async () => {
  for (const statusInfo of [undefined, { code: 0 }, { code: AUTH_EXPIRED_CODE }]) {
    await assert.rejects(getQuota({ token: 'fixture', fetch: mock({ base_resp: { status_code: AUTH_EXPIRED_CODE }, statusInfo, model_remains: [both()] }) }),
      (error) => error instanceof QuotaError && error.code === quotaErrorCodes.AUTH_EXPIRED && error.apiCode === 1000048 && /sign-in expired/.test(error.message));
  }
  await assert.rejects(getQuota({ token: 'fixture', fetch: mock({ base_resp: { status_code: 1000049 } }) }),
    (error) => error.code === quotaErrorCodes.API_ERROR && error.apiCode === 1000049);
  await assert.rejects(getQuota({ token: 'fixture', fetch: mock({ base_resp: { status_code: 401 }, statusInfo: { code: 1000048 } }) }),
    (error) => error.code === quotaErrorCodes.AUTH_EXPIRED);
});

test('timeout, caller abort, and transport errors do not get confused', async () => {
  const slow = async (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  await assert.rejects(getQuota({ token: 'fixture', timeoutMs: 5, fetch: slow }), (error) => error.code === quotaErrorCodes.HTTP_ERROR);
  const controller = new AbortController();
  const pending = getQuota({ token: 'fixture', signal: controller.signal, timeoutMs: 10000, fetch: slow });
  controller.abort();
  await assert.rejects(pending, (error) => error.code === quotaErrorCodes.ABORTED);
  const offline = async () => { throw new TypeError('fixture offline'); };
  await assert.rejects(getQuota({ token: 'fixture', fetch: offline }), /fixture offline/);
});

test('invalid input fails before sending a network request', async () => {
  const unexpected = async () => assert.fail('must not fetch');
  for (const options of [undefined, {}, { token: '' }, { token: '   ' }, { token: 'fixture', region: 'test' }, { token: 'fixture', timeoutMs: -1 }]) {
    await assert.rejects(getQuota({ ...options, fetch: unexpected }), (error) => error.code === quotaErrorCodes.INVALID_INPUT);
  }
});

test('signed URL query, GET and POST HMAC-style vectors match the reference algorithm', () => {
  const unixMs = 1760000000123;
  const built = buildUrl('/v1/api/user/info', unixMs, ' user-123 ', { region: 'cn', timezoneOffsetSeconds: () => 28800, platform: 'win32' });
  const params = built.url.searchParams;
  assert.equal(built.url.origin + built.url.pathname, 'https://agent.minimaxi.com/v1/api/user/info');
  assert.deepEqual(Object.fromEntries(params), { device_platform: 'mcode', biz_id: '3', app_id: '3001', version_code: '22201',
    unix: String(unixMs), timezone_offset: '28800', sys_language: 'zh', lang: 'zh', device_id: '0', os_name: 'win32',
    browser_name: 'mcode', user_id: 'user-123', client: 'mcode' });
  const en = buildUrl('/v1/api/user/info', unixMs, undefined, { region: 'en', timezoneOffsetSeconds: () => -3600, lane: ' blue ' });
  assert.equal(en.url.origin, 'https://agent.minimax.io');
  assert.equal(en.url.searchParams.get('lang'), 'en');
  assert.equal(en.url.searchParams.get('sys_language'), 'en');
  assert.equal(en.url.searchParams.get('user_id'), '0');
  assert.equal(en.url.searchParams.get('unix'), String(unixMs));
  assert.deepEqual(en.headers, { lane: 'blue', bedrock_lane: 'blue', 'bedrock-lane': 'blue' });
  const ts = Math.floor(unixMs / 1000);
  const loc = encodeURIComponent(`${built.url.pathname}${built.url.search}`);
  const get = signMCodeRequest(built.url, unixMs, { bearer: 'fixture' });
  assert.equal(get.yy, md5(`${loc}_{}${md5(String(unixMs))}ooui`));
  assert.equal(get['x-signature'], md5(`${ts}I*7Cf%WZ#S&%1RlZJ&C2`));
  assert.equal(get['x-timestamp'], String(ts));
  assert.equal(get.Authorization, 'Bearer fixture');
  assert.equal(Object.hasOwn(get, 'body'), false);
  assert.equal(signMCodeRequest('/v1/api/user/info?biz_id=3', unixMs).yy, md5(`${encodeURIComponent('/v1/api/user/info?biz_id=3')}_{}${md5(String(unixMs))}ooui`));
  const rawBody = JSON.stringify({ workspace_id: 'w-1' });
  const post = signMCodeRequest(`${built.url.pathname}${built.url.search}`, unixMs, { body: rawBody, bearer: 'fixture' });
  assert.equal(post.body, rawBody);
  assert.equal(post.yy, md5(`${loc}_${rawBody}${md5(String(unixMs))}ooui`));
  assert.equal(post['x-signature'], md5(`${ts}I*7Cf%WZ#S&%1RlZJ&C2${rawBody}`));
});

test('membership selects the personal workspace, reuses its identity and returns tier, credits and op group', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ rawUrl: literalUrl(url), init: { ...init, headers: { ...init.headers }, body: init.body } });
    if (calls.length === 1) return reply({ data: { userInfo: { real_user_id: 'user-123' } } });
    if (calls.length === 2) return reply({ base_resp: { status_code: 0 }, workspaces: [
      { workspace_type: 1, workspace_id: 'skip', has_token_plan: false },
      { workspace_type: 0, workspace_id: 0, has_token_plan: false, op_group_id: 'personal', token_plan_tier: '', token_plan_expires_at: 'bad',
        op_credit_summary: { total_remaining_amount: '' }, opcredit_balance: '75.25' } ] });
    return reply({ data: { has_token_plan: true, token_plan_tier: ' Plus ', token_plan_expires_at: 1800000000000 },
      op_credit_summary: { total_remaining_amount: '15.25' }, opcredit_balance: '75.25' });
  };
  const fixed = 1760000000123;
  const result = await getMembership({ token: 'fixture', fetch, now: () => fixed, timezoneOffsetSeconds: () => 28800, platform: 'win32', timeoutMs: 100 });
  const ts = Math.floor(fixed / 1000);
  assert.deepEqual(result, { hasTokenPlan: true, opGroupId: 'personal', summary: { tier: 'Plus', expiresAtMs: 1800000000000, creditBalance: '15.25' }, ready: true });
  assert.equal(calls.length, 3);
  const parameters = (rawUrl) => new URL(rawUrl).searchParams;
  assert.deepEqual(['user_id', 'biz_id', 'version_code'].map((key) => parameters(calls[0].rawUrl).get(key)), ['0', '3', '22201']);
  assert.deepEqual(['user_id', 'biz_id', 'version_code'].map((key) => parameters(calls[1].rawUrl).get(key)), ['user-123', '3', '22201']);
  assert.equal(JSON.stringify(result).includes('undefined'), false);
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)));
  const expectedCalls = [[0, '{}'], [1, '{}'], [2, '{"workspace_id":0}']];
  for (const [i, body] of expectedCalls) {
    const { rawUrl, init } = calls[i];
    assert.equal(new URL(rawUrl).origin, 'https://agent.minimaxi.com');
    assert.equal(rawUrl.split('?')[0], `https://agent.minimaxi.com${[SIGNED_PATHS.identity, SIGNED_PATHS.workspace, SIGNED_PATHS.membership][i]}`);
    assert.equal(init.method, 'POST');
    assert.equal(init.body, i === 0 ? undefined : body);
    assert.equal(init.headers.yy, expectedUrlSignature(rawUrl, i === 0 ? '{}' : init.body, fixed), `signed URL ${i}`);
    assert.equal(init.headers['x-signature'], md5(`${ts}I*7Cf%WZ#S&%1RlZJ&C2${i === 0 ? '' : init.body}`), 'x-signature');
    assert.equal(init.headers['x-timestamp'], String(ts));
    assert.equal(init.headers.Authorization, 'Bearer fixture');
    assert.equal(init.headers['User-Agent'], 'MiniMaxCode');
    assert.equal(init.headers['Content-Type'], 'application/json');
    assert.equal(init.headers.Accept, 'application/json');
  }
});

test('membership falls back to direct personal query if workspace lookup fails; an expired login is exposed', async () => {
  const urls = [];
  let capturedBody;
  const fetch = async (url, init) => {
    urls.push(url instanceof URL ? url : new URL(url));
    if (urls.length === 2) capturedBody = init.body;
    if (urls.length === 1) return reply({ base_resp: { status_code: 1000049 } });
    return reply({ base_resp: { status_code: 0 }, data: { has_token_plan: true, token_plan_tier: 'Max' } });
  };
  const result = await getMembership({ token: 'fixture', realUserID: 'already-resolved', fetch });
  assert.deepEqual(urls.map((url) => url.pathname), ['/matrix/api/v1/user/get_user_extra_info', '/matrix/api/v1/commerce/get_membership_info']);
  assert.equal(urls[1].searchParams.has('x'), false);
  assert.equal(capturedBody, '{}');
  assert.equal(JSON.parse(capturedBody).workspace_id, undefined);
  assert.deepEqual(result, { hasTokenPlan: true, summary: { tier: 'Max' }, ready: true });
  const fail = async () => reply({ base_resp: { status_code: 1000049 } });
  await assert.rejects(getMembership({ token: 'fixture', realUserID: 'already-resolved', fetch: fail }), (error) => error.code === quotaErrorCodes.API_ERROR);
  const expired = async () => reply({ statusInfo: { code: AUTH_EXPIRED_CODE } });
  await assert.rejects(getMembership({ token: 'fixture', fetch: expired }), (error) => error.code === quotaErrorCodes.AUTH_EXPIRED);
});

test('membership cannot affect a successful quota request and has its own English endpoint', async () => {
  let called;
  const fetch = async (url) => {
    called = String(url);
    if (called.includes('/matrix/')) throw new Error('membership down');
    return reply(payload(both()));
  };
  const result = await getQuota({ token: 'fixture', region: 'en', groupId: 'group-1', fetch });
  assert.equal(called, quotaUrl('en'));
  assert.equal(result.weekly.remainingPercent, 31);
  const urls = [];
  const membershipFetch = async (url) => { urls.push(url instanceof URL ? url : new URL(url)); return reply({ data: { has_token_plan: false, token_plan_tier: 'Free' } }); };
  await getMembership({ token: 'fixture', region: 'en', realUserID: 'u-1', fetch: membershipFetch, now: () => 1760000000123, platform: 'win32', timezoneOffsetSeconds: () => 0 });
  assert.ok(urls.every((url) => url.origin === 'https://agent.minimax.io' && url.searchParams.get('lang') === 'en'));
});
