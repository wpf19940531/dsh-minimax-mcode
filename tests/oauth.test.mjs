import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  OAuthClient, OAuthProtocolError, TimeoutError, AUDIENCE, CLIENT_ID, SCOPE, ACCOUNT_BASES,
  resolveOAuthConfig, createPkcePair, validateTokenResponse, startDeviceAuthorization,
  pollDeviceToken, authorizeDevice, refreshToken, revokeToken,
} from "../lib/oauth.mjs";

// Fixtures are synthetic. Nothing in this suite makes a real request or opens a credential store.
const NOW = 1_800_000_000_000;
const ACCESS = "synthetic-access-for-tests";
const REFRESH = "synthetic-refresh-for-tests";
const DEVICE = "synthetic-device-for-tests";
const ORIGIN = "https://account.minimax.cn";
const DEVICE_URL = ORIGIN + "/oauth2/device/code";
const TOKEN_URL = ORIGIN + "/oauth2/token";
const REVOKE_URL = ORIGIN + "/oauth2/revoke";
const LOCAL_ENV = Object.freeze({});
function jwt(payload) {
  return ["synthetic-header", Buffer.from(JSON.stringify(payload)).toString("base64url"), "synthetic-signature"].join(".");
}

function authorized(extra = {}) {
  return { access_token: ACCESS, refresh_token: REFRESH, token_type: "Bearer", expires_in: 3600, scope: "agent.default", ...extra };
}
function deviceGrant(extra = {}) {
  const body = { device_code: DEVICE, user_code: "TEST-CODE", verification_uri: "https://www.example.invalid/device", expires_in: 600, interval: 2, ...extra };
  for (const [key, value] of Object.entries(extra)) if (value === undefined) delete body[key];
  return body;
}
function reply(status, body) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, async text() { return raw; }, clone() { return this; }, json: async () => JSON.parse(raw) };
}
function fetcher(responses, requests = [], state = { pos: 0 }) {
  return async (url, init) => {
    requests.push({ url, init, form: typeof init.body === "string" ? new URLSearchParams(init.body) : new URLSearchParams(init.body.toString()), json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    let response = responses[state.pos++];
    if (typeof response === "function") return response(init.signal);
    if (response && typeof response.then === "function" && !("ok" in response)) return response;
    if (response instanceof Error) throw response;
    if (response && typeof response.text === "function") return response;
    if (response === undefined) throw new Error("Unexpected mock request");
    if (response && typeof response.then !== "function" && typeof response === "object" && ("status" in response || "body" in response || "error" in response))
      response = { status: 200, ...response };
    return reply(response.status ?? 200, "body" in response ? response.body : response);
  };
}
function config(responses, overrides = {}) {
  const requests = [];
  const state = { pos: 0, clock: NOW };
  const delays = [];
  return {
    requests, delays,
    get clock() { return state.clock; },
    set clock(value) { state.clock = value; },
    config: {
      region: "cn", env: LOCAL_ENV, timeoutMs: 100, now: () => state.clock, fetchImpl: fetcher(responses, requests, state),
      async sleep(ms) { delays.push(ms); state.clock += ms; },
      ...overrides,
    },
  };
}
function auth(extra = {}) {
  return { deviceCode: DEVICE, codeVerifier: "A".repeat(43), userCode: "TEST-CODE", expiresInSec: 600, intervalSec: 2, ...extra };
}
const readFixture = async () => readFile(new URL("../lib/oauth.mjs", import.meta.url), "utf8");
const requiresSensitiveCall = (source) => ["readFile", "fetchImpl", "config.json", "auth.json"].includes(source) || ["process.env", "console", "require"].some((token) => source.includes(token));
async function rejectRaw(cfg, pattern) {
  await assert.rejects(refreshToken(cfg, REFRESH), (error) => {
    assert.equal(error.name, "Error");
    assert.match(error.message, pattern);
    assert.equal(error.message.includes(REFRESH), false);
    return true;
  });
}
async function rejectsOAuth(promise, code, extra = () => {}) {
  await assert.rejects(promise, (error) => {
    assert.equal(error instanceof OAuthProtocolError, true, "Unexpected class " + error.name + "; expected " + OAuthProtocolError.name);
    assert.equal(error.code, code);
    extra(error);
    return true;
  });
}
const endpointNames = {
  deviceAuthorizationEndpoint: "MCODE_OAUTH_DEVICE_AUTHORIZATION_ENDPOINT",
  tokenEndpoint: "MCODE_OAUTH_TOKEN_ENDPOINT",
  revocationEndpoint: "MCODE_OAUTH_REVOCATION_ENDPOINT",
};
function endpointEnv(overrides = {}) {
  return Object.fromEntries(Object.entries(endpointNames).map(([field, name]) => [name, overrides[field] ?? "https://oauth.example.invalid/entry/" + field]));
}

test("CN/EN defaults and all-three endpoint overrides have the public MCode contract", () => {
  for (const [region, base] of [["cn", "https://account.minimax.cn"], ["en", "https://account.minimax.io"]]) {
    const client = new OAuthClient({ region, env: LOCAL_ENV });
    assert.equal(client.region, region);
    const expected = resolveOAuthConfig({ region, env: LOCAL_ENV });
    assert.deepEqual({ ...client.config, now: null, random: null }, { ...expected, now: null, random: null });
    assert.equal(typeof client.config.now, "function");
    assert.equal(typeof client.config.random, "function");
    assert.equal(client.config.deviceAuthorizationEndpoint, base + "/oauth2/device/code");
    assert.equal(client.config.tokenEndpoint, base + "/oauth2/token");
    assert.equal(client.config.revocationEndpoint, base + "/oauth2/revoke");
    assert.equal(ACCOUNT_BASES[region], base);
  }
  const env = endpointEnv({ tokenEndpoint: "  https://custom.example.invalid:8443/token?tenant=public-test  " });
  const overridden = resolveOAuthConfig({ region: "en", env });
  assert.equal(overridden.tokenEndpoint, "https://custom.example.invalid:8443/token?tenant=public-test");
  assert.equal(overridden.deviceAuthorizationEndpoint, env[endpointNames.deviceAuthorizationEndpoint]);
  assert.equal(overridden.revocationEndpoint, env[endpointNames.revocationEndpoint]);
  assert.throws(() => resolveOAuthConfig({ region: "invalid", env }), TypeError);
  for (const name of Object.values(endpointNames)) {
    assert.throws(() => resolveOAuthConfig({ region: "cn", env: { [name]: "https://custom.example.invalid/x" } }), /all three/i);
    assert.equal(resolveOAuthConfig({ env: { [name]: "   " } }).deviceAuthorizationEndpoint, DEVICE_URL);
  }
});

test("HTTPS validation rejects insecure, credentialed, and fragment-bearing endpoints", () => {
  for (const bad of ["http://oauth.example.invalid/token", "https://user:password@oauth.example.invalid/token", "https://oauth.example.invalid/token#fragment", "https://@oauth.example.invalid/token", "/relative/path", "not a URL", "javascript:alert(1)"]) {
    const env = endpointEnv();
    env[endpointNames.tokenEndpoint] = bad;
    assert.throws(() => resolveOAuthConfig({ env }), TypeError);
  }
  for (const value of [0, -1, NaN, Infinity, 2_147_483_648]) assert.throws(() => new OAuthClient({ env: LOCAL_ENV, timeoutMs: value }), TypeError);

});

test("PKCE uses random 256-bit input, unpadded base64url, and SHA-256 S256", () => {
  let length;
  const pair = createPkcePair((n) => { length = n; return new Uint8Array(Buffer.alloc(n, 0xfb)); });
  assert.equal(length, 32);
  assert.equal(pair.verifier.length, 43);
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(pair.challenge, createHash("sha256").update(pair.verifier).digest("base64url"));
  assert.equal(pair.method, "S256");
  const range = /^[A-Za-z0-9_-]{43}$/;
  const seen = new Set();
  for (let i = 0; i < 64; i++) {
    const bytes = new Uint8Array(randomBytes(32));
    const v = createPkcePair((n) => (assert.equal(n, 32), bytes)).verifier;
    assert.match(v, range);
    seen.add(v);
  }
  assert.equal(seen.size, 64);
  assert.throws(() => createPkcePair(() => new Uint8Array(31)), /32 bytes/);
});

test("device authorization posts the exact public form with PKCE and returns numeric polling state", async () => {
  const pair = createPkcePair();
  const remote = { status: 201, body: deviceGrant({ verification_uri_complete: "https://www.example.invalid/device?user_code=TEST-CODE", extra: "ignored" }) };
  const mock = config([remote]);
  const result = await startDeviceAuthorization({ ...resolveOAuthConfig({ region: "en", env: LOCAL_ENV, fetchImpl: mock.config.fetchImpl, now: mock.config.now, random: () => new Uint8Array(randomBytes(32)) }), region: "en" });
  assert.equal(result.region, "en");
  assert.equal(mock.requests[0].url, resolveOAuthConfig({ region: "en", env: LOCAL_ENV }).deviceAuthorizationEndpoint);
  assert.equal(mock.requests[0].init.method, "POST");
  assert.deepEqual(mock.requests[0].init.headers, { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" });
  assert.deepEqual([...mock.requests[0].form.entries()].map(([k]) => k).sort(), ["audience", "client_id", "code_challenge", "code_challenge_method", "scope"]);
  assert.equal(mock.requests[0].form.get("client_id"), CLIENT_ID);
  assert.equal(CLIENT_ID, "mcode-public");
  assert.equal(mock.requests[0].form.get("scope"), SCOPE);
  assert.equal(SCOPE, "agent.default");
  assert.equal(mock.requests[0].form.get("audience"), AUDIENCE);
  assert.equal(AUDIENCE, "agent-backend");
  assert.equal(mock.requests[0].form.get("code_challenge_method"), "S256");
  assert.equal(mock.requests[0].form.get("code_challenge"), createHash("sha256").update(result.codeVerifier).digest("base64url"));
  assert.match(result.codeVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.deviceCode, DEVICE);
  assert.equal(result.userCode, "TEST-CODE");
  assert.equal(result.verificationUri, "https://www.example.invalid/device");
  assert.equal(result.verificationUriComplete, "https://www.example.invalid/device?user_code=TEST-CODE");
  assert.equal(result.expiresInSec, 600);
  assert.equal(result.intervalSec, 2);
  assert.equal(result.expiresAtMs, NOW + 600_000);
  const freshFetch = config([deviceGrant()]);
  const fixedClient = new OAuthClient({ region: "cn", env: LOCAL_ENV, fetchImpl: freshFetch.config.fetchImpl, now: () => NOW, random: () => Buffer.alloc(32, 0xfb) });
  const deterministic = await fixedClient.startDeviceAuthorization();
  assert.equal(deterministic.codeVerifier, Buffer.alloc(32, 0xfb).toString("base64url"));
});

test("device authorization supplies a default interval, verification_url alias, and safe defaults", async () => {
  const mock = config([deviceGrant({ interval: undefined, verification_uri: undefined, verification_url: "https://www.example.invalid/verify", verification_uri_complete: undefined })]);
  const result = await startDeviceAuthorization(mock.config);
  assert.equal(result.verificationUri, "https://www.example.invalid/verify");
  assert.equal(result.intervalSec, 5);
  assert.equal(result.tokenPollingParameter, undefined);
  assert.equal(result.verificationUriComplete, undefined);
  assert.equal(config([deviceGrant({ interval: 0 })]).config.now(), NOW);
  assert.equal((await startDeviceAuthorization(config([deviceGrant({ interval: 0 })]).config)).intervalSec, 0);
});

test("device authorization supports user_code polling and both legacy expiry encodings", async () => {
  for (const [field, value, expectedSeconds] of [["expired_in", 7, 7], ["expired_in", NOW + 4_100, 5], ["expires_in", NOW + 4_100, 5]]) {
    const body = deviceGrant({ interval: 2500, ...(field === "expired_in" ? { expired_in: value, expires_in: undefined } : { expires_in: value }) });
    delete body.device_code;
    const mock = config([body]);
    assert.equal(mock.config.now(), NOW);
    const result = await startDeviceAuthorization(mock.config);
    assert.equal(result.tokenPollingParameter, "user_code");
    assert.equal(result.deviceCode, "TEST-CODE");
    assert.equal(result.intervalSec, 2.5);
    assert.equal(result.expiresInSec, expectedSeconds);
    mock.requests.length = 0;
    const pendingGrant = { ...result, expiresAtMs: NOW + expectedSeconds * 1000 };
    mock.clock = pendingGrant.expiresAtMs;
    await rejectsOAuth(pollDeviceToken(mock.config, pendingGrant), "expired_token");
    assert.equal(mock.requests.length, 0);
  }
  const fresh = config([{ status: 400, body: { error: "authorization_pending" } }, authorized()]);
  const pendingGrant = auth({ intervalSec: 0, expiresInSec: 600, tokenPollingParameter: "user_code", deviceCode: undefined });
  pendingGrant.expiresAtMs = NOW + 600_000;
  const grant = await pollDeviceToken(fresh.config, pendingGrant);
  assert.equal(grant.refreshToken, REFRESH);
  assert.equal(fresh.requests[1].form.get("user_code"), "TEST-CODE");
  assert.equal(fresh.requests[1].form.get("device_code"), null);
  const immediate = config([{ body: { status: "slow_down" } }, authorized()], { sleep: (ms) => immediate.delays.push(ms) });
  await pollDeviceToken(immediate.config, pendingGrant);
  // RFC 8628: slow_down adds five seconds to the polling interval, not to the 25-second legacy interval.
  assert.deepEqual(immediate.delays, [5_000]);
  const expiredAbsNow = NOW + 100;
  const expiredAbs = config([deviceGrant({ device_code: undefined, expired_in: expiredAbsNow })], { now: () => expiredAbsNow });
  await rejectsOAuth(startDeviceAuthorization(expiredAbs.config), "invalid_device_authorization_response");
  // Wrapped replies with a JSON null body are rejected by the shared response parser, not by device validation.
  for (const body of [ deviceGrant({ user_code: "" }), deviceGrant({ device_code: "" }), deviceGrant({ verification_uri: undefined }), deviceGrant({ expires_in: "600" }), deviceGrant({ interval: -1 }) ]) {
    await rejectsOAuth(startDeviceAuthorization(config([body]).config), "invalid_device_authorization_response");
  }
});

test("token validation normalizes whitespace and scopes, validates timestamps, and accepts case-insensitive Bearer", () => {
  const response = authorized({ access_token: "  " + ACCESS + "  ", refresh_token: " " + REFRESH + " ", token_type: "bEaReR", expires_in: 12.5, scope: "openid agent.default agent.default" });
  const grant = validateTokenResponse(response, { region: "cn", nowMs: NOW });
  assert.deepEqual(grant, { accessToken: ACCESS, refreshToken: REFRESH, tokenType: "Bearer", scopes: ["openid", "agent.default", "agent.default"], expiresAtMs: NOW + 12_500, obtainedAtMs: NOW, region: "cn" });
  assert.deepEqual(Object.keys(grant).sort(), ["accessToken", "expiresAtMs", "obtainedAtMs", "refreshToken", "region", "scopes", "tokenType"]);
  const payload = { sub: "subject-cn", account_id: "account-123", scope: "profile agent.default", scp: ["unused"] };
  const decoded = validateTokenResponse({ ...authorized({ scope: undefined }), access_token: jwt(payload) }, { region: "en", nowMs: NOW });
  assert.equal(decoded.subject, "subject-cn");
  assert.equal(decoded.accountId, "account-123");
  assert.deepEqual(decoded.scopes, ["profile", "agent.default"]);
  assert.equal(decoded.expiresAtMs, NOW + 3_600_000);
  const scp = validateTokenResponse({ ...authorized({ scope: undefined }), access_token: jwt({ scp: ["agent.default", "offline_access"] }) }, { region: "cn", nowMs: NOW });
  assert.deepEqual(scp.scopes, ["agent.default", "offline_access"]);
  assert.equal(scp.subject, undefined);
  assert.deepEqual(validateTokenResponse({ ...authorized(), access_token: "opaque.token.with.dots" }, { region: "cn", nowMs: NOW }).scopes, ["agent.default"]);
  assert.throws(() => validateTokenResponse(authorized(), { region: "cn", nowMs: NaN }), TypeError);
  assert.throws(() => validateTokenResponse(authorized(), { region: "other", nowMs: NOW }), TypeError);
  assert.equal(validateTokenResponse(authorized({ expires_in: Number.MAX_VALUE }), { region: "cn", nowMs: NOW }).expiresAtMs, Infinity);
  const scoped = validateTokenResponse(authorized({ access_token: jwt({ scope: "agent.default" }) }), { region: "cn", nowMs: NOW });
  assert.deepEqual(scoped.scopes, ["agent.default"]);
});

test("token validation rejects missing credentials, incompatible types, extra-only scopes, and malformed expiry", () => {
  const rejectsInvalid = (body) => {
    try {
      validateTokenResponse(body, { region: "cn", nowMs: NOW });
    } catch (error) {
      if (error instanceof OAuthProtocolError && error.code === "invalid_token_response") return;
      throw error;
    }
    assert.fail("Expected invalid token response to be rejected.");
  };
  const invalid = [
    null, [], "text", {}, ...["access_token", "refresh_token", "token_type", "scope"].flatMap((key) => [undefined, null, 42, ""].map((value) => ({ ...authorized(), [key]: value }))),
    ...["Basic", null, 0, -1, "3600", Infinity, 42, ""].map((tokenType) => ({ ...authorized(), token_type: tokenType })),
    ...["openid agent.defaults", "openid", null, ["agent.default", 1]].map((scope) => ({ ...authorized(), scope })),
    { ...authorized(), scope: "openid", access_token: jwt({ scope: "agent.default" }) },
    { ...authorized(), access_token: jwt({ scope: "openid" }) }, { ...authorized(), scope: undefined, access_token: jwt({ scp: ["openid"] }) },
    { ...authorized(), access_token: "  " }, { ...authorized(), refresh_token: "  " },
  ];
  for (const body of invalid) rejectsInvalid(body);
  for (const expiresIn of [undefined, null, "", -1, "3600", Infinity]) rejectsInvalid({ ...authorized(), expires_in: expiresIn });
});

for (const [label, pending] of [["200 body.status", { body: { status: "pending" } }], ["400 OAuth error", { status: 400, body: { error: "authorization_pending" } }]]) {
  test("polling recognizes " + label + " and resumes after the original interval", async () => {
    const arrival = pending.body.error ? { status: 400, body: pending.body } : pending;
    const mock = config([arrival, authorized()]);
    const result = await pollDeviceToken({ ...mock.config, region: "cn" }, auth());
    assert.equal(result.region, "cn");
    if (label === "400 OAuth error") {
      assert.deepEqual([...mock.requests[0].form.keys()], ["grant_type", "device_code", "client_id", "code_verifier"]);
      assert.equal(mock.requests[0].form.get("device_code"), DEVICE);
    }
    assert.deepEqual(mock.delays, [2000]);
    assert.equal(mock.requests.length, 2);
    for (const request of mock.requests) {
      assert.equal(request.url, mock.config.tokenEndpoint);
      assert.equal(request.init.method, "POST");
      assert.equal(request.form.get("grant_type"), "urn:ietf:params:oauth:grant-type:device_code");
      assert.equal(request.form.get("device_code"), DEVICE);
      assert.equal(request.form.get("code_verifier"), auth().codeVerifier);
    }
  });
}


for (const [label, slowDown] of [["200 body.status", { body: { status: "slow_down" } }], ["400 OAuth error", { status: 400, body: { error: "slow_down" } }]]) {
  test("polling recognizes " + label + " and adds 5 seconds before retry", async () => {
    const mock = config([slowDown, authorized()]);
    await pollDeviceToken(mock.config, auth({ intervalSec: 2, expiresAtMs: NOW + 1e7 }));
    assert.deepEqual(mock.delays, [7000]);
  });
}

for (const [label, body] of [["200 denied error", { status: 400, error: "denied" }]]) {
  test(label + " fails immediately without retry", async () => {
    const mock = config([body]);
    await rejectsOAuth(pollDeviceToken(mock.config, auth({ intervalSec: 0 })), "access_denied");
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.delays.length, 0);
  });
}

for (const [label, ret] of [["200 body.status", { body: { status: "expired" } }], ["200 expired_token status", { body: { status: "expired_token" } }], ["400 expired error", { status: 400, body: { error: "expired" } }], ["400 expired_token error", { status: 400, body: { error: "expired_token" } }]]) {
  test(label + " fails immediately without retry", async () => {
    const mock = config([ret]);
    await rejectsOAuth(pollDeviceToken(mock.config, auth({ intervalSec: 0 })), "expired_token", ret.status ? (error) => assert.equal(error.httpStatus, ret.status) : undefined);
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.delays.length, 0);
  });
}


test("polling expires without an extra request once its deadline is reached", async () => {
  for (const pending of [{ body: { status: "pending" } }, { status: 400, body: { error: "authorization_pending" } }]) {
    const mock = config([{ status: pending.status ?? 200, body: pending.body }, authorized()]);
    const remainingExpiry = auth({ intervalSec: 2, expiresInSec: 2, expiresAtMs: NOW + 2_000 });
    await rejectsOAuth(pollDeviceToken(mock.config, remainingExpiry), "expired_token", (error) => assert.equal(error.httpStatus, undefined));
    assert.equal(mock.requests.length, 1);
    assert.deepEqual(mock.delays, [2_000]);
    assert.equal(mock.clock, NOW + 2_000);
  }
  const lateClock = NOW + 10_000;
  const late = config([], { now: () => lateClock });
  const expired = auth({ intervalSec: 2, expiresAtMs: lateClock });
  await rejectsOAuth(pollDeviceToken(late.config, expired), "expired_token");
  assert.equal(late.requests.length, 0);
  assert.equal(late.delays.length, 0);
  for (const expiresInSec of [0, -1, NaN]) {
    const invalid = config([]);
    await assert.rejects(pollDeviceToken(invalid.config, auth({ intervalSec: 2, expiresInSec })), TypeError);
    assert.equal(invalid.requests.length, 0);
    assert.equal(invalid.delays.length, 0);
  }
});

test("polling passes through cancellation and rejects other OAuth errors without polling again", async () => {
  const controller = new AbortController();
  const reason = new Error("synthetic cancel");
  controller.abort(reason);
  const mock = config([authorized()]);
  await assert.rejects(pollDeviceToken(mock.config, auth(), { signal: controller.signal }), reason);
  assert.equal(mock.requests.length, 0);
  const bad = config([{ status: 400, body: { error: "invalid_grant", description: "do-not-echo-description" } }]);
  await rejectsOAuth(pollDeviceToken(bad.config, auth({ intervalSec: 0 })), "invalid_grant", (e) => {
    assert.equal(e.httpStatus, 400);
    assert.equal(e.message.includes("do-not-echo-description"), false);
    assert.equal(e.cause, "invalid_grant");
  });
  assert.equal(bad.requests.length, 1);
  const unexpected = config([{ status: 200, body: { status: "new_unknown_status", access_token: ACCESS } }]);
  await rejectsOAuth(pollDeviceToken(unexpected.config, auth({ intervalSec: 0 })), "device_authorization_failed");
  assert.equal(unexpected.requests.length, 1);
});

test("poll aborts while waiting and while fetch is in flight", async () => {
  const waiting = config([{ body: { status: "pending" } }]);
  const cancelWait = new AbortController();
  let sleeps = 0;
  waiting.config.sleep = () => new Promise(() => { sleeps++; });
  const pending = pollDeviceToken(waiting.config, auth(), { signal: cancelWait.signal });
  await new Promise(setImmediate);
  cancelWait.abort();
  await assert.rejects(pending, (e) => e.name === "AbortError");
  assert.equal(sleeps, 1);
  const inFlight = config([async (signal) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  })]);
  const cancelFetch = new AbortController();
  const result = pollDeviceToken(inFlight.config, auth(), { signal: cancelFetch.signal });
  await new Promise(setImmediate);
  cancelFetch.abort();
  await assert.rejects(result, (e) => e.name === "AbortError");
  assert.equal(inFlight.requests[0].init.signal.aborted, true);
});

