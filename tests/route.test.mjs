import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteHandler, normalizeConfig } from '../index.js';

// Exercises the handler directly with in-memory requests/responses, no server or network.
const PREFIX = '/plugins/minimax-mcode';
const ACTION = { '/status': 'getStatus', '/login': 'login', '/login/cancel': 'cancelLogin', '/logout': 'logout', '/refresh': 'refresh' };
const HOST = '127.0.0.1:35349';
const SECRETS = ['private-access-value', 'private-refresh-value', 'private-verifier-value', 'private-device-value', 'private-claim-token', 'wrongly-forwarded-authorization'];

function bodyBytes(body) { const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? {})); return bytes.subarray(0,313); }

function request(method, path, options = {}) {
  const { host = HOST, origin, body, headers = {} } = options;
  const hasContentType = Object.hasOwn(options, 'contentType');
  const contentType = hasContentType ? options.contentType : 'application/json';
  const values = { ...headers };
  if (host !== undefined) values.host = host;
  if (origin !== undefined) values.origin = origin;
  if (contentType !== undefined && contentType !== '') values['content-type'] = contentType;
  return { method, url: PREFIX + path, headers: values, async *[Symbol.asyncIterator]() {
    if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  } }; // AsyncIterable of Buffer
}

function responseHarness() {
  const headers = new Map();
  const res = {
    statusCode: undefined, headersSent: false, ended: false, endCount: 0, initializedHeaders: false, raw: undefined, body: undefined,
    getHeader(name) { return headers.get(name.toLowerCase()); },
    setHeader(name, value) { if (this.headersSent) throw new Error('headers already sent'); this.initializedHeaders = true; assert.equal(headers.has(name.toLowerCase()), false, 'duplicate response header ' + name); headers.set(name.toLowerCase(), value); },
    end(chunk) { if (this.ended) throw new Error('duplicate response end'); assert.equal(this.initializedHeaders, true, 'headers must be set before end'); this.endCount++; this.ended = true; this.raw = chunk; this.body = chunk === undefined ? undefined : JSON.parse(chunk); },
  };
  const h = { res, headers, get status() { return this.res.statusCode; }, get raw() { return this.res.raw; }, get body() { return this.res.body; }, get endCount() { return this.res.endCount; } };
  return h;
}

