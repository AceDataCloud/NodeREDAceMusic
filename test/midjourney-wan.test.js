'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const helper = require('node-red-node-test-helper');
const packageDirectory = process.env.NODE_RED_MIDJOURNEY_TEST_PACKAGE;

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const imageUrl = 'https://example.org/lantern.png';
const videoUrl = 'https://example.org/lantern.mp4';
const services = [
  {
    name: 'midjourney', label: 'Midjourney', path: 'imagine',
    payload: { prompt: 'A lantern floating on a lake', split_images: false },
    result: { raw_image_url: imageUrl, image_id: 'grid-1', actions: ['upscale1'] },
    finished: { finished_at: 1700000000, type: 'imagine' },
    preview: { progress: 90, raw_image_url: imageUrl }
  },
  {
    name: 'wan', label: 'Wan', path: 'videos',
    payload: { action: 'text2video', model: 'wan2.6-t2v', prompt: 'A lantern floating on a lake', audio: false },
    result: { video_url: videoUrl, video_id: 'clip-1', video_width: 1280, video_height: 720 },
    finished: { finished_at: 1700000000, type: 'videos' },
    preview: { state: 'processing', video_url: videoUrl }
  }
];

function load(service, { token = 'fixture-token', operation } = {}) {
  const prefix = 'acedatacloud-' + service;
  const roles = ['account', 'generate', 'task', ...(service === 'midjourney' ? ['describe', 'seed'] : [])];
  const modules = roles.map(role => require(service === 'midjourney' && packageDirectory
    ? require.resolve('@acedatacloud/node-red-midjourney/nodes/midjourney-' + role, { paths: [path.resolve(packageDirectory)] })
    : `../${service}/nodes/${service}-${role}`));
  const flow = [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account', name: service },
    { id: 'generate', type: prefix + '-generate', z: 'tab', x: 100, y: 80, account: 'account', operation, wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'task', type: prefix + '-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task', 'describe', 'seed'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ];
  if (service === 'midjourney') flow.push(
    { id: 'describe', type: prefix + '-describe', z: 'tab', x: 100, y: 170, account: 'account', wires: [['description-result']] },
    { id: 'description-result', type: 'helper', z: 'tab' },
    { id: 'seed', type: prefix + '-seed', z: 'tab', x: 100, y: 190, account: 'account', wires: [['seed-result']] },
    { id: 'seed-result', type: 'helper', z: 'tab' }
  );
  return helper.load(modules, flow, { account: { token } });
}

async function observe(from, to, msg) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await output)[0];
}