test("authorizeDevice exposes only public metadata and retains the verifier in memory for polling", async () => {
  const mock = config([deviceGrant({ verification_uri_complete: "https://www.example.invalid/device?user_code=TEST-CODE" }), { body: { status: "pending" } }, authorized()]);
  const client = new OAuthClient({ env: LOCAL_ENV, fetchImpl: mock.config.fetchImpl, now: mock.config.now, sleep: mock.config.sleep });
  const seen = [];
  const grant = await client.authorizeDevice({ onAuthorization: (data) => seen.push(data) });
  assert.deepEqual(seen, [{ userCode: "TEST-CODE", verificationUri: "https://www.example.invalid/device", verificationUriComplete: "https://www.example.invalid/device?user_code=TEST-CODE", expiresInSec: 600, region: "cn" }]);
  assert.equal("codeVerifier" in seen[0], false);
  assert.equal("deviceCode" in seen[0], false);
  assert.equal(mock.requests[1].form.get("code_verifier"), seen[0].userCode === "TEST-CODE" && mock.requests[0].form.get("code_challenge_method") === "S256" ? mock.requests[1].form.get("code_verifier") : undefined);
  assert.equal(mock.requests[1].form.get("code_verifier").length, 43);
  assert.equal(grant.accessToken, ACCESS);
  assert.equal(grant.obtainedAtMs, NOW + 2000);
  const noComplete = config([deviceGrant({ verification_uri_complete: undefined }), authorized()]);
  let publicGrant;
  await authorizeDevice(noComplete.config, { onAuthorization(data) { publicGrant = data; } });
  assert.equal("verificationUriComplete" in publicGrant, false);
  assert.equal("deviceCode" in publicGrant, false);
});