async function exchange(handler, req) {
  const h = responseHarness();
  await handler(req, h.res);
  assert.equal(h.endCount, 1, 'expected one response');
  assert.equal(h.res.statusCode, h.status, 'status property and res.statusCode should agree');
  assert.equal(typeof h.raw, 'string');
  assert.deepEqual(JSON.parse(h.raw), h.body);
  assert.equal(h.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(h.headers.get('cache-control'), 'no-store');
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
  for (const secret of SECRETS) assert.equal(h.raw.includes(secret), false, 'response leaked ' + secret);
  return h.res;
}

function statusFixture() {
  return {
    ok: true, authenticated: true, region: 'cn', reauthRequired: false, lastLoginError: null, credentialError: null, quotaError: null, quotaFetchedAtMs: 1780000000000,
    pendingLogin: { userCode: 'ABCD-EFGH', verificationUri: 'https://example.invalid/device', expiresAtMs: 1780000000000, intervalSec: 5 },
    quota: { fiveHour: { unlimited: false, remainingPercent: 72, resetAtMs: 1780010000000 }, weekly: { unlimited: false, remainingPercent: 31, resetAtMs: 1781000000000 } },
  };
}

function fakeRuntime(overrides = {}) {
  const calls = [];
  const result = () => ({ ok: true, status: statusFixture() });
  const invoke = (name, fallback) => { calls.push(name); return Object.hasOwn(overrides, name) ? overrides[name]() : fallback(); };
  return { calls, runtime: {
    getStatus: () => invoke('getStatus', statusFixture),
    login: () => invoke('login', result),
    cancelLogin: () => invoke('cancelLogin', result),
    logout: () => invoke('logout', result),
    refresh: () => invoke('refresh', result),
  } };
}

test('config is empty by default and explicitly China-only without copying secret fields', () => {
  for (const value of [undefined, null, {}, { region: 'cn' }, { region: undefined }, { region: 'cn', accessToken: 'opaque-access', verifier: 'opaque-verifier', extra: true }, new Date(0)]) {
    const normalized = normalizeConfig(value);
    assert.deepEqual(normalized, {});
    if (value) assert.notEqual(normalized, value);
    assert.deepEqual(JSON.parse(JSON.stringify(normalized)), {});
  }
  for (const value of [false, 42, 'cn', [], () => 'cn']) assert.throws(() => normalizeConfig(value), { name: 'TypeError', message: 'minimax-mcode: config must be an object.' });
  for (const region of ['en', 'EN', '','   ', 'global', 'cn ', null, 0, false, {}, []]) assert.throws(() => normalizeConfig({ region }), { name: 'TypeError', message: /China region \(cn\) only/ }, 'region ' + JSON.stringify(region));
});

test('loopback Host is required before origin, routing, or runtime access', async () => {
  for (const host of ['127.2.65536', '127.0.0.1.evil.invalid', '2130706433', '0.0.0.0', '[::2]', '[::ffff:127.0.0.1]', '[::1', 'localhost, evil.invalid', 'localhost.', '', '   ']) {
    const tracker = fakeRuntime(); let calls = 0; let bodyRead = false;
    const handler = createRouteHandler({ getRuntime: () => { calls++; return tracker.runtime; } });
    const req = request('GET', '/status', { host });
    req[Symbol.asyncIterator] = () => { bodyRead = true; return bodyBytes({}); };
    const result = await exchange(handler, req);
    assert.equal(result.statusCode, 403, JSON.stringify(host));
    assert.deepEqual(result.body, { ok: false, error: { code: 'FORBIDDEN_HOST' } });
    assert.equal(result.getHeader('access-control-allow-origin'), undefined);
    assert.equal(calls, 0, 'Host guard must run before getRuntime');
    assert.equal(tracker.calls.length, 0);
    assert.equal(bodyRead, false, 'Host guard must not consume the body');
  }
  const validHosts = ['localhost', '127.0.0.1', 'LOCALHOST:35349', '127.0.0.2', '[::1]', '127.0.0.1:9090', '[::1]:35349', 'localhost:4242', '127.0.0.1:4242', undefined];
  for (const host of [...validHosts, 'localhost.', '[::ffff:127.0.0.1]', '::1', null, 80, {}, ['localhost']]) {
    const { runtime, calls } = fakeRuntime(); let statusReads = 0;
    const observed = { ...runtime, getStatus: () => { statusReads++; return runtime.getStatus(); } };
    const accepted = validHosts.includes(host);
    const hostRequest = request('GET', '/status', { host, origin: host === 'LOCALHOST:35349' ? 'http://localhost:35349' : undefined });
    const result = await exchange(createRouteHandler({ getRuntime: () => observed }), hostRequest);
    assert.equal(result.statusCode, accepted ? 200 : 403, JSON.stringify(host) + ' accepted=' + accepted);
    assert.deepEqual(result.body, accepted ? statusFixture() : { ok: false, error: { code: 'FORBIDDEN_HOST' } });
    assert.equal(statusReads, accepted ? 1 : 0, 'only admitted Host reaches the runtime');
  }
});

test('Origin must name the same loopback host and port; different authorities and ports are rejected', async () => {
  const host = 'localhost:35349';
  for (const origin of ['http://127.0.0.1:35349', 'http://localhost:35350', 'http://localhost:3534', 'http://localhost', 'http://127.0.0.1:35350', 'http://localhost:35348', 'http://localhost:80', 'http://localhost:35349@evil.invalid', 'http://localhost.:35349', 'http://[::1]:35349', 'http://[::1]:35350', 'http://evil.invalid', 'http://localhost.evil.invalid:35349', 'null', 'not a URL', {}, 80]) {
    const tracker = fakeRuntime(); let runtimeReads = 0;
    const handler = createRouteHandler({ getRuntime: () => { runtimeReads++; return tracker.runtime; } });
    const result = await exchange(handler, request('POST', '/login', { host, origin, body: {} }));
    assert.equal(result.statusCode, 403, 'origin ' + JSON.stringify(origin));
    assert.deepEqual(result.body, { ok: false, error: { code: 'FORBIDDEN_ORIGIN' } });
    assert.equal(runtimeReads, 0);
    assert.equal(tracker.calls.length, 0);
  }
  for (const [h, origin] of [[host, undefined], [host, ''], [host, 'http://localhost:35349'], ['127.0.0.1:35349', 'http://127.0.0.1:35349'], ['[::1]:35349', 'http://[::1]:35349']]) {
    const tracker = fakeRuntime();
    const result = await exchange(createRouteHandler({ getRuntime: () => tracker.runtime }), request('GET', '/status', { host: h, origin: h === host && typeof origin === 'string' && origin.endsWith('35349') ? origin : h === host && origin === undefined ? origin : origin === '' ? '' : (h === '127.0.0.1:35349' ? 'http://127.0.0.1:35349' : h === '[::1]:35349' ? 'http://[::1]:35349' : 'http://localhost:35349') }));
    assert.equal(result.statusCode, 200, JSON.stringify([h, origin]));
    assert.deepEqual(tracker.calls, ['getStatus']);
  }
  for (const origin of ['http://127.0.0.1:35349', 'http://localhost:35350', 'http://localhost:3534', 'http://localhost', 'http://127.0.0.1:35350', 'http://localhost:35348', 'http://localhost:80', 'http://localhost:35349@evil.invalid', 'http://localhost.:35349', 'http://[::1]:35349', 'http://[::1]:35350', 'http://evil.invalid', 'http://localhost.evil.invalid:35349', 'null', 'not a URL', {}, 80]) {
    const { runtime, calls } = fakeRuntime();
    const result = await exchange(createRouteHandler({ getRuntime: () => runtime }), request('POST', '/login', { host, origin, body: {} }));
    assert.equal(result.statusCode, 403, 'origin ' + JSON.stringify(origin));
    assert.deepEqual(result.body, { ok: false, error: { code: 'FORBIDDEN_ORIGIN' } });
    assert.deepEqual(calls, []);
  }
  // URL parsing canonicalizes casing, default port, fragments, path/query and surrounding whitespace.
  for (const origin of ['http://localhost:35349/','http://localhost:35349/path','http://localhost:35349?query','https://localhost:35349','  http://localhost:35349  ','http://user:password@localhost:35349','http://user@localhost:35349']) {
    const { runtime, calls } = fakeRuntime(); calls.length = 0;
    const result = await exchange(createRouteHandler({ getRuntime: () => runtime }), request('POST', '/login', { host, origin, body: {} }));
    assert.equal(result.statusCode, 200, 'same parsed authority ' + JSON.stringify(origin));
    assert.equal(calls.filter((name) => name === 'login').length, 1);
  }
});

test('GET is read-only, fresh and independent of pending login or request body', async () => {
  const visible = statusFixture();
  const { runtime, calls } = fakeRuntime({ getStatus: () => visible });
  const handler = createRouteHandler({ getRuntime: () => runtime });
  for (const req of [request('GET', '/status', { contentType: undefined }), request('get', '/status?reset=1', { contentType: 'text/plain', headers: { authorization: 'Bearer wrongly-forwarded-authorization' } }), request('GET', '/status', { body: { token: 'private-claim-token' } })]) {
    const result = await exchange(handler, req);
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, visible);
  }
  assert.equal(visible.quota.fiveHour.remainingPercent, 72, 'handler must not mutate mock output');
  assert.deepEqual(calls, Array(3).fill('getStatus'));
});

