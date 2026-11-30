'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const token = 'fixture-token';
const videoUrl = 'https://example.test/clip.mp4';
const videoId = 'luma-original-video-id';
const thumbnailUrl = 'https://example.test/clip.png';
const unsafeUrl = 'https://user:password@example.test/private';
const h3Text = { type: 'text', text: 'Follow a paper sailboat' };
const h3 = { model: 'MiniMax-H3', content: [h3Text], resolution: '768P', duration: 5 };
const variants = [
  {
    service: 'luma',
    submissions: [
      [{ prompt: 'An alpine lake' }, { action: 'generate', prompt: 'An alpine lake' }],
      [{ action: 'generate', prompt: 'Move forward', start_image_url: thumbnailUrl }],
      [{ action: 'extend', prompt: 'Follow the river', video_id: videoId }],
      [{ action: 'extend', video_url: videoUrl }]
    ],
    record: (id, status, url) => ({
      id,
      finished_at: ['queued', 'running'].includes(status) ? null : 1700000000,
      response: { task_id: id, state: status, success: status === 'completed', video_url: url,
        video_id: videoId, thumbnail_url: thumbnailUrl, private_diagnostic: 'fixture-private' }
    }),
    terminal: 'completed',
    result: { video_url: videoUrl, video_id: videoId, thumbnail_url: thumbnailUrl },
    invalid: { action: 'extend', prompt: 'Missing source' },
    invalidMessage: /video ID or HTTPS video URL/
  },
  {
    service: 'minimax',
    submissions: [
      [h3],
      [{ ...h3, content: [h3Text, { type: 'image_url', image_url: { url: thumbnailUrl }, role: 'first_frame' }] }],
      [{ ...h3, content: [h3Text, { type: 'video_url', video_url: { url: videoUrl }, role: 'reference_video' }] }],
      [{ ...h3, content: [h3Text, { type: 'audio_url', audio_url: { url: 'https://example.test/voice.mp3' }, role: 'reference_audio' }] }]
    ],
    record: (id, status, url) => ({ task: {
      id, status, model: 'MiniMax-H3', modality: 'video', task_type: 'generation', content: { url },
      private_diagnostic: 'fixture-private'
    } }),
    terminal: 'succeeded',
    result: { video_url: videoUrl },
    invalid: { ...h3, duration: 3 },
    invalidMessage: /MiniMax-H3 model, content, resolution and duration/
  }
];

function load(service, credential = token) {
  const prefix = 'acedatacloud-' + service;
  const roles = service === 'short-url' ? ['account', 'create'] : ['account', 'generate', 'task'];
  const modules = roles.map(role => require(`../${service}/nodes/${service}-${role}`));
  const nodes = [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'run', type: prefix + '-' + roles[1], z: 'tab', x: 100, y: 80, account: 'account', wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['run', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ];
  if (roles.includes('task')) {
    nodes.push(
      { id: 'task', type: prefix + '-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['result'], ['pending']] },
      { id: 'result', type: 'helper', z: 'tab' },
      { id: 'pending', type: 'helper', z: 'tab' }
    );
  }
  return helper.load(modules, nodes, { account: { token: credential } });
}

async function receive(from, to, payload) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive({ payload, topic: 'fixture-topic' });
  return (await output)[0];
}

function requests(fetch) {
  return fetch.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    return [url, JSON.parse(options.body)];
  });
}

