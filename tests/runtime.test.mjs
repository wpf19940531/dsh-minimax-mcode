import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuntime, CREDENTIAL_KEY, PROVIDER_ID } from '../lib/runtime.mjs';

// Only injected fake transports/storage. No real accounts, files, or network here.
const NOW = 1_800_000_000_000;
const T0 = 'synthetic-access-0', T1 = 'synthetic-access-1', T2 = 'synthetic-access-2';
const R0 = 'synthetic-refresh-0', R1 = 'synthetic-refresh-1', R2 = 'synthetic-refresh-2';
const PUBLIC = 'public-code', SECRET = 'private-device-code', VERIFIER = 'contains-PKCE-secret';
const DELAY = 2000;
const tick = () => new Promise(setImmediate);
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, async text() { return JSON.stringify(body); } });
const token = (access, refresh = R0, expiresIn = 3600) => ({ access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: expiresIn, scope: 'agent.default' });
const device = (fields = {}) => ({ device_code: SECRET, user_code: PUBLIC, verification_uri: 'https://local.invalid/device', expires_in: 60, interval: 2, ...fields });
const quota = (code = 0, remaining = 82) => ({ statusInfo: code === 0 ? {} : { code }, model_remains: [{ model_name: 'synthetic-text', current_interval_remaining_percent: remaining, current_weekly_remaining_percent: 70 }] });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const grantRecord = (access = T0, refresh = R0, expiresAtMs = NOW + 3600000, region = 'cn') => ({ kind: 'grant', payload: { version: 1, accessToken: access, refreshToken: refresh, tokenType: 'Bearer', scopes: ['agent.default'], expiresAtMs, obtainedAtMs: NOW, region, subject: 'synthetic-subject' } });
const secrets = [T0, T1, T2, R0, R1, R2, SECRET, VERIFIER, 'access_token', 'refresh_token', 'codeVerifier', 'deviceCode', 'code_verifier', 'device_code'];
function assertSafe(value) {
  const text = JSON.stringify(value);
  assert.equal(typeof text, 'string');
  for (const secret of secrets) assert.equal(text.includes(secret), false, 'public state leaked ' + secret);
}
function routeOf(input) {
  const url = String(input);
  if (url.endsWith('/oauth2/device/code')) return 'device';
  if (url.endsWith('/oauth2/token')) return 'token';
  if (url.endsWith('/oauth2/revoke')) return 'revoke';
  if (url.includes('/coding_plan/remains')) return 'quota';
  return 'unexpected';
}
function formOf(init) { assert.equal(init.method, 'POST'); assert.equal(init.body instanceof URLSearchParams, true); return Object.fromEntries(init.body); }
function harness({ replies = {}, disk = undefined, region = 'cn', noopSleep = false, autoQuotaMs = 0 } = {}) {
  let record = disk === undefined ? undefined : structuredClone(disk);
  const state = { clock: NOW + 121000, calls: [], sleeps: [], waits: [], sleepers: [], logs: [], pending: new Set(), readGate: null };
  const fetchImpl = async (input, init = {}) => {
    const url = String(input); const label = routeOf(url);
    assert.notEqual(label, 'unexpected', 'unexpected fake endpoint');
    const form = !['quota', 'unexpected'].includes(label) ? formOf(init) : undefined;
    assert.equal(init.signal instanceof AbortSignal, true);
    const call = { label, url, init, form, reply: undefined }; state.calls.push(call);
    const queued = replies[label]?.shift();
    if (!queued) throw new Error('Unexpected fake request: ' + label);
    const settled = Promise.resolve().then(async () => typeof queued === 'function' ? queued(init) : queued);
    state.pending.add(settled);
    try { const out = await settled; call.reply = out; return { status: out.status, ok: out.status >= 200 && out.status < 300, text: () => out.text() }; } finally { state.pending.delete(settled); }
  };
  const credentials = {
    async readRecord(key) { assert.equal(key, CREDENTIAL_KEY); if (state.readGate) await state.readGate.promise; return structuredClone(record); },
    async modifyRecord(key, change) { assert.equal(key, CREDENTIAL_KEY); const value = await change(record === undefined ? undefined : structuredClone(record)); if (value !== undefined) record = structuredClone(value); },
    async deleteRecord(key) { assert.equal(key, CREDENTIAL_KEY); record = undefined; },
  };
  const runtime = createRuntime({ config: { region }, credentials, fetchImpl, tickMs: 10000000, autoQuotaMs, now: () => state.clock, logger: { warn: (line) => { state.logs.push(String(line)); } }, sleep: (ms) => new Promise((resolve) => { state.sleepers.push(() => { if (!noopSleep) state.clock += DELAY; resolve(); }); (noopSleep ? state.waits : state.sleeps).push(ms); }) });
  const status = () => { const view = runtime.getStatus(); assertSafe(view); return view; };
  const calls = (label) => state.calls.filter((call) => call.label === label);
  const headers = (provider = PROVIDER_ID, initial = {}) => { const h = new Headers(initial); runtime.authorizeHeaders({ provider }, h); return Object.fromEntries(h); };
  const getRecord = () => record;
  const settle = async (fn) => { try { return await fn(); } finally { state.pending.delete(fn); } };
  const shutdown = async () => {
    // Detached OAuth polling waits on an AbortSignal. Cancel it and drain only
    // its explicitly tracked in-flight work, never waiting on the mock sleep.
    runtime.dispose();
    await flush();
    for (const release of state.sleepers.splice(0)) release();
    await flush();
  };
  const waitFor = async (predicate) => { for (let step = 0; step < 8; step++) { if (predicate()) return; await flush(); } assert.ok(predicate(), 'detached flow did not reach the observation point'); };
  return { state, runtime, credentials, status, calls, headers, getRecord, settle, shutdown, waitFor };
}