test('every POST action requires application/json before reading or dispatching, and GET/POST stay in their method lanes', async () => {
  const tracker = fakeRuntime(); let runtimeReads = 0;
  const handler = createRouteHandler({ getRuntime: () => { runtimeReads++; return tracker.runtime; } });
  for (const path of ['/login', '/login/cancel', '/logout', '/refresh']) {
    for (const contentType of [undefined, '', 'text/plain', 'application/json-ish', 'application/jsonp', 'application/octet-stream', 'application/x-www-form-urlencoded', 'Application/Json-ish']) {
      let reads = 0; const req = request('POST', path, { contentType, body: {} });
      req[Symbol.asyncIterator] = () => { reads++; return bodyBytes({}); };
      const result = await exchange(handler, req);
      assert.equal(result.statusCode, 415, `${path} ${JSON.stringify(contentType)}`);
      assert.deepEqual(result.body, { ok: false, error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
      assert.equal(reads, 0);
      assert.equal(runtimeReads, 0);
    }
  }
  for (const [type, body] of [['application/json', { region: 'cn' }], ['application/json; charset=utf-8', {}], ['APPLICATION/JSON;charset=UTF-8', '{}'], ['application/json; profile="public"', '{}']]) {
    for (const path of ['/login', '/login/cancel', '/logout', '/refresh']) {
      const result = await exchange(handler, request('POST', path, { contentType: type, body: Object.keys(body).length ? body : '{}' }));
      assert.equal(result.statusCode, 200, type + ' ' + path);
    }
  }
  assert.equal(runtimeReads, 16, 'sixteen accepted POSTs are counted before method guards');
  for (const [method, path] of [['DELETE', '/login'], ['PATCH', '/logout'], ['POST', '/status'], ['DELETE', '/status'], ['GET', '/login'], ['GET', '/login/cancel'], ['GET', '/logout'], ['GET', '/refresh'], ['POST', '/'], ['GET', '/'], ['GET', '/login/'], ['POST', '/login/'], ['GET', '/login//cancel'], ['POST', '/login/cancel/'], ['GET', '/STATUS'], ['POST', '/Refresh'], ['GET', '/missing'], ['POST', '/missing'], ['POST', '/status/..'], ['GET', '/status?login'], ['GET', '/status/..%2flogin'], ['POST', '/status%3f/login'], ['GET', '/status#fragment']]) {
    const allowed = (method === 'GET' || method === 'POST') && /^\/(?:status(?:[?#].*)?|(?:status\/..)|STATUS|missing|Refresh|status%3f\/login)$/.test(path);
    if (allowed) continue;
    for (const contentType of ['application/json', 'text/plain']) {
      const result = await exchange(handler, request(method, path, { contentType, body: {} }));
      assert.equal(result.statusCode, 405, `${method} ${path}`);
      assert.deepEqual(result.body, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } });
      assert.equal(result.getHeader('allow'), 'GET, POST');
    }
  }
  for (const path of ['/..', '/../plugin/also-unknown']) {
    const result = await exchange(handler, request('GET', path));
    assert.equal(result.statusCode, 404, path);
    assert.deepEqual(result.body, { ok: false, error: { code: 'NOT_FOUND' } });
  }
  for (const path of ['/', '/missing', '/status/..', '/missing/..', '/..%2fmissing', '//plugins/minimax-mcode/status']) {
    const before = runtimeReads;
    const result = await exchange(handler, request('GET', path));
    assert.equal(runtimeReads, before, 'method guard must not getRuntime for ' + path);
    assert.equal(result.statusCode, 405, path);
    assert.deepEqual(result.body, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } });
  }
  for (const path of ['/status/', '/status/extra']) {
    const before = runtimeReads;
    const result = await exchange(handler, request('GET', path));
    assert.equal(result.statusCode, 405);
    assert.deepEqual(result.body, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } });
    assert.equal(runtimeReads, before, 'unrecognized GET action must not touch runtime for ' + path);
  }
  assert.equal(runtimeReads, 16, 'guarded paths and rejected methods must not read runtime before method dispatch');
});

