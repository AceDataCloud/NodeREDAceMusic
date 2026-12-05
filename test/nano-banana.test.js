'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const id = 'nano-task-fixture';
const imageUrl = 'https://example.org/final.png';
const previewUrl = 'https://example.org/preview.png';
const nodes = ['account', 'generate', 'task'].map(role => require('../nano-banana/nodes/nano-banana-' + role));

function load() {
  return helper.load(nodes, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: 'acedatacloud-nano-banana-account' },
    { id: 'generate', type: 'acedatacloud-nano-banana-generate', z: 'tab', x: 100, y: 80, account: 'account', wires: [['result']] },
    { id: 'task', type: 'acedatacloud-nano-banana-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token: 'fixture-token' } });
}

async function observe(from, to, payload) {
  const received = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive({ topic: 'nano', payload });
  return (await received)[0];
}

test('all public models and editing aspect ratios are forwarded without defaults', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, task_id: id }));
  const models = ['nano-banana', 'nano-banana-2-lite', 'nano-banana-2', 'nano-banana-2.1', 'nano-banana-pro',
    'nano-banana:official', 'nano-banana-2-lite:official', 'nano-banana-2:official', 'nano-banana-pro:official'];
  const requests = models.map(model => ({ action: 'generate', model, prompt: 'A lantern', resolution: '1K' }));
  for (const aspectRatio of [undefined, 'auto', '16:9']) {
    requests.push({ action: 'edit', model: 'nano-banana-2.1', prompt: 'Add fog', image_urls: [imageUrl],
      ...(aspectRatio === undefined ? {} : { aspect_ratio: aspectRatio }) });
  }
  for (const request of requests) {
    const output = await observe('generate', 'result', request);
    assert.equal(output.payload, id);
  }
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]),
    requests.map(request => ['https://api.acedata.cloud/nano-banana/images', { ...request, async: true }]));
});

test('unfinished task records do not release previews or stale inner success', async t => {
  await load();
  const response = { success: true, task_id: id, data: [{ image_url: previewUrl }] };
  const replies = [
    { id, response },
    { id, status: 'processing', finished_at: null, response: { ...response, status: 'succeeded' } },
    { id, status: 'succeeded', finished_at: null, response },
    { id, finished_at: 10, response: { ...response, status: 'processing' } },
    { id, status: 'processing', response: { success: false, error: { code: 'pending' } } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (let index = 0; index < 5; index++) {
    const output = await observe('task', 'pending', id);
    assert.deepEqual(output.payload, { id, state: 'pending', result: null });
  }
  assert.equal(fetch.mock.callCount(), 5);
});

test('failed tasks and completed tasks without a successful image reach Catch', async t => {
  await load();
  const replies = [
    { id, status: 'failed', finished_at: 10, response: { status: 'succeeded', success: true, task_id: id, data: [{ image_url: previewUrl }] } },
    { id, finished_at: 10, response: { success: false, task_id: id } },
    { id, finished_at: 10, response: { success: true, task_id: id, data: [{ success: false, image_url: previewUrl }] } },
    { id, finished_at: 10, response: { success: true, task_id: id, data: [] } }
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (const expected of [/task failed/, /task failed/, /no usable HTTPS image/, /no usable HTTPS image/]) {
    const output = await observe('task', 'errors', id);
    assert.match(output.error.message, expected);
  }
});

test('completed tasks keep valid images but omit failed or unfinished items', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id, finished_at: 10, trace_id: 'trace-a', response: { success: true, task_id: id, trace_id: 'trace-a', data: [
      { image_url: imageUrl, prompt: 'A lantern' },
      { success: false, image_url: previewUrl },
      { error: { code: 'image_failed' }, image_url: previewUrl },
      { status: 'processing', image_url: previewUrl },
      { state: 'failed', image_url: previewUrl }
    ] }
  }));
  const output = await observe('task', 'result', id);
  assert.deepEqual(output.payload, { id, state: 'succeeded', result: { data: [{ image_url: imageUrl, prompt: 'A lantern' }] } });
  assert.equal(output.topic, 'nano');
});

test('task lookup rejects mismatched task and trace identities', async t => {
  await load();
  const replies = [
    { id: 'other', finished_at: 10 },
    { id, finished_at: 10, response: { task_id: 'other' } },
    { id, finished_at: 10, trace_id: 'trace-a', response: { task_id: id, trace_id: 'trace-b' } }
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (const expected of [/task ID/, /task ID/, /trace ID/]) {
    const output = await observe('task', 'errors', id);
    assert.match(output.error.message, expected);
  }
});

test('an explicit outer success can complete without a finished_at field', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id, status: 'succeeded', response: { data: [{ image_url: imageUrl }] } }));
  const output = await observe('task', 'result', id);
  assert.equal(output.payload.result.data[0].image_url, imageUrl);
});