async function send(h, reply, fn) {
  // Awaiting a plain host promise, not a chain started in another function:
  // only this operation owns its settle window and its pending bookkeeping.
  const task = fn(); h.state.pending.add(task);
  try { return await task; } finally { h.state.pending.delete(task); }
}
const loginWith = (h, reply) => send(h, reply, () => h.runtime.login());
const controlWith = (h, name, reply, args = []) => send(h, reply, () => h.runtime[name](...args));
const flush = async () => { for (let i = 0; i < 5; i++) await tick(); };
const quotaOkay = (h, t = T1) => { h.state.clock += 10000000; assert.equal(h.headers().authorization, 'Bearer ' + t); };

test('persisted grant recovery injects only on the MCode route, and quota snapshots are normalized', async () => {
  const h = harness({ replies: { quota: [json(200, quota())] }, disk: grantRecord() });
  h.runtime.start(); await flush();
  assert.equal(h.status().authenticated, true); assert.equal(h.status().quota.fiveHour.remainingPercent, 82);
  assert.equal(h.headers().authorization, 'Bearer ' + T0);
  const untouched = new Headers({ Authorization: 'Bearer foreign', 'x-keep': 'yes' });
  for (const provider of ['other-provider', undefined, null, '', 'MINIMAX-MCODE']) {
    h.runtime.authorizeHeaders({ provider }, untouched);
    assert.deepEqual(Object.fromEntries(untouched), { authorization: 'Bearer foreign', 'x-keep': 'yes' });
  }
  assert.equal(h.calls('quota')[0].url, 'https://www.minimaxi.com/v1/api/openplatform/coding_plan/remains?business=Agent&device_platform=mcode');
  assert.equal(h.calls('quota')[0].init.headers.Authorization, 'Bearer ' + T0); assert.equal(h.calls('quota')[0].init.method, 'GET');
  await h.shutdown();
});