for (const service of services) {
  const id = service.name + '-fixture';
  test(`${service.label} submits once and returns the completed result for the original task ID`, async t => {
    await load(service.name);
    const responses = [
      { task_id: id },
      { id, response: { success: true, task_id: id, ...service.preview } },
      { id, ...service.finished, response: { success: true, task_id: id, ...service.result } }
    ];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
    const payload = { ...service.payload, async: false };
    const accepted = await observe('generate', 'accepted', { topic: 'creative work', payload });
    assert.equal(accepted.payload, id);
    assert.equal(accepted.aceService, service.name);
    assert.equal(payload.async, false);

    const waiting = await observe('task', 'pending', { ...accepted });
    assert.deepEqual(waiting.payload, { id, state: 'pending', result: null });
    const output = await observe('task', 'result', { ...waiting, payload: waiting.payload.id });
    assert.deepEqual(output.payload, { id, state: 'succeeded', result: service.result });
    assert.equal(output.topic, 'creative work');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));

    const root = 'https://api.acedata.cloud/' + service.name;
    assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]), [
      [root + '/' + service.path, { ...service.payload, async: true }],
      [root + '/tasks', { action: 'retrieve', id }],
      [root + '/tasks', { action: 'retrieve', id }]
    ]);
    for (const { arguments: [, options] } of fetch.mock.calls) {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
    }
  });

  test(`${service.label} sends missing, mismatched and failed tasks to Catch`, async t => {
    await load(service.name);
    const responses = [
      {},
      { id, response: { task_id: 'unrelated-task' } },
      { id, finished_at: 1700000000, response: { success: false, error: 'private upstream task diagnostic' } },
      { id, finished_at: 1700000000, response: { success: true, video_url: 'https://a:b@example.org/video' } }
    ];
    t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
    for (const message of [/No matching/, /does not match/, /task failed/, /has no/]) {
      const output = await observe('task', 'errors', { payload: id });
      assert.match(output.error.message, message);
      assert.ok(!JSON.stringify(output).includes('private upstream task diagnostic'));
    }
  });

  test(`${service.label} needs a credential for generation and task lookup`, async t => {
    await load(service.name, { token: '' });
    const fetch = t.mock.method(globalThis, 'fetch');
    const generation = await observe('generate', 'errors', { payload: service.payload });
    const task = await observe('task', 'errors', { payload: id });
    assert.match(generation.error.message, /application token/);
    assert.match(task.error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });

  test(`${service.label} reports rate limits and mismatched services without repeating a request`, async t => {
    await load(service.name);
    const fetch = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ detail: 'private upstream diagnostics' }, { status: 429 })
    );
    const rejected = await observe('generate', 'errors', { payload: service.payload });
    assert.match(rejected.error.message, /HTTP 429/);
    assert.ok(!JSON.stringify(rejected).includes('private upstream'));
    const mismatched = await observe('task', 'errors', { payload: id, aceService: 'suno' });
    assert.match(mismatched.error.message, new RegExp(service.label));
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test('Midjourney uses the image ID for a follow-up action', async t => {
  await load('midjourney');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: 'upscale-fixture' }));
  const payload = { action: 'upscale1', image_id: 'grid-1' };
  const output = await observe('generate', 'accepted', { payload });
  assert.equal(output.payload, 'upscale-fixture');
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), { ...payload, async: true });
});

test('Midjourney sends access denials to Catch for both operations without retrying', async t => {
  await load('midjourney');
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ detail: 'restricted service diagnostics' }, { status: 403 })
  );
  const payload = { prompt: 'A lantern floating on a lake' };
  const rejectedGeneration = await observe('generate', 'errors', { payload });
  const rejectedLookup = await observe('task', 'errors', { payload: 'original-task' });
  for (const rejection of [rejectedGeneration, rejectedLookup]) {
    assert.match(rejection.error.message, /HTTP 403/);
    assert.ok(!JSON.stringify(rejection).includes('restricted service diagnostics'));
  }
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => url), [
    'https://api.acedata.cloud/midjourney/imagine',
    'https://api.acedata.cloud/midjourney/tasks'
  ]);
});

test('Midjourney supports edits and preserves split images', async t => {
  await load('midjourney', { operation: 'edits' });
  const taskId = 'edit-fixture';
  const replies = [
    { task_id: taskId },
    { id: taskId, type: 'edits', finished_at: 1700000000, response: { sub_image_urls: [imageUrl] } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  const payload = { prompt: 'Add a lantern', image_url: imageUrl, split_images: true };
  const accepted = await observe('generate', 'accepted', { payload });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.acedata.cloud/midjourney/edits');
  assert.deepEqual(JSON.parse(options.body), { ...payload, async: true });
  const output = await observe('task', 'result', accepted);
  assert.deepEqual(output.payload.result.sub_image_urls, [imageUrl]);
});

test('Midjourney extends and retrieves a video from the published video endpoint', async t => {
  await load('midjourney', { operation: 'videos' });
  const taskId = 'video-fixture';
  const replies = [
    { task_id: taskId },
    { id: taskId, type: 'videos', response: { progress: 90, image_url: imageUrl, video_urls: [videoUrl] } },
    { id: taskId, type: 'videos', finished_at: 1700000000, response: { image_url: imageUrl, video_urls: [] } },
    { id: taskId, type: 'videos', finished_at: 1700000000, response: { video_id: 'clip-2', video_urls: [videoUrl] } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  const request = { action: 'extend', video_id: 'clip-1', video_index: 0 };
  const accepted = await observe('generate', 'accepted', { payload: request });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.acedata.cloud/midjourney/videos');
  assert.deepEqual(JSON.parse(options.body), { ...request, async: true });

  const pending = await observe('task', 'pending', { ...accepted });
  assert.equal(pending.payload.result, null);
  const missingClip = await observe('task', 'errors', { ...accepted });
  assert.match(missingClip.error.message, /no usable result/);
  const completed = await observe('task', 'result', accepted);
  assert.deepEqual(completed.payload.result, { video_id: 'clip-2', video_urls: [videoUrl] });
});

test('Wan passes Wan 3 media inputs without inserting a legacy action', async t => {
  await load('wan');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: 'wan3-fixture' }));
  const payload = {
    model: 'wan3.0-video',
    media: [{ type: 'first_frame', url: imageUrl }],
    ratio: '16:9',
    duration: -1
  };
  const accepted = await observe('generate', 'accepted', { payload });
  assert.equal(accepted.payload, 'wan3-fixture');
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), { ...payload, async: true });
});