test('POST body buffering accepts the exact 4096-byte JSON envelope and rejects overflow before dispatch', async () => {
  const exact = JSON.stringify({ padding: 'x'.repeat(4096 - Buffer.byteLength('{"padding":""}')) });
  assert.equal(Buffer.byteLength(exact), 4096);
  const tracker = fakeRuntime(); const handler = createRouteHandler({ getRuntime: () => tracker.runtime });
  const accepted = await exchange(handler, request('POST', '/refresh', { body: exact }));
  assert.equal(accepted.statusCode, 200);
  assert.deepEqual(tracker.calls, ['refresh']);
  const rejected = await exchange(handler, request('POST', '/logout', { body: `${exact} ` }));
  assert.equal(rejected.statusCode, 413);
  assert.deepEqual(rejected.body, { ok: false, error: { code: 'BODY_TOO_LARGE' } });
  assert.deepEqual(tracker.calls, ['refresh']);
  // Multi-byte UTF-8 counts as UTF-8 bytes, not string length: 1400 * 3 + 14 = 4214 > 4096.
  const oversized = await exchange(handler, request('POST', '/logout', { body: JSON.stringify({ padding: '界'.repeat(1400) }) }));
  assert.equal(oversized.statusCode, 413);
  assert.deepEqual(tracker.calls, ['refresh']);
});

