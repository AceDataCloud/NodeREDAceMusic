'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const image = { image_url: 'https://example.test/lantern.png' };
const video = { video_url: 'https://example.test/lantern.mp4', draft_task_id: 'draft-fixture' };
const audio = { audio_url: 'https://example.test/report.mp3' };
const variants = [
  {
    service: 'flux', api: 'flux', operation: 'images',
    requests: [
      { action: 'generate', model: 'flux-dev', prompt: 'A lantern drifting', size: '1024x1024' },
      { action: 'edit', model: 'flux-kontext-pro', prompt: 'Add a blue frame', size: '1024x1024', ...image }
    ],
    response: { data: [image, { image_url: 'http://example.test/bad.png' }] },
    result: { images: [image], videos: [] }
  },
  {
    service: 'flux', api: 'flux', operation: 'videos',
    requests: [
      { mode: 't2v', prompt: 'A lantern drifting', draft: true },
      { mode: 'i2v', prompt: 'A lantern drifting', keyframes: image.image_url },
      { mode: 'v2v', prompt: 'A lantern drifting', start_video: video.video_url },
      { mode: 'draft_enhance', draft_task_id: video.draft_task_id }
    ],
    response: { data: [video] },
    result: { images: [], videos: [video] }
  },
  {
    service: 'qwen-image', api: 'qwen-image', operation: 'images',
    requests: [
      { model: 'qwen-image-3.0', prompt: 'A lantern drifting', size: '1024*1024' },
      { model: 'qwen-image-3.0-pro', prompt: 'Add a blue frame', image_urls: [image.image_url] }
    ],
    response: { data: [image] },
    result: { images: [image] }
  },
  {
    service: 'fish-audio', api: 'fish', operation: 'tts',
    requests: [{ text: 'Your report is ready' }, { text: 'Your report is ready', reference_id: 'saved-voice-fixture', format: 'wav' }],
    response: { data: [audio] },
    result: audio
  }
];

function load(service, operation, token = 'fixture-token') {
  const prefix = 'acedatacloud-' + service;
  const modules = ['account', 'generate', 'task'].map(role => require(`../${service}/nodes/${service}-${role}`));
  return helper.load(modules, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'generate', type: prefix + '-generate', z: 'tab', x: 100, y: 80, account: 'account', operation, wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'task', type: prefix + '-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(from, to, msg) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await output)[0];
}

for (const { service, api, operation, requests, response, result } of variants) {
  const id = `${service}-${operation}-fixture`;
  test(`${service} ${operation} submits once and reads a pending then finished original task`, async t => {
    await load(service, operation);
    const replies = [
      ...requests.map(() => ({ task_id: id })),
      { id, finished_at: null, response: { success: false, task_id: id } },
      { id, finished_at: 1700000000, response: { ...response, success: true, task_id: id, internal_field: 'private' } }
    ];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const payload of requests) {
      const output = await observe('generate', 'accepted', { payload: { ...payload, async: false } });
      assert.equal(output.payload, id);
      assert.equal(output.aceService, service);
    }
    const pending = await observe('task', 'pending', { payload: id, aceService: service, topic: 'workflow' });
    assert.deepEqual(pending.payload, { id, state: 'pending', result: null });
    const completed = await observe('task', 'result', { ...pending, payload: pending.payload.id });
    assert.deepEqual(completed.payload, { id, state: 'succeeded', result });
    assert.equal(completed.topic, 'workflow');
    assert.doesNotMatch(JSON.stringify(completed), /fixture-token|internal_field/);
    const root = `https://api.acedata.cloud/${api}`;
    assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]), [
      ...requests.map(request => [root + '/' + operation, { ...request, async: true }]),
      [root + '/tasks', { action: 'retrieve', id }],
      [root + '/tasks', { action: 'retrieve', id }]
    ]);
    for (const { arguments: [, options] } of fetch.mock.calls) {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
    }
  });

  test(`${service} ${operation} routes unusable completed and mismatched results to Catch`, async t => {
    await load(service, operation);
    const unsafe = 'https://user:password@example.test/private';
    const replies = [
      {},
      { id: 'some-other-id', response },
      { id, response: { task_id: 'some-other-response-id' } },
      { id, finished_at: 1700000000, response: { success: false, error: 'private diagnostic' } },
      { id, finished_at: 1700000000, response: { data: [{ image_url: unsafe, video_url: unsafe, audio_url: unsafe }] } }
    ];
    t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const message of [/No matching/, /does not match/, /does not match/, /task failed/, /no usable HTTPS/]) {
      const caught = await observe('task', 'errors', { payload: id });
      assert.match(caught.error.message, message);
      assert.doesNotMatch(JSON.stringify(caught), /private diagnostic|user:password/);
    }
  });

  test(`${service} ${operation} rejects unknown inputs and does not retry rate-limited requests`, async t => {
    await load(service, operation);
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private upstream body', { status: 429 }));
    const invalid = await observe('generate', 'errors', { payload: {} });
    assert.match(invalid.error.message, /Set |Select /);
    const foreign = await observe('task', 'errors', { payload: id, aceService: 'a-different-service' });
    assert.match(foreign.error.message, /Select a task created by/);
    assert.equal(fetch.mock.callCount(), 0);
    const limited = await observe('generate', 'errors', { payload: requests[0] });
    assert.match(limited.error.message, /HTTP 429/);
    assert.doesNotMatch(JSON.stringify(limited), /private upstream body/);
    assert.equal(fetch.mock.callCount(), 1);
  });

  test(`${service} ${operation} requires credentials before contacting the service`, async t => {
    await load(service, operation, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    assert.match((await observe('generate', 'errors', { payload: requests[0] })).error.message, /application token/);
    assert.match((await observe('task', 'errors', { payload: id })).error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });
}
