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
const taskId = '0dc1fbad-1bb2-4ee3-a931-ead28fc16fcd';
const image = 'https://media.example.test/photograph.png';
const audio = 'https://media.example.test/voice.wav';
const video = 'https://media.example.test/video.mp4';
const model = 'https://media.example.test/model.glb';
const page = 'https://www.example.test/page';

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

const providers = [
  {
    name: 'webextrator', base: '/webextrator',
    submissions: [[{ url: page, expected_type: 'article' }, 'extract', { url: page, expected_type: 'article' }],
      [{ url: page, operation: 'render' }, 'render', { url: page }]],
    invalid: [[{ url: 'http://www.example.test' }, /public HTTPS/],
      [{ url: 'https://fixture.local/page' }, /on a domain/],
      [{ url: page, headers: { Authorization: 'fixture' } }, /without custom credentials/],
      [{ url: page, operation: 'crawl' }, /select extract or render/]],
    lookup: { action: 'retrieve', id: taskId },
    pending: { id: taskId, type: 'extract', finished_at: null },
    completed: { id: taskId, type: 'extract', finished_at: 1700000000, response: { success: true, task_id: taskId, data: { title: 'Public page', markdown: '# Public page' } } },
    result: { title: 'Public page', markdown: '# Public page' },
    failures: [ [{ id: 'foreign', type: 'extract' }, /does not match/],
      [{ id: taskId, type: 'extract', finished_at: 1700000000, response: { success: false, error: 'private fixture' } }, /no completed page data/]]
  },
  {
    name: 'tripo', base: '/tripo',
    submissions: [[{ prompt: 'A wooden chair' }, 'generations', { action: 'generate', prompt: 'A wooden chair' }],
      [{ image_url: image, texture: false }, 'generations', { action: 'generate', image_url: image, texture: false }],
      [{ image_urls: [image, null, image] }, 'generations', { action: 'generate', image_urls: [image, null, image] }]],
    invalid: [[{ prompt: 'A wooden chair', image_url: image }, /Provide one/],
      [{ image_urls: [image, null] }, /front view and another/],
      [{ image_url: image, action: 'rig' }, /generation request/]],
    lookup: { action: 'retrieve', id: taskId },
    pending: { id: taskId, type: 'generations', finished_at: null },
    completed: { id: taskId, type: 'generations', finished_at: 1700000000, response: { success: true, task_id: taskId, data: [{ id: 'generated-3d-model', format: 'GLB', model_url: model, image_url: image }] } },
    result: { models: [{ id: 'generated-3d-model', format: 'GLB', model_url: model, image_url: image }] },
    failures: [[{ id: taskId, type: 'animations' }, /does not match/],
      [{ id: taskId, type: 'generations', finished_at: 1700000000, response: { success: false, error: 'private fixture' } }, /generation failed/],
      [{ id: taskId, type: 'generations', finished_at: 1700000000, response: { success: true, data: [{ model_url: 'https://user:pass@media.example.test/model.glb' }] } }, /HTTPS model link/]],
  },
  {
    name: 'digitalhuman', base: '/digital-human',
    submissions: [[{ image_url: image, audio_url: audio }, 'videos', { image_url: image, audio_url: audio }],
      [{ video_url: video, text: 'Example presentation', voice_id: 'authorized-voice' }, 'videos', { video_url: video, text: 'Example presentation', voice_id: 'authorized-voice' }]],
    invalid: [[{ image_url: image, video_url: video, audio_url: audio }, /one HTTPS source/],
      [{ image_url: image, text: 'missing voice' }, /authorized voice_id/],
      [{ image_url: image, audio_url: audio, text: 'two audio sources', voice_id: 'authorized-voice' }, /authorized voice_id/]],
    lookup: { task_id: taskId },
    pending: { task_id: taskId, state: 'running', success: true, progress: 10 },
    completed: { task_id: taskId, state: 'succeed', success: true, progress: 100, video_url: video },
    result: { video_url: video },
    failures: [[{ task_id: 'different-task', state: 'succeed', video_url: video }, /does not match/],
      [{ task_id: taskId, state: 'succeed', voice_id: 'voice-clone-task' }, /does not match/],
      [{ task_id: taskId, state: 'failed', error: 'private fixture' }, /generation failed/],
      [{ task_id: taskId, state: 'succeed' }, /HTTPS video/]],
  },
];

for (const provider of providers) {
  const root = `https://api.acedata.cloud${provider.base}`;
  test(`${provider.name} submits supported operations once and returns the original task ID`, async t => {
    await load(provider.name);
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: taskId }));
    for (const [payload] of provider.submissions) {
      const output = await receive('generate', 'result', { ...payload, async: false });
      assert.equal(output.payload, taskId);
      assert.equal(output.aceService, provider.name);
    }
    assert.deepEqual(requests(fetch), provider.submissions.map(([, operation, body]) => [`${root}/${operation}`, { ...body, async: true }]));
  });

  test(`${provider.name} rejects invalid inputs before any request`, async t => {
    await load(provider.name);
    const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'));
    for (const [payload, expected] of provider.invalid) {
      assert.match((await receive('generate', 'errors', payload)).error.message, expected);
    }
    assert.match((await receive('task', 'errors', taskId, { aceService: 'other' })).error.message, /Select a task/);
    assert.equal(fetch.mock.callCount(), 0);
  });

  test(`${provider.name} keeps the original task ID and selects the completed output`, async t => {
    await load(provider.name);
    const replies = [{}, provider.pending, provider.completed];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.deepEqual((await receive('task', 'pending', taskId)).payload, { id: taskId, state: 'pending', result: null });
    }
    const output = await receive('task', 'result', taskId);
    assert.equal(output.topic, 'fixture-topic');
    assert.deepEqual(output.payload, { id: taskId, state: 'succeeded', result: provider.result });
    assert.deepEqual(requests(fetch), Array.from({ length: 3 }, () => [`${root}/tasks`, provider.lookup]));
  });

  test(`${provider.name} sends failed and mismatching tasks to Catch without leaking diagnostics`, async t => {
    await load(provider.name);
    const replies = provider.failures.map(([body]) => body);
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const [, expected] of provider.failures) {
      const result = await receive('task', 'errors', taskId);
      assert.match(result.error.message, expected);
      assert.doesNotMatch(result.error.message, /private fixture/);
    }
    assert.equal(fetch.mock.callCount(), provider.failures.length);
  });
}
