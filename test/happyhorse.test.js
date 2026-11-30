'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');
const account = require('../happyhorse/nodes/happyhorse-account');
const generate = require('../happyhorse/nodes/happyhorse-generate');
const task = require('../happyhorse/nodes/happyhorse-task');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const id = 'happyhorse-task-fixture';
const videoUrl = 'https://example.org/happyhorse.mp4';
const video = { id: 'clip-1', video_url: videoUrl, state: 'succeeded', duration: 5, resolution: '720P', ratio: '16:9' };
const completed = { id, response: { success: true, task_id: id, data: [video] } };

function load(token = 'fixture-token') {
  return helper.load([account, generate, task], [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: 'acedatacloud-happyhorse-account', name: 'HappyHorse' },
    { id: 'generate', type: 'acedatacloud-happyhorse-generate', z: 'tab', x: 100, y: 80, account: 'account', wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'task', type: 'acedatacloud-happyhorse-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['video'], ['pending']] },
    { id: 'video', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(from, to, msg) {
  const received = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await received)[0];
}

test('submits one generation request and returns a playable video for the same task', async t => {
  await load();
  const body = { prompt: 'A horse walks past a pine forest', duration: 5, resolution: '720P', async: false };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return requests.length === 1 ? Response.json({ task_id: id }, { status: 202 }) : Response.json(completed);
  });
  const accepted = await observe('generate', 'accepted', { topic: 'video', payload: body });
  assert.equal(accepted.payload, id);
  assert.equal(accepted.aceService, 'happyhorse');
  const output = await observe('task', 'video', accepted);
  assert.equal(output.topic, 'video');
  assert.deepEqual(output.payload, { id, state: 'succeeded', videos: [
    { id: video.id, url: videoUrl, duration: 5, resolution: '720P', ratio: '16:9' }
  ] });
  assert.deepEqual(requests.map(({ url, options }) => [url, JSON.parse(options.body)]), [
    ['https://api.acedata.cloud/happyhorse/videos', { ...body, action: 'generate', async: true }],
    ['https://api.acedata.cloud/happyhorse/tasks', { action: 'retrieve', id }]
  ]);
  for (const { options } of requests) {
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
  }
  assert.equal(body.async, false);
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

test('submits first-frame, reference, and editing requests using the documented actions', async t => {
  await load();
  const requests = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: id }));
  const image = 'https://example.org/frame.png';
  const bodies = [
    { action: 'image_to_video', image_url: image, model: 'happyhorse-1.1-i2v' },
    { action: 'reference_to_video', prompt: 'Show character1 walking away', image_urls: [image] },
    { action: 'video_edit', prompt: 'Make the sky cloudy', video_url: videoUrl, audio_setting: 'origin' }
  ];
  for (const payload of bodies) {
    const output = await observe('generate', 'accepted', { payload });
    assert.equal(output.payload, id);
  }
  assert.deepEqual(requests.mock.calls.map(call => JSON.parse(call.arguments[1].body)), bodies.map(body => ({ ...body, async: true })));
});

test('routes unfinished tasks to pending without releasing preview URLs', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id, status: 'pending', response: { success: true, task_id: id, data: [video] }
  }));
  const output = await observe('task', 'pending', { payload: id });
  assert.deepEqual(output.payload, { id, state: 'pending', videos: [] });
});

test('routes missing tasks, mismatched IDs, failures, and unusable URLs to Catch', async t => {
  await load();
  const cases = [
    [{}, /No matching HappyHorse task/],
    [{ id, response: { task_id: 'other-task' } }, /does not match/],
    [{ id, response: { task_id: id, success: false } }, /task failed/],
    [{ id, response: { task_id: id, data: [{ state: 'error' }] } }, /task failed/],
    [{ id, response: { ...completed.response, data: [{ ...video, video_url: 'https://a:b@example.org/clip' }] } }, /no playable HTTPS video/]
  ];
  const responses = cases.map(([fixture]) => fixture);
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  for (const [, expected] of cases) {
    const output = await observe('task', 'errors', { payload: id });
    assert.match(output.error.message, expected);
  }
});

test('rejects invalid media and a mismatched service before calling the API', async t => {
  await load();
  const requests = t.mock.method(globalThis, 'fetch');
  const invalid = await observe('generate', 'errors', {
    payload: { action: 'reference_to_video', prompt: 'A reference', image_urls: ['file:///tmp/frame.png'] }
  });
  assert.match(invalid.error.message, /image_urls/);
  const mismatch = await observe('task', 'errors', { payload: id, aceService: 'suno' });
  assert.match(mismatch.error.message, /created by HappyHorse/);
  assert.equal(requests.mock.callCount(), 0);
});

test('requires a stored credential before either operation', async t => {
  await load('');
  const requests = t.mock.method(globalThis, 'fetch');
  const output = await observe('generate', 'errors', { payload: { prompt: 'A clip' } });
  assert.match(output.error.message, /application token/);
  assert.equal(requests.mock.callCount(), 0);
});

test('reports rate limits without repeating a generation or exposing upstream details', async t => {
  await load();
  const requests = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ detail: 'fixture-token and private upstream diagnostics' }, { status: 429 })
  );
  const output = await observe('generate', 'errors', { payload: { prompt: 'A clip' } });
  assert.match(output.error.message, /HTTP 429/);
  assert.equal(requests.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});
