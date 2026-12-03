import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createMotionMcp } from '../src/motion-mcp.mjs';
import { Router, systemPrompt } from '../src/router.mjs';

test('motion tools use MCP and preserve the system prompt and final reply format', async () => {
  const played = [];
  const motionMcp = await createMotionMcp(motion => played.push(motion));
  const requests = [];
  const router = new Router({
    motionMcp,
    supervisor: new EventEmitter(),
    state: { list: () => [], put() {}, event() {} },
    config: { key: 'test', url: 'https://example.invalid/responses', model: 'test' },
    async fetchImpl(_, { body }) {
      const request = JSON.parse(body);
      requests.push(request);
      assert.deepEqual(request.input.filter(item => item.role === 'system'), [
        { role: 'system', content: systemPrompt() },
      ]);
      assert.equal(request.instructions, undefined);
      assert.equal(request.tools.length, 22);
      assert.equal(request.tools.find(tool => tool.name === 'motion_scold').description, '叉腰碎碎念');
      if (requests.length === 1) {
        return Response.json({ output: [
          { type: 'message', content: [{ type: 'output_text', text: '叉腰了。' }] },
          { type: 'function_call', call_id: 'move', name: 'motion_scold', arguments: '{}' },
        ] });
      }
      assert.equal(request.input.some(item => item.role === 'assistant'), false);
      assert.deepEqual(request.input.at(-1), {
        type: 'function_call_output', call_id: 'move', output: '{"motion":"scold"}',
      });
      return Response.json({ output: [{ type: 'message', content: [
        { type: 'output_text', text: '{"text":"行了！","tone":"带火气的说"}' },
      ] }] });
    },
  });
  try {
    assert.deepEqual(await router.run('叉腰'), { text: '行了！', tone: '带火气的说' });
    assert.deepEqual(played, ['scold']);
    assert.equal(requests.length, 2);
  } finally {
    router.close();
    await motionMcp.close();
  }
});

test('a completed motion still succeeds when the model never returns a valid spoken reply', async () => {
  const played = [];
  const motionMcp = await createMotionMcp(motion => played.push(motion));
  let requests = 0;
  const router = new Router({
    motionMcp,
    supervisor: new EventEmitter(),
    state: { list: () => [], put() {}, event() {} },
    config: { key: 'test', url: 'https://example.invalid/responses', model: 'test' },
    async fetchImpl() {
      requests++;
      return Response.json({ output: requests === 1
        ? [{ type: 'function_call', call_id: 'move', name: 'motion_wave', arguments: '{}' }]
        : [{ type: 'message', content: [{ type: 'output_text', text: '（挥挥手）' }] }]
      });
    },
  });
  try {
    router.on('reply', () => assert.fail('unexpected spoken reply'));
    assert.deepEqual(await router.run('挥手'), { motion: 'wave' });
    assert.deepEqual(played, ['wave']);
    assert.equal(requests, 3);
  } finally {
    router.close();
    await motionMcp.close();
  }
});