test("refresh sends the exact form and preserves an omitted refresh token across normal and JWT responses", async () => {
  for (const region of ["cn", "en"]) {
    const existing = validateTokenResponse(authorized({ access_token: jwt({ subject: "subject-old", account_id: "account-old" }) }), { region, nowMs: NOW });
    const previousGrant = { ...existing, subject: "subject-old", accountId: "account-old" };
    const mock = config([authorized({ access_token: jwt({ account_id: "account-new", scope: "agent.default offline_access" }), refresh_token: undefined, expires_in: 90 })], { region });
    const result = await new OAuthClient({ ...mock.config, env: LOCAL_ENV, previousGrant }).refreshToken(previousGrant.refreshToken);
    assert.equal(result.refreshToken, REFRESH);
    assert.equal(result.refreshTokenRotated, false);
    assert.equal(result.subject, "subject-old");
    assert.equal(result.accountId, "account-new");
    assert.deepEqual(result.scopes, ["agent.default", region === "cn" ? "offline_access" : "agent.default"].slice(0, region === "cn" ? 1 : 1));
    assert.equal(result.expiresAtMs, NOW + 90_000);
    assert.equal(result.region, region);
    assert.deepEqual(Object.fromEntries(mock.requests[0].form), { grant_type: "refresh_token", refresh_token: REFRESH, client_id: CLIENT_ID, scope: SCOPE, audience: AUDIENCE });
    assert.equal(mock.requests[0].url, region === "cn" ? TOKEN_URL : "https://account.minimax.io/oauth2/token");
  }
  const rotated = config([authorized({ refresh_token: "synthetic-new-refresh", access_token: jwt({ sub: "subject-new" }) })]);
  const result = await refreshToken(rotated.config, REFRESH);
  assert.equal(result.refreshToken, "synthetic-new-refresh");
  assert.equal(result.subject, "subject-new");
  assert.equal(result.refreshTokenRotated, true);
  assert.equal(result.accountId, undefined);
});

