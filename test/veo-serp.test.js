'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

function load(service, config = {}, token = 'fixture-token') {
  const roles = service === 'veo' ? ['generate', 'task'] : ['search'];
  const prefix = 'acedatacloud-' + service;
  const modules = ['account', ...roles].map(role => require(`../${service}/nodes/${service}-${role}`));
  return helper.load(modules, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    ...roles.map((role, index) => ({
      id: role, type: prefix + '-' + role, z: 'tab', x: 100, y: 80 + index * 60, account: 'account', ...config,
      wires: role === 'task' ? [['result'], ['pending']] : [['result']]
    })),
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: roles, wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(from, to, msg) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await output)[0];
}

test('Veo submits asynchronous generation and uses the original ID for pending and completed lookups', async t => {
  await load('veo');
  const id = 'veo-task-fixture';
  const video = { id: 'clip-1', video_url: 'https://example.org/veo.mp4', state: 'succeeded' };
  const responses = [
    { task_id: id },
    { id, response: { success: true, task_id: id, data: [{ ...video, state: 'processing' }] } },
    { id, finished_at: 1700000000, response: { success: true, task_id: id, data: [video] } }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  const request = {
    action: 'image2video', model: 'veo31-fast', prompt: 'A lantern drifting across a lake',
    image_urls: ['https://example.org/start.png', 'https://example.org/end.png'], resolution: '1080p'
  };
  const accepted = await observe('generate', 'result', { topic: 'veo', payload: request });
  assert.equal(accepted.payload, id);
  const pending = await observe('task', 'pending', { ...accepted });
  assert.deepEqual(pending.payload, { id, state: 'pending', result: null });
  const result = await observe('task', 'result', { ...pending, payload: pending.payload.id });
  assert.deepEqual(result.payload, { id, state: 'succeeded', result: { videos: [{ id: video.id, url: video.video_url }] } });
  assert.equal(result.topic, 'veo');
  assert.equal(result.aceService, 'veo');

  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url, options] }) => [url, JSON.parse(options.body)]), [
    ['https://api.acedata.cloud/veo/videos', { ...request, async: true }],
    ['https://api.acedata.cloud/veo/tasks', { action: 'retrieve', id }],
    ['https://api.acedata.cloud/veo/tasks', { action: 'retrieve', id }]
  ]);
});

test('Veo forwards ingredient generation and upscaling without changing their actions', async t => {
  await load('veo');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: 'accepted' }));
  const requests = [
    { action: 'ingredients2video', model: 'veo31-fast-ingredients', image_urls: ['https://example.org/reference.png'] },
    { action: 'get1080p', video_id: 'clip-1' }
  ];
  for (const payload of requests) {
    const accepted = await observe('generate', 'result', { payload });
    assert.equal(accepted.payload, 'accepted');
  }
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [, options] }) => JSON.parse(options.body)),
    requests.map(payload => ({ ...payload, async: true }))
  );
});

test('Veo routes mismatched tasks, provider failures and unusable results to Catch', async t => {
  await load('veo');
  const id = 'veo-task-fixture';
  const replies = [
    { id: 'wrong' },
    { id, response: { data: [{ state: 'failed' }] } },
    { id, finished_at: 1700000000, response: { data: [{ state: 'succeeded', video_url: 'http://example.org/unsafe' }] } }
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  for (const expected of [/does not match/, /task failed/, /no playable HTTPS video/]) {
    const output = await observe('task', 'errors', { payload: id });
    assert.match(output.error.message, expected);
  }
});

test('Google Search supports web, images, news, maps, places and videos and preserves the full response', async t => {
  await load('serp');
  const results = { organic_results: [{ title: 'Source', link: 'https://example.org' }], custom_metadata: { count: 1 } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(results));
  const types = ['search', 'images', 'news', 'maps', 'places', 'videos'];
  for (const type of types) {
    const output = await observe('search', 'result', {
      topic: 'google', payload: {
        query: ' example topic ', type, country: 'us', language: 'en', page: 2,
        ...(type === 'images' ? { image_size: 'large' } : {})
      }
    });
    assert.deepEqual(output.payload, results);
    assert.equal(output.topic, 'google');
    assert.equal(output.aceService, 'serp');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  }
  for (const [index, { arguments: [url, options] }] of fetch.mock.calls.entries()) {
    assert.equal(url, 'https://api.acedata.cloud/serp/google');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.type, types[index]);
    assert.equal(body.query, 'example topic');
    assert.equal(body.page, 2);
    assert.equal(body.country, 'us');
    assert.equal(body.language, 'en');
    if (body.type === 'images') assert.equal(body.image_size, 'large');
  }
});

test('Google Search takes a query string using the configured type and rejects an invalid request', async t => {
  await load('serp', { searchType: 'news' });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ news: [] }));
  const result = await observe('search', 'result', { payload: 'new Node-RED release' });
  assert.deepEqual(result.payload, { news: [] });
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), { query: 'new Node-RED release', type: 'news' });
  const output = await observe('search', 'errors', { payload: { query: 'release', image_size: 'large' } });
  assert.match(output.error.message, /image_size/);
  assert.equal(fetch.mock.callCount(), 1);
});

for (const [service, role] of [['veo', 'generate'], ['serp', 'search']]) {
  test(`${service} sends a missing credential to Catch before making a request`, async t => {
    await load(service, {}, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    const result = await observe(role, 'errors', { payload: 'fixture' });
    assert.match(result.error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });
}
