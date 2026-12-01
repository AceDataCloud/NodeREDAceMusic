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
const id = 'producer-original-task-id';
const audio = 'https://media.example.test/song.mp3';
const stems = 'https://media.example.test/stems.zip';
const localizationUrl = 'https://api.acedata.cloud/localization/translate';
const producerUrl = 'https://api.acedata.cloud/producer/';

function load(service, role, configuration = {}, credential = token) {
  const prefix = 'acedatacloud-' + service;
  const modules = [require(`../${service}/nodes/${service}-account`), require(`../${service}/nodes/${service}-${role}`)];
  const nodes = [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'node', type: prefix + '-' + role, z: 'tab', x: 100, y: 80, account: 'account', ...configuration, wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['node'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ];
  return helper.load(modules, nodes, { account: { token: credential } });
}

async function receive(to, payload, extra = {}) {
  const result = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('node').receive({ payload, topic: 'fixture-topic', ...extra });
  return (await result)[0];
}

function requests(mock) {
  return mock.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    return [url, JSON.parse(options.body)];
  });
}

function task(response, finished = 0, taskId = id) {
  return { id: taskId, finished_at: finished, response, request: { private: 'fixture-private' } };
}

test('Localization translates Markdown and JSON with one synchronous request per input', async t => {
  await load('localization', 'translate');
  const md = { input: '# Welcome', extension: 'md', locale: 'fr' };
  const json = { input: { hello: { message: 'Welcome' } }, extension: 'json', locale: 'ja', model: 'gpt-4' };
  const replies = [{ data: '# Bienvenue', locale: 'fr' }, { data: { hello: { message: 'ようこそ' } }, locale: 'ja' }];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  const translated = await receive('result', { ...md, endpoint: 'https://example.test/other' });
  assert.deepEqual(translated.payload, { data: '# Bienvenue', locale: 'fr' });
  assert.equal(translated.aceService, 'localization');
  assert.equal(translated.topic, 'fixture-topic');
  assert.deepEqual((await receive('result', json)).payload.data, { hello: { message: 'ようこそ' } });
  assert.deepEqual(requests(fetch), [[localizationUrl, md], [localizationUrl, json]]);
});

test('Localization catches a bad input format before sending a request', async t => {
  await load('localization', 'translate');
  const fetch = t.mock.method(globalThis, 'fetch');
  const error = await receive('errors', { input: ['bad input'], extension: 'json', locale: 'fr' });
  assert.match(error.error.message, /JSON object/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Localization catches malformed, wrong-format, and HTTP results without a retry', async t => {
  await load('localization', 'translate');
  const replies = [Response.json({ data: {} }), new Response('bad json'), Response.json({ private: token }, { status: 429 })];
  const fetch = t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const input = { input: '# Welcome', extension: 'md', locale: 'fr' };
  for (const error of [/requested format/, /valid JSON/, /HTTP 429/]) {
    const result = await receive('errors', input);
    assert.match(result.error.message, error);
    assert.doesNotMatch(result.error.message, /fixture-node-red-token/);
  }
  assert.equal(fetch.mock.callCount(), 3);
});

test('Producer submits async generation, custom lyrics, edits and stems without replacing task IDs', async t => {
  await load('producer', 'generate');
  const inputs = [
    { action: 'generate', prompt: 'A slow harp melody' },
    { action: 'generate', custom: true, lyric: '[Verse]\nWaves are rolling in' },
    { action: 'extend', audio_id: 'prior-song', continue_at: 20, instrumental: true },
    { action: 'stems', audio_id: 'prior-song' }
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: id }));
  for (const payload of inputs) {
    const result = await receive('result', { ...payload, async: false });
    assert.equal(result.payload, id);
    assert.equal(result.aceService, 'producer');
  }
  assert.deepEqual(requests(fetch), inputs.map(payload => [producerUrl + 'audios', { ...payload, async: true }]));
});

test('Producer routes a missing submission ID to Catch without resubmitting', async t => {
  await load('producer', 'generate');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  const result = await receive('errors', { action: 'generate', prompt: 'A soft waltz' });
  assert.match(result.error.message, /task ID/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('Producer retains the original task through preview, finished audio, and stems', async t => {
  await load('producer', 'task');
  const replies = [
    task({ task_id: id, state: 'pending', data: [{ state: 'pending', audio_url: audio }] }),
    task({ task_id: id, data: [{ id: 'audio-id', state: 'succeeded', audio_url: audio }, { state: 'failed', audio_url: audio }] }, 100),
    task({ task_id: id, state: 'complete', success: true, data: [{ state: 'succeeded', stems_url: stems }] }, 101)
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  assert.deepEqual((await receive('pending', id)).payload, { id, state: 'pending', tracks: [] });
  const complete = await receive('result', id);
  assert.deepEqual(complete.payload, { id, state: 'succeeded', tracks: [{ id: 'audio-id', audio_url: audio }] });
  assert.equal(complete.topic, 'fixture-topic');
  assert.doesNotMatch(JSON.stringify(complete), /fixture-private|fixture-node-red-token/);
  assert.deepEqual((await receive('result', id)).payload.tracks, [{ stems_url: stems }]);
  assert.deepEqual(requests(fetch), Array.from({ length: 3 }, () => [producerUrl + 'tasks', { action: 'retrieve', id }]));
});

test('Producer catches mismatches, failed tasks, and terminal responses without usable media', async t => {
  await load('producer', 'task');
  const replies = [task({ task_id: id }, 0, 'another-id'), task({ state: 'failed', success: false }, 100),
    task({ task_id: id, data: [{ state: 'succeeded', audio_url: 'https://user:pass@media.example.test/song.mp3' }] }, 100)];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  assert.match((await receive('errors', id, { aceService: 'suno' })).error.message, /created by Producer/);
  for (const error of [/does not match/, /task failed/, /usable HTTPS media/]) {
    assert.match((await receive('errors', id)).error.message, error);
  }
  assert.equal(fetch.mock.callCount(), 3);
});

const assets = [
  ['upload', { audio_url: audio }, { audio_id: 'producer-owned-audio' }],
  ['lyrics', { prompt: 'A quiet forest' }, { text: '[Verse]\nMorning mist', status: 'complete' }],
  ['wav', { audio_id: 'producer-owned-audio' }, [{ title: 'Song', file_url: 'https://media.example.test/song.wav' }]],
  ['videos', { audio_id: 'producer-owned-audio' }, { video_url: 'https://media.example.test/song.mp4' }]
];
for (const [operation, input, data] of assets) {
  test(`Producer ${operation} uses the selected route and preserves the documented ${Array.isArray(data) ? 'list' : 'object'} result`, async t => {
    await load('producer', 'assets', { operation });
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data }));
    const result = await receive('result', { ...input, operation: 'other' });
    assert.deepEqual(result.payload, data);
    assert.equal(result.aceService, 'producer');
    assert.deepEqual(requests(fetch), [[producerUrl + operation, input]]);
  });
}

test('Missing application credentials stop a Producer request before any network call', async t => {
  await load('producer', 'generate', {}, '');
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.match((await receive('errors', { action: 'generate', prompt: 'Music' })).error.message, /application token/);
  assert.equal(fetch.mock.callCount(), 0);
});
