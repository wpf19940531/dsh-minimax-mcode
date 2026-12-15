/**
 * MiniMax MCode for DeepSeek Harness.
 *
 * Host entry: registers the OAuth/quota runtime, its same-origin HTTP route,
 * and the synchronous pi-ai request-headers contributor. The model route is
 * declared in cordis.patch.yml; tokens live only in the credentials service
 * and in this process's memory.
 */
import { createRuntime, PROVIDER_ID, sanitizeGrant } from './lib/runtime.mjs';

const ROUTE_PREFIX = '/plugins/minimax-mcode';
const MAX_BODY_BYTES = 4096;

const isLoopbackHostname = (hostname) => {
  if (typeof hostname !== 'string') return false;
  const name = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return name === 'localhost' || name === '127.0.0.1' || name === '::1' || /^127\.\d+\.\d+\.\d+$/.test(name);
};

function isLoopbackHost(host) {
  if (typeof host !== 'string') return false;
  const value = host.trim();
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end < 0) return false;
    return isLoopbackHostname(value.slice(1, end));
  }
  return isLoopbackHostname(value.split(':')[0]);
}

function isAllowedOrigin(origin, host) {
  if (origin === undefined || origin === '') return true;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;
  try {
    const parsed = new URL(origin);
    if (!isLoopbackHostname(parsed.hostname)) return false;
    // A browser on the same loopback host:port sends that authority as Host.
    // Reject a different loopback port to avoid cross-app requests.
    return parsed.host.toLowerCase() === host.trim().toLowerCase();
  } catch { return false; }
}

function sendJson(res, status, body, extraHeaders) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  if (extraHeaders) for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) { const error = new Error('BODY_TOO_LARGE'); error.code = 'BODY_TOO_LARGE'; throw error; }
    chunks.push(chunk);
  }
  if (length === 0) return {};
  let parsed;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const error = new Error('INVALID_JSON'); error.code = 'INVALID_JSON'; throw error; }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const error = new Error('INVALID_JSON'); error.code = 'INVALID_JSON'; throw error;
  }
  return parsed;
}

/** Validate the plugin config. This release is CN-only; secrets are never config. */
export function normalizeConfig(input) {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new TypeError('minimax-mcode: config must be an object.');
  if (input.region !== undefined && input.region !== 'cn') {
    throw new TypeError('minimax-mcode: this release supports the China region (cn) only. Its MCode OAuth and model endpoints are configured together in the bundle.');
  }
  return {};
}

/**
 * Build the request handler. Exported for tests without needing a live host.
 * @param {{getRuntime: () => any, getStatus?: () => any}} deps
 */
