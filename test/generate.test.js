'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');
const generate = require('../nodes/ace-music-generate');
const task = require('../nodes/ace-music-task');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

function load(token = 'fixture-token') {
  return helper.load([generate, task], [
    { id: 'tab', type: 'tab' },
    { id: 'generate', type: 'ace-music-generate', z: 'tab', x: 100, y: 80, wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'task', type: 'ace-music-task', z: 'tab', x: 100, y: 140, wires: [['tracks'], ['waiting']] },
    { id: 'tracks', type: 'helper', z: 'tab' },
    { id: 'waiting', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { generate: { token }, task: { token } });
}

async function observe(from, to, payload) {
  const receive = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive({ payload, topic: 'song' });
  return (await receive)[0];
}

test('submits one async generation and passes its original ID to the existing lookup', async t => {
  await load();
  const id = 'accepted-task';
  const audio = 'https://example.org/song.mp3';
  const original = { custom: true, lyric: 'Verse one', style: 'Jazz', title: 'Northbound', async: false };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) return Response.json({ task_id: id }, { status: 202 });
    return Response.json({
      id, response: {
        task_id: id, status: 'succeeded', data: [{ id: 'track-1', title: 'Northbound', audio_url: audio }]
      }
    });
  });
  const accepted = await observe('generate', 'accepted', original);
  assert.equal(accepted.topic, 'song');
  assert.equal(accepted.payload, id);
  const completed = await observe('task', 'tracks', accepted.payload);
  assert.deepEqual(completed.payload, {
    id, state: 'succeeded', tracks: [{ id: 'track-1', title: 'Northbound', url: audio }]
  });
  assert.deepEqual(requests.map(({ url, options }) => [url, JSON.parse(options.body)]), [
    ['https://api.acedata.cloud/acemusic/audios', { ...original, action: 'generate', async: true }],
    ['https://api.acedata.cloud/acemusic/tasks', { action: 'retrieve', id }]
  ]);
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer fixture-token');
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(original.async, false);
  assert.ok(!JSON.stringify(accepted).includes('fixture-token'));
});

test('rejects invalid input and missing credentials before fetching', async t => {
  await load('');
  const fetch = t.mock.method(globalThis, 'fetch');
  const invalid = await observe('generate', 'errors', { prompt: 'A song', action: 'cover' });
  assert.match(invalid.error.message, /generate action/);
  const malformed = await observe('generate', 'errors', { custom: true, lyric: 'Verse' });
  assert.match(malformed.error.message, /non-empty style/);
  const missing = await observe('generate', 'errors', { prompt: 'A song' });
  assert.match(missing.error.message, /application token/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('does not repeat a paid generation if the response omits a usable task ID', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: '' }, { status: 202 }));
  const outcome = await observe('generate', 'errors', { prompt: 'A song' });
  assert.match(outcome.error.message, /did not return a task ID/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('reports the HTTP status without copying private upstream fields or the token', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    detail: 'fixture-token and private upstream diagnostics'
  }, { status: 429 }));
  const outcome = await observe('generate', 'errors', { prompt: 'A song' });
  assert.match(outcome.error.message, /HTTP 429/);
  assert.ok(!JSON.stringify(outcome).includes('fixture-token'));
  assert.equal(fetch.mock.callCount(), 1);
});