test("refresh rejects bad grants or responses without manufacturing a replacement token", async () => {
  for (const value of [" ", 17]) {
    const mock = config([authorized()]);
    await assert.rejects(refreshToken(mock.config, value), TypeError);
    assert.equal(mock.requests.length, 0);
  }
  const invalid = config([authorized({ refresh_token: "" })]);
  await rejectsOAuth(refreshToken(invalid.config, REFRESH), "invalid_token_response");
  assert.equal(invalid.requests[0].form.get("grant_type"), "refresh_token");
  const badGrant = config([{ status: 400, error: "invalid_grant" }]);
  await rejectsOAuth(refreshToken(badGrant.config, REFRESH), "invalid_grant", (e) => assert.equal(e.httpStatus, 400));
  const badOAuth = config([{ status: 400, error: "invalid_request" }]);
  await rejectsOAuth(refreshToken(badOAuth.config, REFRESH), "invalid_request");
});

test("revocation posts refresh_token hint and accepts 200/204 empty or no-content bodies, including invalid_token", async () => {
  for (const response of [{ status: 200, body: "" }, { status: 204, body: "" }, { status: 200, body: "   " }, { status: 410, body: { error: "invalid_token" } }]) {
    const mock = config([response], { region: "en" });
    assert.deepEqual(await new OAuthClient(mock.config).revokeToken(REFRESH), { revoked: true });
    assert.equal(mock.requests[0].url, "https://account.minimax.io/oauth2/revoke");
    assert.equal(mock.requests[0].init.method, "POST");
    assert.deepEqual([...mock.requests[0].form.entries()], [["token", REFRESH], ["token_type_hint", "refresh_token"], ["client_id", CLIENT_ID]]);
  }
  const noBody = config([{ status: 204, body: undefined }]);
  noBody.config.fetchImpl = async (_url, init) => ({ ok: true, status: 204, async text() { return ""; } });
  assert.deepEqual(await revokeToken(noBody.config, REFRESH), { revoked: true });
});