export function createRouteHandler(deps) {
  return async function handler(req, res) {
    try {
      const host = req.headers?.host;
      if (!isLoopbackHost(host)) {
        sendJson(res, 403, { ok: false, error: { code: 'FORBIDDEN_HOST' } });
        return;
      }
      if (!isAllowedOrigin(req.headers?.origin, host)) {
        sendJson(res, 403, { ok: false, error: { code: 'FORBIDDEN_ORIGIN' } });
        return;
      }
      const method = String(req.method ?? 'GET').toUpperCase();
      let pathname;
      try { pathname = new URL(req.url ?? '/', 'http://localhost').pathname; }
      catch { pathname = ''; }
      if (pathname !== ROUTE_PREFIX && !pathname.startsWith(ROUTE_PREFIX + '/')) {
        sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND' } });
        return;
      }
      const action = pathname.slice(ROUTE_PREFIX.length);
      const isGet = method === 'GET';
      const readOnly = ['/status'];
      const mutations = ['/login', '/login/cancel', '/logout', '/refresh'];
      if (isGet) {
        if (action !== '/status') {
          sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET, POST' });
          return;
        }
      } else if (method === 'POST') {
        if (!mutations.includes(action)) {
          sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET, POST' });
          return;
        }
        // Only same-origin JSON no-cors-less state changes are accepted. The
        // content-type guard also forces a browser preflight for cross-origin fetches.
        if (typeof req.headers?.['content-type'] !== 'string' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'])) {
          sendJson(res, 415, { ok: false, error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
          return;
        }
        try { await readJsonBody(req); }
        catch (error) {
          sendJson(res, error.code === 'BODY_TOO_LARGE' ? 413 : 400, { ok: false, error: { code: error.code } });
          return;
        }
      } else {
        sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }, { allow: 'GET, POST' });
        return;
      }

      const runtime = deps.getRuntime();
      if (!runtime) {
        sendJson(res, 503, { ok: false, error: { code: 'RUNTIME_UNAVAILABLE' } });
        return;
      }
      if (isGet) {
        // A fresh read is useful on focus/visibility refresh, even where no
        // events are wired. It never starts network I/O just for a status read.
        sendJson(res, 200, runtime.getStatus());
        return;
      }
      let result;
      if (action === '/login') result = await runtime.login();
      else if (action === '/login/cancel') result = await runtime.cancelLogin();
      else if (action === '/logout') result = await runtime.logout();
      else result = await runtime.refresh();
      const status = typeof result?.status === 'object' ? result.status : runtime.getStatus();
      if (result?.ok === false) {
        sendJson(res, 200, { ok: false, error: result.error, status });
      } else {
        sendJson(res, 200, { ok: true, status });
      }
    } catch (error) {
      // Never log a request body, OAuth response, or header. Keep diagnostics
      // to the error's name/code only.
      try { deps.logger?.warn?.('[minimax-mcode] route request failed (' + (error?.code ? String(error.code).slice(0, 60) : error?.name || 'Error') + ')'); } catch { /* ignore */ }
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: { code: 'INTERNAL_ERROR' } });
      else { try { res.end(); } catch { /* ignore */ } }
    }
  };
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const logger = ctx.logger ?? console;
  const runtime = createRuntime({ config: { region: 'cn' }, logger });

  // Credentials can be mounted after this plugin. Resolve lazily and also
  // follow its arrival with inject, without making that a hard dependency.
  const readCredentials = () => {
    try { return typeof ctx.get === 'function' ? ctx.get('credentials') : ctx.credentials; }
    catch { return undefined; }
  };
  const initialCredentials = readCredentials();
  if (initialCredentials) runtime.attachCredentials(initialCredentials);

  ctx.effect?.(() => {
    runtime.start();
    return () => runtime.dispose();
  });

  ctx.on?.('llm-pi-ai/request-headers', (request, headers, next) => {
    runtime.authorizeHeaders(request, headers);
    return next();
  });

  try {
    ctx.inject?.(['credentials'], (credentialCtx) => {
      const service = credentialCtx.credentials ?? credentialCtx.get?.('credentials') ?? readCredentials();
      if (service) runtime.attachCredentials(service);
    });
  } catch (error) {
    logger.warn?.('[minimax-mcode] credentials service is unavailable: ' + (error?.message ?? error));
  }

  const handler = createRouteHandler({ getRuntime: () => runtime, logger });
  try {
    ctx.inject?.(['webServer'], (webCtx) => {
      try {
        const disposers = [];
        try {
          for (const action of ['/status', '/login', '/login/cancel', '/logout', '/refresh']) {
            const dispose = webCtx.webServer.register({ kind: 'exact', path: ROUTE_PREFIX + action, handler });
            if (typeof dispose === 'function') disposers.push(dispose);
          }
        } catch (error) {
          for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } }
          throw error;
        }
        webCtx.effect?.(() => () => { for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } } });
        logger.info?.('[minimax-mcode] routes registered');
      } catch (error) {
        logger.warn?.('[minimax-mcode] could not register routes: ' + (error?.message ?? error));
      }
    });
  } catch (error) {
    logger.warn?.('[minimax-mcode] webServer is unavailable: ' + (error?.message ?? error));
  }
}

// Re-exported only for host-side consumers/tests; never exposed over HTTP.
export { PROVIDER_ID, sanitizeGrant };
