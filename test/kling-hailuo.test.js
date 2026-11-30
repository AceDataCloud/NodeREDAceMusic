'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const video = { video_url: 'https://example.test/lantern.mp4' };
const variants = [
  {
    service: 'kling',
    videoResponse: { ...video, video_id: 'clip-1' },
    result: { ...video, video_id: 'clip-1' },
    unsafeResponse: { video_url: 'https://name:password@example.test/private.mp4' },
    requests: [
      { action: 'text2video', model: 'kling-v3', prompt: 'A lantern drifting', mode: 'std' },
      { action: 'image2video', model: 'kling-v3', prompt: 'A lantern drifting', start_image_url: 'https://example.test/lantern.png' },
      { action: 'extend', model: 'kling-v2-5-turbo', prompt: 'Continue drifting', video_id: 'clip-1' }
    ]
  },
  {
    service: 'hailuo',
    videoResponse: { data: [video, { video_url: 'https://example.test/failed.mp4', state: 'failed' }] },
    result: { ...video, videos: [video] },
    unsafeResponse: { data: [{ video_url: 'https://name:password@example.test/private.mp4' }] },
    requests: [
      { action: 'generate', model: 'minimax-t2v', prompt: 'A lantern drifting' },
      { action: 'generate', model: 'minimax-i2v-director', first_image_url: 'https://example.test/lantern.png' }
    ]
  }
];

function load(service, token = 'fixture-token') {
  const prefix = 'acedatacloud-' + service;
  const modules = ['account', 'generate', 'task'].map(role => require(`../${service}/nodes/${service}-${role}`));
  return helper.load(modules, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'generate', type: prefix + '-generate', z: 'tab', x: 100, y: 80, account: 'account', wires: [['accepted']] },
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

for (const { service, requests, videoResponse, unsafeResponse, result } of variants) {
  const id = service + '-fixture';
  test(`${service} submits each supported request once and looks up the original ID`, async t => {
    await load(service);
    const responses = [
      ...requests.map(() => ({ task_id: id })),
      { id, response: { ...videoResponse, state: 'processing', task_id: id } },
      { id, finished_at: 1700000000, response: { ...videoResponse, success: true, task_id: id, internal_field: 'private' } }
    ];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
    for (const request of requests) {
      const output = await observe('generate', 'accepted', { payload: { ...request, async: false } });
      assert.equal(output.payload, id);
      assert.equal(output.aceService, service);
    }
    const pending = await observe('task', 'pending', { payload: id, topic: 'video workflow' });
    assert.deepEqual(pending.payload, { id, state: 'pending', result: null });
    const completed = await observe('task', 'result', { ...pending, payload: pending.payload.id });
    assert.deepEqual(completed.payload, { id, state: 'succeeded', result });
    assert.equal(completed.topic, 'video workflow');
    assert.doesNotMatch(JSON.stringify(completed), /fixture-token|internal_field/);
    const root = `https://api.acedata.cloud/${service}`;
    assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]), [
      ...requests.map(request => [root + '/videos', { ...request, async: true }]),
      [root + '/tasks', { action: 'retrieve', id }],
      [root + '/tasks', { action: 'retrieve', id }]
    ]);
    for (const { arguments: [, options] } of fetch.mock.calls) {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
    }
  });

  test(`${service} sends unknown, mismatched, failed and unsafe results to Catch`, async t => {
    await load(service);
    const replies = [
      {},
      { id: 'different-id', response: videoResponse },
      { id, response: { task_id: 'different-nested-id' } },
      { id, finished_at: 1700000000, response: { success: false, error: 'private fixture' } },
      { id, finished_at: 1700000000, response: unsafeResponse }
    ];
    t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const message of [/No matching/, /does not match/, /does not match/, /task failed/, /no playable HTTPS/]) {
      const caught = await observe('task', 'errors', { payload: id });
      assert.match(caught.error.message, message);
      assert.doesNotMatch(JSON.stringify(caught), /private fixture|name:password/);
    }
  });

  test(`${service} requires credentials before contacting the service`, async t => {
    await load(service, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    assert.match((await observe('generate', 'errors', { payload: requests[0] })).error.message, /application token/);
    assert.match((await observe('task', 'errors', { payload: id })).error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });

  test(`${service} rejects invalid actions, foreign task messages and HTTP 429 without retrying`, async t => {
    await load(service);
    const fetch = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ detail: 'private fixture' }, { status: 429 })
    );
    const invalid = await observe('generate', 'errors', { payload: { action: 'other' } });
    assert.match(invalid.error.message, /request object/);
    const foreign = await observe('task', 'errors', { aceService: 'suno', payload: id });
    assert.match(foreign.error.message, /Select a task created by/);
    assert.equal(fetch.mock.callCount(), 0);
    const limited = await observe('generate', 'errors', { payload: requests[0] });
    assert.match(limited.error.message, /HTTP 429/);
    assert.doesNotMatch(JSON.stringify(limited), /private fixture/);
    assert.equal(fetch.mock.callCount(), 1);
  });
}
