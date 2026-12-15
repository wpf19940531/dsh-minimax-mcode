import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const patch = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');

test('MCode provider baseURL composes with pi-ai without duplicating /v1', () => {
  const baseURL = /^\s+baseURL:\s*(\S+)\s*$/m.exec(patch)?.[1];
  assert.equal(typeof baseURL, 'string');
  assert.match(patch, /^\s+api:\s*anthropic-messages\s*$/m);
  const endpoint = new URL(baseURL.replace(/\/+$/, '') + '/v1/messages?beta=true');
  assert.equal(endpoint.origin, 'https://agent.minimax.cn');
  assert.equal(endpoint.pathname, '/mavis/api/v1/llm/v1/messages');
  assert.equal(endpoint.search, '?beta=true');
  assert.equal(baseURL.endsWith('/v1'), false, 'pi-ai appends /v1 itself');
});

test('MCode provider lists all four expected model IDs', () => {
  const ids = [...patch.matchAll(/^\s+- id:\s*(MiniMax-M[^\s]+|DeepSeek-Flash)\s*$/gm)].map((m) => m[1]);
  assert.deepEqual(ids, ['MiniMax-M4', 'DeepSeek-Flash', 'MiniMax-M3', 'MiniMax-M3.1-Flash']);
});