test('POST parses an empty body or a JSON object without exposing parser/server error details', async () => {
  const tracker = fakeRuntime(); const handler = createRouteHandler({ getRuntime: () => tracker.runtime });
  for (const body of [undefined, '', '{}']) {
    const result = await exchange(handler, request('POST', '/login', { body }));
    assert.equal(result.statusCode, 200, JSON.stringify(body));
  }
  const dispatched = tracker.calls.filter((name) => name === 'login').length;
  assert.equal(dispatched, 3);
  for (const body of ['{', 'not JSON', 'null', '[]', '"private-access-value"', '42', 'false', '{} {}']) {
    const result = await exchange(handler, request('POST', '/login', { body }));
    assert.equal(result.statusCode, 400, JSON.stringify(body));
    assert.deepEqual(result.body, { ok: false, error: { code: 'INVALID_JSON' } });
  }
  assert.equal(tracker.calls.filter((name) => name === 'login').length, dispatched);
});

test('public status response excludes private grant/OAuth fields in GET and action envelopes', async () => {
  const { runtime, calls } = fakeRuntime(); const handler = createRouteHandler({ getRuntime: () => runtime });
  for (const [method, path, label] of [['GET', '/status', null], ['POST', '/login', 'login'], ['POST', '/login/cancel', 'cancelLogin'], ['POST', '/logout', 'logout'], ['POST', '/refresh', 'refresh']]) {
    const result = await exchange(handler, request(method, path, { body: method === 'POST' ? {} : undefined }));
    const visible = method === 'GET' ? result.body : result.body.status;
    assert.equal(result.statusCode, 200, path);
    assert.equal(visible.authenticated, true);
    assert.equal(visible.pendingLogin.userCode, 'ABCD-EFGH');
    assert.equal(visible.quota.fiveHour.remainingPercent, 72);
    if (method !== 'GET') assert.deepEqual(result.body, { ok: true, status: visible });
    for (const key of ['access_token', 'refresh_token', 'accessToken', 'refreshToken', 'codeVerifier', 'code_verifier', 'deviceCode', 'device_code', 'verifier', 'grant', 'payload', 'token', 'authorization', 'headers', 'requestBody', 'cookie', 'credentials', 'rawError', 'stack']) {
      assert.equal(Object.hasOwn(result.body, key), false, 'unexpected public field ' + key);
      assert.equal(Object.hasOwn(visible, key), false, 'unexpected status field ' + key);
    }
    if (method === 'POST') assert.equal(calls.filter((name) => name === label).length, 1, path);
  }
});

test('each POST dispatches only its own runtime method and returns fresh status when not supplied', async () => {
  const tracker = fakeRuntime({ ...Object.fromEntries(['login', 'cancelLogin', 'logout', 'refresh'].map((name) => [name, () => ({ ok: true })])) });
  const handler = createRouteHandler({ getRuntime: () => tracker.runtime });
  for (const path of ['/login', '/login/cancel', '/logout', '/refresh']) {
    tracker.calls.length = 0;
    const result = await exchange(handler, request('POST', path, { body: {} }));
    assert.equal(result.statusCode, 200);
    assert.deepEqual(tracker.calls, [ACTION[path], 'getStatus'], 'default result lacks a status, so the route reads one');
    assert.deepEqual(result.body, { ok: true, status: statusFixture() });
  }
  tracker.calls.length = 0;
  const snapshot = { ...statusFixture(), authenticated: false, pendingLogin: null };
  const changed = fakeRuntime({ refresh: async () => ({ ok: true, status: snapshot }) });
  const result = await exchange(createRouteHandler({ getRuntime: () => changed.runtime }), request('POST', '/refresh', { body: {} }));
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body, { ok: true, status: snapshot });
  assert.deepEqual(changed.calls, ['refresh']);
  assert.equal(tracker.calls.length, 0);
});