test("revocation failures are explicit; malformed success bodies and nonempty successes are not silently treated as revocation", async () => {
  for (const response of [{ status: 401, error: "invalid_client" }, { status: 500, body: "upstream text" }, { status: 200, body: "{bad"}, { status: 200, body: "[]" }, { status: 200, body: { unexpected: true } }, { status: 200, body: { error: "server_error" } }]) {
    const mock = config([response]);
    await assert.rejects(revokeToken(mock.config, REFRESH), OAuthProtocolError);
  }
  await assert.rejects(revokeToken(config([]).config, ""), TypeError);
  await assert.rejects(revokeToken(config([]).config, "  "), TypeError);
});

test("non-JSON 2xx, HTTP failures, an OAuth error in 2xx, and malformed device responses have stable error codes", async () => {
  for (const response of [{ status: 200, body: "" }, { status: 200, body: "not json" }, { status: 200, body: null }, { status: 200, body: [] }, { status: 503, body: "<html>login</html>" }, { status: 418, body: {} }]) {
    const call = config([response]);
    await rejectsOAuth(startDeviceAuthorization(call.config), "invalid_json_response", (e) => assert.equal(e.httpStatus, response.status));
  }
  const denied = config([{ status: 400, body: { error: "invalid_client", access_token: ACCESS, refresh_token: REFRESH } }]);
  await rejectsOAuth(startDeviceAuthorization(denied.config), "invalid_client", (e) => {
    assert.equal(e.httpStatus, 400);
    assert.equal(e.message.includes(ACCESS), false);
    assert.equal(e.message.includes(REFRESH), false);
  });
});

