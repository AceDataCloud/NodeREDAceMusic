'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const imageUrl = 'https://example.org/lantern.png';
const videoUrl = 'https://example.org/lantern.mp4';
const b64Json = 'aW1hZ2UtZml4dHVyZQ==';
const layers = [
  { image_url: imageUrl, z_index: 0 },
  { b64_json: b64Json, z_index: 1, bounding_box: { absolute: [1, 2, 10, 20] } },
  { error: { code: 'image_unavailable' } }
];
const services = [
  {
    package: 'gpt-image', api: 'openai', path: 'images/generations',
    request: { model: 'gpt-image-2', prompt: 'A lantern in the fog' },
    response: { data: [{ url: imageUrl }, { b64_json: b64Json }], created: 1700000000, usage: { output_tokens: 80 } },
    expected: { data: [{ url: imageUrl }, { b64_json: b64Json }], created: 1700000000, usage: { output_tokens: 80 } }
  },
  {
    package: 'nano-banana', api: 'nano-banana', path: 'images',
    request: { action: 'edit', model: 'nano-banana-2', prompt: 'Add fog', image_urls: [imageUrl] },
    response: { data: [{ image_url: imageUrl }] },
    expected: { data: [{ image_url: imageUrl }] }
  },
  {
    package: 'seedream', api: 'seedream', path: 'images',
    request: { model: 'doubao-seedream-5-0-pro-260628', image: imageUrl, layer_decomposition: true },
    response: { data: layers, usage: { generated_images: 2 }, tools: [], cost: 0.02 },
    expected: { data: layers, usage: { generated_images: 2 }, tools: [], cost: 0.02 }
  },
  {
    package: 'seedance', api: 'seedance', path: 'videos',
    request: {
      model: 'doubao-seedance-2-5-260628', omni_reference_task_type: 'extend', ratio: 'adaptive',
      content: [{ type: 'video_url', role: 'reference_video', video_url: { url: videoUrl } }]
    },
    response: { data: { status: 'succeeded', content: { video_url: videoUrl, last_frame_url: imageUrl } } },
    expected: { video_url: videoUrl, last_frame_url: imageUrl }
  }
];

function load(service, config = {}, token = 'fixture-token') {
  const prefix = 'acedatacloud-' + service;
  const modules = ['account', 'generate', 'task'].map(role => require(`../${service}/nodes/${service}-${role}`));
  return helper.load(modules, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'generate', type: prefix + '-generate', z: 'tab', x: 100, y: 80, account: 'account', ...config, wires: [['result']] },
    { id: 'task', type: prefix + '-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate','task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(from, to, msg) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await output)[0];
}

for (const service of services) {
  test(`${service.package} performs one async submission and retrieves the same task`, async t => {
    await load(service.package);
    const id = 'task-fixture';
    const replies = [
      { task_id: id },
      { id, status: 'pending', response: { task_id: id } },
      { id, finished_at: 1700000000, response: { task_id: id, ...service.response } }
    ];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    const accepted = await observe('generate', 'result', { topic: 'media', payload: service.request });
    assert.equal(accepted.payload, id);
    assert.equal(accepted.aceService, service.api);
    const pending = await observe('task', 'pending', { ...accepted });
    assert.deepEqual(pending.payload, { id, state: 'pending', result: null });
    const output = await observe('task', 'result', { ...pending, payload: pending.payload.id });
    assert.deepEqual(output.payload, { id, state: 'succeeded', result: service.expected });
    assert.equal(output.topic, 'media');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));

    const root = 'https://api.acedata.cloud/' + service.api + '/';
    assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]), [
      [root + service.path, { ...service.request, async: true }],
      [root + 'tasks', { action: 'retrieve', id }],
      [root + 'tasks', { action: 'retrieve', id }]
    ]);
  });

  test(`${service.package} refuses generation without a stored credential`, async t => {
    await load(service.package, {}, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    const result = await observe('generate', 'errors', { payload: service.request });
    assert.match(result.error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('GPT Image sends JSON edits to the documented route and retains image references', async t => {
  await load('gpt-image', { operation: 'edit' });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: 'edit-fixture' }));
  const payload = { model: 'gpt-image-2', prompt: 'Add warm light', image: [imageUrl] };
  const output = await observe('generate', 'result', { payload });
  assert.equal(output.payload, 'edit-fixture');
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.acedata.cloud/openai/images/edits');
  assert.deepEqual(JSON.parse(options.body), { ...payload, async: true });
});

test('Seedream recognizes direct task results with matching IDs and rejects streaming', async t => {
  await load('seedream');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    task_id: 'direct-fixture', success: true, data: [{ image_url: imageUrl }],
  }));
  const success = await observe('task', 'result', { payload: 'direct-fixture' });
  assert.equal(success.payload.result.data[0].image_url, imageUrl);
  const mismatch = await observe('task', 'errors', { payload: 'wrong-fixture' });
  assert.match(mismatch.error.message, /does not match/);
  const stream = await observe('generate', 'errors', {
    payload: { model: 'doubao-seedream-5-0-lite-260128', prompt: 'A lantern', stream: true }
  });
  assert.match(stream.error.message, /streaming disabled/);
  assert.equal(fetch.mock.callCount(), 2);
});

test('Seedance retrieves direct video fields and routes a provider failure to Catch', async t => {
  await load('seedance');
  const id = 'seedance-direct-fixture';
  const responses = [
    { id, response: { data: { status: 'succeeded', video_url: videoUrl, model: 'seedance-fixture-model' } } },
    { id, response: { data: { status: 'failed' } } }
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  const success = await observe('task', 'result', { payload: id });
  assert.deepEqual(success.payload.result, { video_url: videoUrl, model: 'seedance-fixture-model' });
  const failed = await observe('task', 'errors', { payload: id });
  assert.match(failed.error.message, /task failed/);
});