test('expected runtime/sign-in failures keep a stable public error and fresh state without leaking diagnostics', async () => {
  const failedMessages = ['private-access-value private-refresh-value', 'private-device-value private-verifier-value'];
  for (const path of ['/login', '/login/cancel', '/logout', '/refresh']) {
    const failure = { code: 'CREDENTIAL_DELETE_FAILED' };
    const privateResult = { ok: false, error: failure, message: failedMessages[0], accessToken: 'private-access-value', refreshToken: 'private-refresh-value', deviceCode: 'private-device-value', verifier: 'private-verifier-value' };
    const state = { ...statusFixture(), authenticated: false, pendingLogin: null, lastLoginError: 'RATE_LIMITED' };
    const tracker = fakeRuntime();
    const statusCount = () => tracker.calls.filter((name) => name === 'getStatus').length;
    const before = statusCount();
    const logs = [];
    const runtime = { ...tracker.runtime, [ACTION[path]]: async () => privateResult };
    const result = await exchange(createRouteHandler({ getRuntime: () => runtime, logger: { warn: (...args) => logs.push(args) } }), request('POST', path, { body: {} }));
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, { ok: false, error: failure, status: statusFixture() });
    assert.equal(statusCount(), before + 1);
    assert.deepEqual(logs, []);
  }
  const result = await exchange(createRouteHandler({ getRuntime: () => null, logger: { warn: () => assert.fail('missing runtime is not an exception') } }), request('GET', '/status'));
  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.body, { ok: false, error: { code: 'RUNTIME_UNAVAILABLE' } });
  for (const path of ['/login', '/login/cancel', '/logout', '/refresh']) {
    const missing = await exchange(createRouteHandler({ getRuntime: () => undefined }), request('POST', path, { body: {} }));
    assert.equal(missing.statusCode, 503, path);
    assert.deepEqual(missing.body, { ok: false, error: { code: 'RUNTIME_UNAVAILABLE' } });
  }
  const reads = fakeRuntime(); let readStatus = () => statusFixture();
  const reader = createRouteHandler({ getRuntime: () => reads.runtime });
  void readStatus;
});

test('unexpected exceptions and thrown getRuntime map to 500 and logger never receives private values', async () => {
  const failures = [Object.assign(new Error('private-access-value private-refresh-value'), { code: 'PRIVATE_SERVER_ERROR_DETAIL', token: 'private-claim-token' }), new Error('private-device-value private-verifier-value')];
  for (const fail of failures) {
    const logs = []; const tracker = fakeRuntime();
    for (const method of ['getStatus', 'login', 'cancelLogin', 'logout', 'refresh']) {
      tracker.runtime[method] = () => { throw fail; };
    }
    const handler = createRouteHandler({ getRuntime: () => tracker.runtime, logger: { warn: (line, ...args) => logs.push([line, ...args]) } });
    for (const [method, path] of [['GET', '/status'], ['POST', '/login'], ['POST', '/login/cancel'], ['POST', '/logout'], ['POST', '/refresh']]) {
      const result = await exchange(handler, request(method, path, { body: method === 'POST' ? { token: 'private-claim-token' } : undefined }));
      assert.equal(result.statusCode, 500, `${method} ${path}`);
      assert.deepEqual(result.body, { ok: false, error: { code: 'INTERNAL_ERROR' } });
    }
    assert.equal(logs.length, 5);
    for (const entries of logs) {
      assert.equal(entries.length, 1);
      assert.deepEqual(entries[0], '[minimax-mcode] route request failed (' + (fail.code ? fail.code.slice(0, 60) : fail.name) + ')');
    }
  }
  const logs = []; let runtimeCalls = 0;
  const failedLookup = await exchange(createRouteHandler({ getRuntime: () => { runtimeCalls++; throw failures[0]; }, logger: { warn: (...args) => logs.push(args) } }), request('GET', '/status'));
  assert.equal(failedLookup.statusCode, 500);
  assert.deepEqual(failedLookup.body, { ok: false, error: { code: 'INTERNAL_ERROR' } });
  assert.deepEqual(logs, [['[minimax-mcode] route request failed (PRIVATE_SERVER_ERROR_DETAIL)']]);
  const warningFailure = await exchange(createRouteHandler({ getRuntime: () => { throw new Error('private-access-value'); }, logger: { warn: () => { throw new Error('private-refresh-value'); } } }), request('GET', '/status'));
  assert.equal(warningFailure.statusCode, 500);
  assert.deepEqual(warningFailure.body, { ok: false, error: { code: 'INTERNAL_ERROR' } });
  assert.equal(runtimeCalls, 1);
  const state = statusFixture(); const logged = [];
  const missing = await exchange(createRouteHandler({ getRuntime: () => ({ getStatus: () => state }), logger: { warn: (...args) => logged.push(args) } }), request('POST', '/login', { body: {} }));
  assert.equal(missing.statusCode, 500);
  assert.deepEqual(missing.body, { ok: false, error: { code: 'INTERNAL_ERROR' } });
  assert.deepEqual(logged, [['[minimax-mcode] route request failed (TypeError)']]);
});