test('Midjourney can look up an existing Describe task', async t => {
  await load('midjourney');
  const id = 'describe-fixture';
  const descriptions = ['A lantern by the lake', 'A lantern in the fog'];
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id, type: 'describe', finished_at: 1700000000, response: { descriptions }
  }));
  const output = await observe('task', 'result', { payload: id });
  assert.deepEqual(output.payload, { id, state: 'succeeded', result: { descriptions } });
});

for (const payload of [imageUrl, { image_url: imageUrl }]) {
  test('Midjourney describes an image and preserves the direct response', async t => {
    await load('midjourney');
    const response = { descriptions: ['A lantern by the lake', 'A lantern in the fog'], trace_id: 'trace-describe' };
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
    const output = await observe('describe', 'description-result', { topic: 'creative work', payload });
    assert.equal(output.topic, 'creative work');
    assert.deepEqual(output.payload, response);
    assert.equal(output.aceService, 'midjourney');
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'https://api.acedata.cloud/midjourney/describe');
    assert.deepEqual(JSON.parse(options.body), { image_url: imageUrl });
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(options.redirect, 'error');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

for (const payload of ['', 'file:///private/image.png', 'https://user:pass@example.org/image.png', {}]) {
  test('Midjourney rejects an invalid Describe input before sending: ' + JSON.stringify(payload), async t => {
    await load('midjourney');
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('describe', 'errors', { payload });
    assert.match(output.error.message, /image URL/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const [payload, value] of [['image-1', '123456'], [{ image_id: ' image-1 ' }, 0]]) {
  test('Midjourney retrieves the seed of an existing image', async t => {
    await load('midjourney');
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ seed: value }));
    const output = await observe('seed', 'seed-result', { topic: 'creative work', payload });
    assert.deepEqual(output.payload, { seed: value });
    assert.equal(output.topic, 'creative work');
    assert.equal(output.aceService, 'midjourney');
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'https://api.acedata.cloud/midjourney/seed');
    assert.deepEqual(JSON.parse(options.body), { image_id: 'image-1' });
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
  });
}

for (const node of ['describe', 'seed']) {
  test('Midjourney does not retry or expose response content when ' + node + ' is rate limited', async t => {
    await load('midjourney');
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private diagnostic', { status: 429 }));
    const output = await observe(node, 'errors', { payload: node === 'describe' ? imageUrl : 'image-1' });
    assert.match(output.error.message, /HTTP 429/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.ok(!JSON.stringify(output).includes('private diagnostic'));
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });

  test('Midjourney rejects an incomplete ' + node + ' response without retrying', async t => {
    await load('midjourney');
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
    const output = await observe(node, 'errors', { payload: node === 'describe' ? imageUrl : 'image-1' });
    assert.match(output.error.message, /did not return/i);
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test('Midjourney rejects a missing image ID before requesting a seed', async t => {
  await load('midjourney');
  const fetch = t.mock.method(globalThis, 'fetch');
  const output = await observe('seed', 'errors', { payload: {} });
  assert.match(output.error.message, /image ID/i);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Midjourney can look up an existing Seed task, including seed zero', async t => {
  await load('midjourney');
  const taskId = 'seed-fixture';
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id: taskId, type: 'seed', finished_at: 1700000000, response: { seed: 0 }
  }));
  const output = await observe('task', 'result', { payload: taskId });
  assert.deepEqual(output.payload, { id: taskId, state: 'succeeded', result: { seed: 0 } });
});