for (const { service, submissions, record, terminal, result, invalid, invalidMessage } of variants) {
  const id = `${service}-task-fixture`;
  const root = `https://api.acedata.cloud/${service}`;
  test(`${service} submits documented generations and reads the original task ID`, async t => {
    await load(service);
    const replies = [...submissions.map(() => ({ task_id: id })), record(id, 'queued'), record(id, 'running'), record(id, terminal, videoUrl)];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const [payload] of submissions) {
      const output = await receive('run', 'accepted', { ...payload, async: false });
      assert.equal(output.payload, id);
      assert.equal(output.aceService, service);
    }
    for (let index = 0; index < 2; index++) {
      assert.deepEqual((await receive('task', 'pending', id)).payload, { id, state: 'pending', result: null });
    }
    const finished = await receive('task', 'result', id);
    assert.deepEqual(finished.payload, { id, state: 'succeeded', result });
    assert.equal(finished.topic, 'fixture-topic');
    assert.doesNotMatch(JSON.stringify(finished), /fixture-private|fixture-token/);
    assert.deepEqual(requests(fetch), [
      ...submissions.map(([payload, expected = payload]) => [root + '/videos', { ...expected, async: true }]),
      ...Array.from({ length: 3 }, () => [root + '/tasks', { action: 'retrieve', id }])
    ]);
  });

  test(`${service} routes missing, mismatched and failed tasks or unusable media to Catch`, async t => {
    await load(service);
    const replies = [{}, record('other', terminal, videoUrl), record(id, 'failed'), record(id, terminal, unsafeUrl)];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
    for (const error of [/No matching/, /does not match/, /task failed/, /no playable HTTPS/]) {
      const caught = await receive('task', 'errors', id);
      assert.match(caught.error.message, error);
      assert.doesNotMatch(JSON.stringify(caught), /fixture-private|user:password/);
    }
    assert.equal(fetch.mock.callCount(), 4);
  });

  test(`${service} blocks invalid inputs and submits a valid request only once on HTTP 429`, async t => {
    await load(service);
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('fixture-private', { status: 429 }));
    assert.match((await receive('run', 'errors', invalid)).error.message, invalidMessage);
    assert.equal(fetch.mock.callCount(), 0);
    const caught = await receive('run', 'errors', submissions[0][0]);
    assert.match(caught.error.message, /HTTP 429/);
    assert.doesNotMatch(JSON.stringify(caught), /fixture-private/);
    assert.equal(fetch.mock.callCount(), 1);
  });

  test(`${service} requires credentials before contacting either API`, async t => {
    await load(service, '');
    const fetch = t.mock.method(globalThis, 'fetch');
    assert.match((await receive('run', 'errors', submissions[0][0])).error.message, /application token/);
    assert.match((await receive('task', 'errors', id)).error.message, /application token/);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('Short URL maps a URL or content object to one synchronous request', async t => {
  await load('short-url');
  const url = 'https://example.test/report?tag=one#chart';
  const shortened = 'https://suro.id/fixture';
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: { url: shortened, private: 'fixture-private' } }));
  for (const payload of [url, { content: url }]) {
    const output = await receive('run', 'accepted', payload);
    assert.equal(output.payload, shortened);
    assert.equal(output.topic, 'fixture-topic');
    assert.equal(output.aceService, 'short-url');
    assert.doesNotMatch(JSON.stringify(output), /fixture-private|fixture-token/);
  }
  assert.deepEqual(requests(fetch), Array.from({ length: 2 }, () => ['https://api.acedata.cloud/shorturl', { content: url }]));
});

test('Short URL rejects unsafe input, an unusable link and excess retries', async t => {
  await load('short-url');
  const replies = [Response.json({ success: true, data: { url: unsafeUrl } }), new Response('fixture-private', { status: 429 })];
  const fetch = t.mock.method(globalThis, 'fetch', async () => replies.shift());
  for (const value of ['javascript:42', unsafeUrl, {}, 'not a URL']) {
    assert.match((await receive('run', 'errors', value)).error.message, /URL without credentials/);
  }
  assert.equal(fetch.mock.callCount(), 0);
  const bad = await receive('run', 'errors', 'https://example.test');
  assert.match(bad.error.message, /no usable|did not return a usable/);
  assert.doesNotMatch(JSON.stringify(bad), /user:password/);
  const limited = await receive('run', 'errors', 'https://example.test');
  assert.match(limited.error.message, /HTTP 429/);
  assert.doesNotMatch(JSON.stringify(limited), /fixture-private/);
  assert.equal(fetch.mock.callCount(), 2);
});

test('Short URL requires application credentials before contacting the service', async t => {
  await load('short-url', '');
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.match((await receive('run', 'errors', 'https://example.test')).error.message, /application token/);
  assert.equal(fetch.mock.callCount(), 0);
});