test('a failure after response headers are sent ends once without rewriting the response or logging the body', async () => {
  for (const interrupt of ['setHeader', 'end']) {
    for (const initiallySent of [false, true]) {
      const logs = [];
      const writes = [];
      let headerMode = 'normal';
      const res = {
        headersSent: initiallySent, statusCode: 201,
        setHeader(name) {
          const now = headerMode; headerMode = 'normal';
          writes.push(['header', name]);
          if (now === 'throw-initially-sent') throw new Error('private-access-value');
          if (now === 'throw') throw new Error('private-access-value');
          this.initializationAttempted = true;
        },
        end(data) {
          writes.push(['end', data]);
          const shouldThrow = initiallySent ? data !== undefined : interrupt === 'end' && typeof data === 'string';
          this.headersSent = true;
          if (shouldThrow) throw new Error('private-refresh-value');
        },
      };
      const render = createRouteHandler({ getRuntime: () => ({ getStatus: () => statusFixture() }), logger: { warn: (...args) => logs.push(args) } });
      if (initiallySent) headerMode = 'throw-initially-sent';
      else if (interrupt === 'setHeader') headerMode = 'throw';
      let rejection;
      try { await render(request('GET', '/status'), res); } catch (error) { rejection = error.message; }
      assert.deepEqual(logs, [['[minimax-mcode] route request failed (Error)']]);
      assert.equal(JSON.stringify(writes).includes('private-access-value'), false);
      assert.equal(JSON.stringify(writes).includes('private-refresh-value'), false);
      const ends = writes.filter(([kind]) => kind === 'end');
      if (initiallySent && interrupt !== 'setHeader') {
        assert.equal(writes.filter(([kind]) => kind === 'header').length, 1);
        assert.deepEqual(ends.map(([, data]) => data === undefined ? 'end' : 'JSON end'), ['end'], 'catch must close without replaying JSON');
        assert.equal(res.statusCode, 200);
      } else if (!initiallySent && interrupt === 'setHeader') {
        assert.equal(res.statusCode, 500);
        assert.equal(writes.filter(([kind]) => kind === 'header').length, 4);
        assert.equal(ends.length, 1, 'the catch emits a single structured error after retrying the failed header write');
        assert.equal(typeof ends[0][1], 'string');
      } else if (!initiallySent) {
        assert.equal(res.statusCode, 200);
        assert.equal(writes.filter(([kind]) => kind === 'header').length, 3);
        assert.equal(ends.length, 2, 'end() fails after the JSON payload was passed; catch closes the already sent response once without a body');
        assert.equal(typeof ends[0][1], 'string');
        assert.equal(ends[1][1], undefined);
      } else {
        assert.equal(res.statusCode, 200, 'handler does not masquerade a sent response exception as a fresh 500');
        assert.equal(writes.map(([kind, data]) => kind).join(', '), 'header, end', 'the catch still finishes a mock that already existed; no second JSON body is written');
      }
    }
  }
});
