'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const token = 'fixture-node-red-token';
const taskId = 'original-ace-task-id';
const image = 'https://media.example.test/photograph.png';
const audio = 'https://media.example.test/voice.wav';
const video = 'https://media.example.test/video.mp4';
const project = 'https://media.example.test/project.tar.gz';
const brief = 'Explain vector databases in 20 seconds.';

function load(product, credential = token) {
  const prefix = 'acedatacloud-' + product;
  const nodes = [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'generate', type: prefix + '-generate', z: 'tab', x: 100, y: 80, account: 'account', wires: [['result']] },
    { id: 'task', type: prefix + '-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ];
  const modules = ['account', 'generate', 'task'].map(role => require(`../${product}/nodes/${product}-${role}`));
  return helper.load(modules, nodes, { account: { token: credential } });
}

async function receive(from, to, payload, extra = {}) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive({ payload, topic: 'fixture-topic', ...extra });
  return (await output)[0];
}

function requests(mock) {
  return mock.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    return [url, JSON.parse(options.body)];
  });
}

function lookups(product, count) {
  return Array.from({ length: count }, () => [`https://api.acedata.cloud/${product}/tasks`, { action: 'retrieve', id: taskId }]);
}

test('Dreamina submits photo and audio asynchronously and returns the original Ace task ID', async t => {
  await load('dreamina');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: taskId }));
  const payload = { image_url: image, audio_url: audio, model: 'omnihuman-1.5', mask_url: [image], prompt: 'Speak calmly.' };
  const result = await receive('generate', 'result', { ...payload, async: false });
  assert.equal(result.payload, taskId);
  assert.equal(result.aceService, 'dreamina');
  assert.deepEqual(requests(fetch), [['https://api.acedata.cloud/dreamina/videos', { ...payload, async: true }]]);
});

test('Dreamina validates reference media before sending', async t => {
  await load('dreamina');
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.match((await receive('generate', 'errors', { image_url: image })).error.message, /image_url and audio_url/);
  assert.match((await receive('generate', 'errors', { image_url: image, audio_url: audio, mask_url: ['file:///tmp/image.png'] })).error.message, /mask_url/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Dreamina preserves the original ID through an empty result, progress, and the final nested video', async t => {
  await load('dreamina');
  const replies = [
    {},
    { id: taskId, response: { data: { status: 'processing', video_url: video } } },
    { id: taskId, response: { success: true, task_id: taskId, data: { task_id: 'different-provider-id', status: 'done', video_url: video } } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual((await receive('task', 'pending', taskId)).payload, { id: taskId, state: 'pending', result: null });
  }
  const complete = await receive('task', 'result', taskId);
  assert.deepEqual(complete.payload, { id: taskId, state: 'succeeded', result: { video_url: video } });
  assert.equal(complete.topic, 'fixture-topic');
  assert.deepEqual(requests(fetch), lookups('dreamina', 3));
});

test('Dreamina catches mismatches, failures, and completed tasks without a playable video', async t => {
  await load('dreamina');
  const replies = [
    { id: 'another-task' },
    { id: taskId, response: { success: false, error: 'fixture-diagnostic' } },
    { id: taskId, response: { success: true, data: { status: 'done', video_url: 'https://user:pass@media.example.test/video.mp4' } } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (const expected of [/does not match/, /task failed/, /no playable HTTPS video/]) {
    const result = await receive('task', 'errors', taskId);
    assert.match(result.error.message, expected);
    assert.doesNotMatch(result.error.message, /fixture-diagnostic/);
  }
  assert.deepEqual(requests(fetch), lookups('dreamina', 3));
});

test('Maestro passes the production brief or the original reference task and returns the new task ID', async t => {
  await load('maestro');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, task_id: taskId }, { status: 201 }));
  const initial = { prompt: brief, duration: 20, langs: ['en'], aspect: '16:9', file_urls: [image] };
  const edits = ['remix', 'edit', 'extend'].map(action => ({ prompt: 'Change the title', action, ref_task_id: 'original-project' }));
  for (const payload of [initial, ...edits]) {
    assert.equal((await receive('generate', 'result', payload)).payload, taskId);
  }
  assert.deepEqual(requests(fetch), [{ ...initial, action: 'generate' }, ...edits].map(payload => ['https://api.acedata.cloud/maestro/videos', payload]));
});

test('Maestro validates a reference task, supported action, and single output language before submitting', async t => {
  await load('maestro');
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const [payload, expected] of [
    [{ action: 'remix', prompt: brief }, /ref_task_id/],
    [{ action: 'archive', prompt: brief }, /Select Maestro/],
    [{ langs: ['en', 'fr'], prompt: brief }, /one output language/],
    [{ file_urls: ['data:image/png;base64,abc'], prompt: brief }, /file_urls/]
  ]) {
    assert.match((await receive('generate', 'errors', payload)).error.message, expected);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('Maestro exposes pipeline progress and emits videos only after top-level success', async t => {
  await load('maestro');
  const variant = { lang: 'en', aspect: '9:16', kind: 'video', title: 'Vector databases', output_url: video };
  const progress = { percent: 60, stage: 'producing', message: 'rendering scene 2' };
  const data = { variants: [variant], project: { tarball_url: project } };
  const replies = [{ id: taskId, status: 'planning' }, { id: taskId, status: 'producing', progress, response: { data } },
    { id: taskId, status: 'succeeded', response: { success: true, data } }];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  assert.equal((await receive('task', 'pending', taskId)).payload.state, 'planning');
  assert.deepEqual((await receive('task', 'pending', taskId)).payload, { id: taskId, state: 'producing', progress, result: null });
  const { kind, ...result } = variant;
  const complete = await receive('task', 'result', taskId);
  assert.equal(complete.aceService, 'maestro');
  assert.deepEqual(complete.payload, { id: taskId, state: 'succeeded', result: { variants: [result], project_url: project } });
  assert.deepEqual(requests(fetch), lookups('maestro', 3));
});

test('Maestro catches an unknown task, a terminal failure, and success without any video', async t => {
  await load('maestro');
  const replies = [Response.json({}, { status: 404 }), Response.json({ id: taskId, status: 'failed' }),
    Response.json({ id: taskId, status: 'succeeded', response: { data: { variants: [{ kind: 'image', output_url: image }] } } })];
  const fetch = t.mock.method(globalThis, 'fetch', async () => replies.shift());
  for (const expected of [/HTTP 404/, /task failed/, /no playable HTTPS video/]) {
    assert.match((await receive('task', 'errors', taskId)).error.message, expected);
  }
  assert.deepEqual(requests(fetch), lookups('maestro', 3));
});

for (const product of ['dreamina', 'maestro']) {
  test(`${product} requires its account before calling the API`, async t => {
    await load(product, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    assert.match((await receive('task', 'errors', taskId)).error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });

  test(`${product} refuses cross-product ID metadata and makes no automatic retry after a rejected request`, async t => {
    await load(product);
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'fixture-diagnostic' }, { status: 429 }));
    assert.match((await receive('task', 'errors', taskId, { aceService: 'other' })).error.message, /task created by/);
    assert.match((await receive('task', 'errors', taskId)).error.message, /HTTP 429/);
    assert.deepEqual(requests(fetch), lookups(product, 1));
  });
}
