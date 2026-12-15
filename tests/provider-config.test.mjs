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

test('every MCode model declares adaptive reasoning levels without an off switch', () => {
  const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
  const effortBlock = /reasoningEfforts:\s*&mcode_reasoning_efforts\n((?:\s+\w+:\s*\w+\n)+)/.exec(patch);
  assert.ok(effortBlock, 'shared reasoningEfforts anchor exists');
  const pairs = [...effortBlock[1].matchAll(/(\w+):\s*(\w+)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(pairs, levels.map((level) => [level, level]));
  assert.match(patch, /compat:\s*&mcode_anthropic_compat\n\s+forceAdaptiveThinking:\s*true\n/);
  const blocks = [...patch.matchAll(/^\s+- id:\s*(MiniMax-M[^\s]+|DeepSeek-Flash)\n((?:\s+\S.*\n?)*?)(?=^\s+- id:|\s*$)/gm)];
  assert.equal(blocks.length, 4);
  for (const [, id, body] of blocks) {
    assert.match(body, /reasoningEfforts:\s*[&*]mcode_reasoning_efforts/, id + ' maps reasoningEfforts');
    assert.match(body, /compat:\s*[&*]mcode_anthropic_compat/, id + ' uses adaptive compat');
  }
  assert.equal(/reasoningEfforts:[^\n]*\boff\b/.test(patch), false, 'off must not be offered');
});