test('device login polls with PKCE, persists its grant, and keeps secrets out of public state', async () => {
  const h = harness({ region: 'en', noopSleep: true, replies: { device: [json(200, device({ interval: 1 }))], token: [json(200, { status: 'pending' }), json(200, token(T1, R1))], quota: [json(200, quota())] } });
  const started = await h.runtime.login(); assert.equal(started.ok, true);
  assert.equal(started.status.pendingLogin.userCode, PUBLIC); assert.equal(started.status.authenticated, false);
  assert.equal(started.status.pendingLogin.userCode, PUBLIC);
  assert.equal(started.status.pendingLogin.verificationUri, 'https://local.invalid/device');
  await flush();
  assert.equal((await h.runtime.login()).status.pendingLogin.userCode, PUBLIC); assert.equal(h.calls('device').length, 1);
  await flush();
  await h.waitFor(() => h.state.waits.length === 1);
  assert.equal(h.calls('token').length, 1); assert.equal(h.calls('token')[0].form.device_code, SECRET);
  assert.equal(h.calls('device')[0].form.audience, 'agent-backend'); assert.equal(h.calls('device')[0].form.scope, 'agent.default');
  assert.equal(h.calls('device')[0].url, 'https://account.minimax.io/oauth2/device/code');
  assert.equal(h.calls('token')[0].url, 'https://account.minimax.io/oauth2/token');
  assert.match(h.calls('device')[0].form.code_challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(h.calls('device').length, 1);
  assert.deepEqual(h.state.waits, [1000]);
  assertSafe(started); assert.equal(h.getRecord(), undefined);
  h.state.sleepers.shift()();
  await h.waitFor(() => h.status().authenticated);
  const granted = { ok: true, status: h.status() };
  assert.equal(granted.status.authenticated, true); assert.equal(granted.status.pendingLogin, null);
  assert.equal(granted.status.quota.fiveHour.remainingPercent, 82);
  assert.equal(h.headers().authorization, 'Bearer ' + T1);
  assert.equal(h.calls('token').length, 2);
  assert.equal(h.calls('token')[1].form.code_verifier, h.calls('token')[0].form.code_verifier);
  assert.equal(h.calls('token')[1].form.code_verifier.length, 43);
  const stored = h.getRecord(); assert.equal(stored.kind, 'grant');
  assert.deepEqual(Object.keys(stored.payload).sort(), ['accessToken', 'expiresAtMs', 'obtainedAtMs', 'refreshToken', 'region', 'scopes', 'tokenType', 'version']);
  assert.equal(stored.payload.refreshToken, R1); assert.equal(stored.payload.region, 'en');
  assert.equal(stored.payload.expiresAtMs - stored.payload.obtainedAtMs, 3600000);
  assert.equal(h.calls('quota')[0].url.startsWith('https://platform.minimax.io/'), true);
  assertSafe({ value: h.state.logs }); assert.equal(h.state.logs.every((line) => typeof line === 'string'), true); await h.shutdown();
});

test('OAuth denial, expiry and invalid-grant responses do not overwrite a stored session', async () => {
  for (const [answer, code] of [[json(400, { error: 'access_denied' }), 'ACCESS_DENIED'], [json(400, { error: 'expired_token' }), 'EXPIRED_TOKEN'], [json(400, { error: 'invalid_grant' }), 'INVALID_GRANT']]) {
    const h = harness({ replies: { device: [json(200, device({ interval: 0 }))], token: [answer] } });
    const started = await h.runtime.login(); assert.equal(started.status.pendingLogin.userCode, PUBLIC); await flush();
    // A real host turn lets the detached mock poll finish without real credentials.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(h.status().authenticated, false); assert.equal(h.status().lastLoginError, code); assert.equal(h.status().pendingLogin, null);
    assert.equal(h.getRecord(), undefined); assert.equal(h.calls('token').length, 1);
    await h.shutdown();
  }
});

test('terminal device status is not a token and authorization expires during polling', async () => {
  for (const [status, code] of [['denied', 'ACCESS_DENIED'], ['expired', 'EXPIRED_TOKEN'], ['unknown_state', 'DEVICE_AUTHORIZATION_FAILED']]) {
    const h = harness({ replies: { device: [json(200, device({ interval: 0 }))], token: [json(200, { status })] } });
    assert.equal((await h.runtime.login()).status.pendingLogin.userCode, PUBLIC); await flush();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(h.status().quota, null); assert.equal(h.status().lastLoginError, code);
    assert.equal(h.calls('token').length, 1); assert.equal(h.getRecord(), undefined); await h.shutdown();
  }
  const h = harness({ noopSleep: true, replies: { device: [json(200, device({ expires_in: 3, interval: 2 }))], token: [json(200, { status: 'pending' }), json(200, token(T1, R1))] } });
  assert.equal((await h.runtime.login()).status.pendingLogin.userCode, PUBLIC); await flush();
  assert.equal(h.calls('token').length, 1); assert.deepEqual(h.state.waits, [2000]);
  h.state.clock += 3000;
  // The detached poll's explicit sleep never resolves, so observe when the
  // requested timer (which honors AbortSignal) expires on the fake clock.
  h.runtime.cancelLogin(); await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(h.calls('token').length, 1); assert.equal(h.status().pendingLogin, null);
  assert.equal(h.status().lastLoginError, null);
  assert.equal(h.getRecord(), undefined); assert.equal(h.status().authenticated, false);
  await h.shutdown();
});
test('synchronous logout clears access before slow credential deletion settles', async () => {
  const clock = NOW + 121000, disk = grantRecord(T0, R0, clock + 100000), h = harness({ disk, replies: { revoke: [json(200, { error: 'invalid_token' })], quota: [json(200, quota())], token: [json(200, token(T1, R1))] } });
  h.runtime.start(); await h.waitFor(() => h.status().quota !== null);
  assert.equal(h.headers().authorization, 'Bearer ' + T0);
  const deletion = deferred(); let deleteCalls = 0, revokeSeen = false;
  h.credentials.deleteRecord = async () => { deleteCalls++; assert.equal(revokeSeen, false); await deletion.promise; };
  const timing = []; const signingOut = h.runtime.logout(); signingOut.then((value) => timing.push(value.ok));
  assert.equal(h.status().authenticated, false); assert.equal(h.status().quota, null);
  assert.equal(h.status().pendingLogin, null);
  const revocationAt = h.calls('token').length;
  assertSafe(h.status()); assert.throws(() => h.headers(), /not signed in/i);
  assert.equal(deleteCalls, 1);
  await flush(); assert.equal(deleteCalls, 1);
  await flush(); assert.deepEqual(timing, []);
  deletion.resolve(); const result = await signingOut; assert.equal(result.ok, true); await flush(); assert.deepEqual(timing, [true]);
  revokeSeen = true;
  assert.equal(h.status().authenticated, false); assert.equal(h.status().quota, null);
  assert.equal(h.calls('token').length, revocationAt); // no refresh begins after sign-out
  await h.shutdown();
});

test('cancelling login or logging out stops late responses from writing or authenticating', async () => {
  for (const action of ['cancelLogin', 'logout']) {
    const poll = deferred(), h = harness({ replies: { device: [json(200, device({ interval: 0 }))], token: [poll.promise] } });
    await h.runtime.login(); await h.waitFor(() => h.calls('token').length === 1);
    await h.runtime[action]();
    poll.resolve(json(200, token(T1, R1))); await flush();
    assert.equal(h.getRecord(), undefined); assert.equal(h.status().authenticated, false);
    assert.equal(h.status().pendingLogin, null); assert.throws(() => h.headers(), /not signed in/i);
    await h.shutdown();
  }
});

test('grants due for refresh proactively rotate, then fetch quota with the new access token', async () => {
  const clock = NOW + 121000;
  const h = harness({ disk: grantRecord(T0, R0, clock + 100000), replies: { token: [json(200, token(T1, R0))], quota: [json(200, quota())] } });
  h.state.clock += 5 * 60 * 1000; // fresh grant becomes due for proactive rotation, but is not expired
  h.runtime.start(); await h.waitFor(() => h.status().quota?.fiveHour.remainingPercent === 82);
  assert.deepEqual(h.state.logs, []); assert.equal(h.state.logs.length, 0); assert.equal(h.calls('token').length, 1); assert.equal(h.calls('quota').length, 1);
  assert.equal(h.calls('quota')[0].init.headers.Authorization, 'Bearer ' + T1);
  assert.equal(h.calls('token')[0].form.grant_type, 'refresh_token');
  assert.equal(h.calls('token')[0].form.refresh_token, R0);
  assert.equal(h.headers().authorization, 'Bearer ' + T1);
  assert.equal(h.getRecord().payload.refreshToken, R0);
  assert.equal(h.status().reauthRequired, false); assertSafe(h.status()); await h.shutdown();
});

const quotaAuthFailure = (response) => ({ ok: response.status >= 200 && response.status < 300, status: response.status, async text() { const raw = await response.text(); if (response.status === 401) return raw; const parsed = JSON.parse(raw); return JSON.stringify({ ...parsed, base_resp: { status_code: 1000048 } }); } });

test('quota HTTP 401 refreshes a still-valid access token once and retries', async () => {
  const h = harness({ disk: grantRecord(), replies: { token: [json(200, token(T1, R1))], quota: [quotaAuthFailure(json(401, {})), json(200, quota())] } });
  h.runtime.start(); await h.waitFor(() => h.status().quota?.fiveHour.remainingPercent === 82);
  assert.equal(h.calls('quota').length, 2); assert.equal(h.calls('token').length, 1);
  assert.equal(h.calls('token')[0].form.grant_type, 'refresh_token');
  assert.equal(h.calls('token')[0].form.refresh_token, R0);
  assert.equal(h.calls('quota')[0].init.headers.Authorization, 'Bearer ' + T0);
  assert.equal(h.calls('quota')[1].init.headers.Authorization, 'Bearer ' + T1);
  assert.equal(h.getRecord().payload.refreshToken, R1); assertSafe(h.status()); await h.shutdown();
});

test('token refresh preserves the previous refresh token when the response omits it', async () => {
  const clock = NOW + 121000;
  let released, refreshGate = false; const reply = { status: 200, ok: true, async text() { refreshGate = true; return JSON.stringify({ access_token: T1, token_type: 'Bearer', expires_in: 3600, scope: 'agent.default' }); } };
  const h = harness({ disk: grantRecord(T0, R0, clock + 100000), replies: { token: [reply], quota: [json(200, quota())] } });
  h.credentials.modifyRecord = async (key, change) => { assert.equal(key, CREDENTIAL_KEY); released = structuredClone(await change(structuredClone(h.getRecord()))); };
  h.state.clock += 5 * 60 * 1000;
  h.runtime.start(); await h.waitFor(() => refreshGate); await h.runtime.refresh();
  await h.waitFor(() => released !== undefined);
  assert.equal(released.kind, 'grant'); assert.equal(released.payload.refreshToken, R0);
  assert.equal(released.payload.expiresAtMs - released.payload.obtainedAtMs, 3600000);
  assert.equal(h.getRecord().payload.refreshToken, R0); assert.equal(h.calls('token').length, 1);
  assert.equal(h.status().authenticated, true);
  await h.shutdown();
});

test('definitive refresh failure reauthenticates; signed-out cleanup reports a failed revocation', async () => {
  const clock = NOW + 121000, h = harness({ disk: grantRecord(T0, R0, clock + 100000), replies: { token: [json(400, { error: 'invalid_grant' })], revoke: [json(500, { error: 'server_error' })], quota: [json(200, quota())] } });
  h.runtime.start(); await flush(); assert.equal(h.headers().authorization, 'Bearer ' + T0);
  h.state.clock += 3600000;
  const failed = await h.runtime.refresh(); assert.equal(failed.ok, true);
  await h.waitFor(() => h.status().reauthRequired === true);
  assert.equal(h.status().reauthRequired, true); assert.equal(h.status().quota, null);
  assert.throws(() => h.headers(), /re-?authentic|not signed in/i);
  assertSafe(h.status());
  const signedOut = await h.runtime.logout(); assert.equal(signedOut.ok, false); assert.equal(signedOut.error.code, 'REVOKE_FAILED');
  assert.equal(h.getRecord(), undefined); assert.equal(h.status().authenticated, false); assert.equal(h.status().quota, null);
  await h.shutdown();
});

test('malformed persisted grants are isolated and a new valid grant can replace them', async () => {
  const h = harness({ disk: { kind: 'grant', payload: { version: 1 } }, replies: { device: [json(200, device({ interval: 0 }))], token: [json(200, token(T1, R1))], quota: [json(200, quota())] } });
  h.runtime.start(); await flush(); assert.equal(h.status().authenticated, false); assert.equal(h.status().credentialError, 'CREDENTIAL_INVALID');
  assert.equal((await h.runtime.login()).ok, true); await h.waitFor(() => h.status().authenticated);
  assert.equal(h.headers().authorization, 'Bearer ' + T1); assert.equal(h.status().quota.fiveHour.remainingPercent, 82); await h.shutdown();
});

test('concurrent refresh requests share one network operation and dispose stops timers without clearing local access', async () => {
  const clock = NOW + 121000, response = deferred(), h = harness({ disk: grantRecord(T0, R0, clock + 100000), replies: { token: [response.promise], quota: [json(200, quota())] } });
  h.state.clock += 5 * 60 * 1000;
  h.runtime.start(); await flush();
  const attempts = [h.runtime.refresh(), h.runtime.refresh(), h.runtime.refresh()]; await flush();
  assert.equal(h.calls('token').length, 1);
  response.resolve(json(200, token(T1, R1))); const results = await Promise.all(attempts); assert.equal(results.every((result) => result.ok && result.status.authenticated), true);
  assert.equal(h.calls('token').length, 1); assert.equal(h.headers().authorization, 'Bearer ' + T1);
  h.runtime.dispose(); assert.equal(h.status().authenticated, true); assert.equal(h.headers().authorization, 'Bearer ' + T1); await flush();
});