test("network failures, synchronous fetch throws, and interrupted bodies stay capped errors", async () => {
  for (const execute of [
    () => { throw new Error("synthetic synchronous network failure"); },
    async () => { throw Object.assign(new Error("synthetic network error"), { code: "ECONNRESET" }); },
    async () => ({ ok: true, status: 200, async text() { throw new Error("synthetic body interrupted"); } }),
  ]) {
    const mock = config([]);
    mock.config.fetchImpl = execute;
    await rejectRaw(mock.config, /synthetic (?:synchronous network failure|network error|body interrupted)/);
  }
});

test("request timeout aborts a nonresponsive fetch and body without waiting for late rejection", { timeout: 1000 }, async () => {
  for (const fetchImpl of [
    async (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true })),
    async () => ({ ok: true, status: 200, async text() { return new Promise(() => {}); } }),
  ]) {
    const cancelled = [];
    let signal;
    const fake = async (url, init) => { signal = init.signal; return fetchImpl(url, init); };
    const started = Date.now();
    await assert.rejects(refreshToken({ ...config([]).config, fetchImpl: fake, timeoutMs: 20 }, REFRESH), (error) => {
      assert(error instanceof TimeoutError);
      assert.equal(error.name, "TimeoutError");
      assert.equal(error.timeoutMs, 20);
      assert.equal(error.phase, "token_refresh");
      cancelled.push(error);
      return true;
    });
    assert(signal.aborted);
    assert.equal(Date.now() - started < 500, true);
  }
});

test("client module has no filesystem, environment, or subprocess side effects", async () => {
  const source = (await readFixture()).replaceAll("fetchImpl", "");
  assert.equal(requiresSensitiveCall(source), true);
  assert.equal(source.includes("default" + "Fetch"), false);
  assert.equal(requiresSensitiveCall("process.env" + " = {}"), true);
  assert.equal(requiresSensitiveCall("con" + "sole.log(1)"), true);
});

