'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const helper = require('node-red-node-test-helper');
const packageDirectory = process.env.NODE_RED_SUNO_TEST_PACKAGE;
const nodes = ['suno-account', 'suno-generate', 'suno-lyrics', 'suno-style', 'suno-vox', 'suno-export', 'suno-mp4', 'suno-timing', 'suno-upload', 'suno-task'].map(name => require(packageDirectory
  ? require.resolve('@acedatacloud/node-red-suno/nodes/' + name, { paths: [path.resolve(packageDirectory)] })
  : '../suno/nodes/' + name));

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const id = 'suno-task-fixture';
const audio = 'https://example.org/song.mp3';
const song = { id: 'song-1', title: 'Rainy afternoon', audio_url: audio, state: 'succeeded', duration: 54.2 };
const completed = { id, response: { success: true, task_id: id, data: [song] } };

function load(token = 'fixture-token') {
  return helper.load(nodes, [
    { id: 'tab', type: 'tab', label: 'Suno tests' },
    { id: 'account', type: 'acedatacloud-suno-account', name: 'Suno' },
    { id: 'generate', type: 'acedatacloud-suno-generate', z: 'tab', x: 100, y: 80, account: 'account', wires: [['accepted']] },
    { id: 'accepted', type: 'helper', z: 'tab' },
    { id: 'lyrics', type: 'acedatacloud-suno-lyrics', z: 'tab', x: 100, y: 120, account: 'account', wires: [['lyric-result']] },
    { id: 'lyric-result', type: 'helper', z: 'tab' },
    { id: 'style', type: 'acedatacloud-suno-style', z: 'tab', x: 100, y: 120, account: 'account', wires: [['style-result']] },
    { id: 'style-result', type: 'helper', z: 'tab' },
    { id: 'vox', type: 'acedatacloud-suno-vox', z: 'tab', x: 100, y: 120, account: 'account', wires: [['vox-result']] },
    { id: 'vox-result', type: 'helper', z: 'tab' },
    { id: 'export', type: 'acedatacloud-suno-export', z: 'tab', x: 100, y: 120, account: 'account', wires: [['exported']] },
    { id: 'exported', type: 'helper', z: 'tab' },
    { id: 'mp4', type: 'acedatacloud-suno-mp4', z: 'tab', x: 100, y: 120, account: 'account', wires: [['mp4-result']] },
    { id: 'mp4-result', type: 'helper', z: 'tab' },
    { id: 'timing', type: 'acedatacloud-suno-timing', z: 'tab', x: 100, y: 120, account: 'account', wires: [['timing-result']] },
    { id: 'timing-result', type: 'helper', z: 'tab' },
    { id: 'upload', type: 'acedatacloud-suno-upload', z: 'tab', x: 100, y: 120, account: 'account', wires: [['upload-result']] },
    { id: 'upload-result', type: 'helper', z: 'tab' },
    { id: 'task', type: 'acedatacloud-suno-task', z: 'tab', x: 100, y: 140, account: 'account', wires: [['tracks'], ['progress']] },
    { id: 'tracks', type: 'helper', z: 'tab' },
    { id: 'progress', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['generate', 'lyrics', 'style', 'vox', 'export', 'mp4', 'timing', 'upload', 'task'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(from, to, msg) {
  const received = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode(from).receive(msg);
  return (await received)[0];
}

for (const input of ['  acoustic folk  ', { prompt: '  acoustic folk  ' }]) {
  test('optimizes a style and preserves the documented response', async t => {
    await load();
    const calls = [];
    const result = { success: true, task_id: id, trace_id: 'trace-style', data: { upsampled_tags: 'Warm acoustic folk' } };
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push({ url, options });
      return Response.json(result);
    });
    const output = await observe('style', 'style-result', { topic: 'music', payload: input });
    assert.equal(output.topic, 'music');
    assert.deepEqual(output.payload, result);
    assert.equal(output.aceService, 'suno');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.acedata.cloud/suno/style');
    assert.deepEqual(JSON.parse(calls[0].options.body), { prompt: 'acoustic folk' });
    assert.equal(calls[0].options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(calls[0].options.redirect, 'error');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

for (const payload of ['', {}, { prompt: '' }, 7]) {
  test('rejects an empty style prompt before sending: ' + JSON.stringify(payload), async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('style', 'errors', { payload });
    assert.match(output.error.message, /style prompt/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('reports an incomplete style response without retrying', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, task_id: id, data: {} }));
  const output = await observe('style', 'errors', { payload: 'folk' });
  assert.match(output.error.message, /did not return an optimized style/i);
  assert.match(output.error.message, /suno-task-fixture/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('submits one vocal segment and checks the original task', async t => {
  await load();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/suno/vox')) return Response.json({ success: true, task_id: id, trace_id: 'trace-vox' });
    return Response.json({ id, finished_at: 1700000000, response: {
      success: true, task_id: id, data: { id: 'vox-id', source_clip_id: 'song-1', status: 'complete',
        vocal_audio_url: 'https://example.test/vocal.mp3' }
    } });
  });
  helper.getNode('vox-result').on('input', msg => helper.getNode('task').receive(msg));
  const received = once(helper.getNode('progress'), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('vox').receive({ topic: 'music', payload: {
    audio_id: ' song-1 ', vocal_start: 1.5, vocal_end: 20, callback_url: 'https://example.test/callback'
  } });
  const output = (await received)[0];
  assert.equal(output.topic, 'music');
  assert.equal(output.payload.id, id);
  assert.equal(output.payload.state, 'complete');
  assert.equal(output.sunoResponse.data.id, 'vox-id');
  assert.equal(output.sunoOperation, 'vox');
  assert.equal(output.sunoTraceId, 'trace-vox');
  assert.deepEqual(calls.map(call => call.url), [
    'https://api.acedata.cloud/suno/vox', 'https://api.acedata.cloud/suno/tasks'
  ]);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    audio_id: 'song-1', vocal_start: 1.5, vocal_end: 20, async: true, callback_url: 'https://example.test/callback'
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), { action: 'retrieve', id });
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

for (const payload of [null, {}, { audio_id: 'song', vocal_start: -1, vocal_end: 3 },
  { audio_id: 'song', vocal_start: 0, vocal_end: 30 }, { audio_id: 'song', vocal_start: 4, vocal_end: 4 },
  { audio_id: 'song', vocal_start: '0', vocal_end: 3 },
  { audio_id: 'song', vocal_start: 0, vocal_end: 10, callback_url: 'https://user:pass@example.test' }]) {
  test('rejects an invalid vocal request before sending: ' + JSON.stringify(payload), async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('vox', 'errors', { payload });
    assert.match(output.error.message, /request object|audio_id|vocal range|callback URL/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const node of ['style', 'vox']) {
  test('does not retry or expose response content when ' + node + ' is rate limited', async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private diagnostic', { status: 429 }));
    const payload = node === 'style' ? 'folk' : { audio_id: 'song', vocal_start: 0, vocal_end: 10 };
    const output = await observe(node, 'errors', { payload });
    assert.match(output.error.message, /HTTP 429/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.ok(!JSON.stringify(output).includes('private diagnostic'));
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

test('does not treat a vocal response without a task ID as accepted', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: { id: 'vox-id' } }));
  const output = await observe('vox', 'errors', { payload: { audio_id: 'song', vocal_start: 0, vocal_end: 10 } });
  assert.match(output.error.message, /did not return a task ID/i);
  assert.equal(fetch.mock.callCount(), 1);
});

test('generates lyric candidates from a string without losing the response or message context', async t => {
  await load();
  const result = { success: true, task_id: id, data: [{ text: 'Synthetic chorus', title: 'Fixture', status: 'complete' }] };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return Response.json(result);
  });
  const output = await observe('lyrics', 'lyric-result', { topic: 'song', payload: '  A winter song  ' });
  assert.equal(output.topic, 'song');
  assert.deepEqual(output.payload, result);
  assert.equal(output.aceService, 'suno');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://api.acedata.cloud/suno/lyrics');
  assert.deepEqual(JSON.parse(requests[0].options.body), { prompt: 'A winter song', model: 'default' });
  assert.equal(requests[0].options.headers.Authorization, 'Bearer fixture-token');
  assert.equal(requests[0].options.redirect, 'error');
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

test('accepts the documented remi-v1 model in an object payload', async t => {
  await load();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return Response.json({ success: true, task_id: id, data: [{ text: 'Synthetic lyric' }] });
  });
  await observe('lyrics', 'lyric-result', { payload: { prompt: 'A chorus', model: 'remi-v1' } });
  assert.deepEqual(JSON.parse(requests[0].options.body), { prompt: 'A chorus', model: 'remi-v1' });
});

for (const payload of ['', {}, { prompt: 'Hello', model: 'unsupported' }, 12]) {
  test('rejects invalid lyric input before sending a request: ' + JSON.stringify(payload), async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('lyrics', 'errors', { payload });
    assert.match(output.error.message, /prompt|model|request object/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('does not retry or expose response content when lyric generation fails', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private diagnostic', { status: 429 }));
  const output = await observe('lyrics', 'errors', { payload: 'A chorus' });
  assert.match(output.error.message, /HTTP 429/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private diagnostic'));
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

test('reports an empty lyric response as incomplete without resubmitting', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, task_id: id, data: [] }));
  const output = await observe('lyrics', 'errors', { payload: 'A chorus' });
  assert.match(output.error.message, /did not return lyric candidates/);
  assert.match(output.error.message, /suno-task-fixture/);
  assert.equal(fetch.mock.callCount(), 1);
});

for (const format of ['mp3', 'wav', 'midi']) {
  test('submits one asynchronous ' + format + ' export and preserves its original task ID', async t => {
    await load();
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      requests.push({ url, options });
      return Response.json({ task_id: id });
    });
    const output = await observe('export', 'exported', { topic: 'song', payload: {
      format, audio_id: ' song-1 ', callback_url: 'https://example.test/callback'
    } });
    assert.equal(output.topic, 'song');
    assert.equal(output.payload, id);
    assert.equal(output.aceService, 'suno');
    assert.equal(output.sunoExport, format);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.acedata.cloud/suno/' + format);
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      audio_id: 'song-1', async: true, callback_url: 'https://example.test/callback'
    });
    assert.equal(requests[0].options.redirect, 'error');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

test('checks the same accepted MP3 task and preserves its final file URL', async t => {
  await load();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith('/suno/mp3')) return Response.json({ task_id: id });
    return Response.json({ id, finished_at: 1700000000, response: {
      success: true, task_id: id, data: [{ file_url: 'https://example.test/audio.mp3' }]
    } });
  });
  helper.getNode('exported').on('input', msg => helper.getNode('task').receive(msg));
  const received = once(helper.getNode('progress'), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('export').receive({ payload: { format: 'mp3', audio_id: 'song-1' } });
  const output = (await received)[0];
  assert.equal(output.payload.id, id);
  assert.equal(output.payload.state, 'complete');
  assert.equal(output.sunoResponse.data[0].file_url, 'https://example.test/audio.mp3');
  assert.deepEqual(requests.map(request => request.url), [
    'https://api.acedata.cloud/suno/mp3', 'https://api.acedata.cloud/suno/tasks'
  ]);
  assert.deepEqual(requests[1].body, { action: 'retrieve', id });
});

for (const payload of [null, {}, { format: 'mp4', audio_id: 'a' }, { format: 'wav' },
  { format: 'wav', audio_id: 'a', callback_url: '' }]) {
  test('rejects invalid export input before sending a request: ' + JSON.stringify(payload), async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('export', 'errors', { payload });
    assert.match(output.error.message, /export|format|audio_id|callback/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const [label, response, expected] of [
  ['rate limit', new Response('private diagnostic', { status: 429 }), /HTTP 429/],
  ['missing task ID', Response.json({ success: true }), /did not return a task ID/],
  ['rejected export', Response.json({ success: false, task_id: id }), /did not return a task ID/]
]) {
  test('does not retry or expose response content on ' + label, async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch', async () => response);
    const output = await observe('export', 'errors', { payload: { format: 'wav', audio_id: 'song-1' } });
    assert.match(output.error.message, expected);
    assert.equal(fetch.mock.callCount(), 1);
    assert.ok(!JSON.stringify(output).includes('private diagnostic'));
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

test('reports an uncertain export without retrying', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private transport detail'); });
  const output = await observe('export', 'errors', { payload: { format: 'midi', audio_id: 'song-1' } });
  assert.match(output.error.message, /application history before retrying/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private transport detail'));
});

for (const payload of [' song-1 ', { audio_id: ' song-1 ' }]) {
  test('returns the original MP4 response for an audio ID', async t => {
    await load();
    const result = { success: true, task_id: id, trace_id: 'trace-1', data: { video_url: 'https://example.test/video.mp4' } };
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => { requests.push({ url, options }); return Response.json(result); });
    const output = await observe('mp4', 'mp4-result', { topic: 'song', payload });
    assert.equal(output.topic, 'song');
    assert.equal(output.aceService, 'suno');
    assert.equal(output.sunoExport, 'mp4');
    assert.deepEqual(output.payload, result);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.acedata.cloud/suno/mp4');
    assert.deepEqual(JSON.parse(requests[0].options.body), { audio_id: 'song-1' });
    assert.equal(requests[0].options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(requests[0].options.redirect, 'error');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

test('accepts the documented MP4 response when no task ID is returned', async t => {
  await load();
  const result = { success: true, data: { video_url: 'https://example.test/video.mp4' } };
  t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  const output = await observe('mp4', 'mp4-result', { payload: 'song-1' });
  assert.deepEqual(output.payload, result);
});

for (const payload of ['', {}, { audio_id: ' ' }, 42]) {
  test('rejects a missing MP4 audio ID before a request', async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('mp4', 'errors', { payload });
    assert.match(output.error.message, /audio ID/);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const [label, result] of [
  ['failed response', { success: false, task_id: id, data: { video_url: 'https://example.test/video.mp4' } }],
  ['missing URL', { success: true, task_id: id, data: {} }],
  ['non-HTTPS URL', { success: true, data: { video_url: 'http://example.test/video.mp4' } }],
  ['URL with credentials', { success: true, data: { video_url: 'https://user:pass@example.test/video.mp4' } }]
]) {
  test('reports an invalid MP4 ' + label + ' without retrying', async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
    const output = await observe('mp4', 'errors', { payload: 'song-1' });
    assert.match(output.error.message, /did not return an MP4 video URL/);
    if (result.task_id) assert.match(output.error.message, /suno-task-fixture/);
    assert.equal(fetch.mock.callCount(), 1);
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
    assert.ok(!JSON.stringify(output).includes('user:pass'));
  });
}

test('reports an uncertain MP4 request without retrying or leaking transport details', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private transport detail'); });
  const output = await observe('mp4', 'errors', { payload: 'song-1' });
  assert.match(output.error.message, /application history before retrying/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private transport detail'));
});

test('reports an MP4 rate limit without retrying', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private diagnostic', { status: 429 }));
  const output = await observe('mp4', 'errors', { payload: 'song-1' });
  assert.match(output.error.message, /HTTP 429/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private diagnostic'));
});

for (const payload of [' song-1 ', { audio_id: ' song-1 ' }]) {
  test('returns the original timing response for an audio ID', async t => {
    await load();
    const result = { success: true, task_id: id, data: { aligned_words: [{ word: 'hello', start_s: 1.2, end_s: 1.5 }] } };
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => { requests.push({ url, options }); return Response.json(result); });
    const output = await observe('timing', 'timing-result', { topic: 'song', payload });
    assert.equal(output.topic, 'song');
    assert.equal(output.aceService, 'suno');
    assert.deepEqual(output.payload, result);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.acedata.cloud/suno/timing');
    assert.deepEqual(JSON.parse(requests[0].options.body), { audio_id: 'song-1' });
    assert.equal(requests[0].options.redirect, 'error');
    assert.ok(!JSON.stringify(output).includes('fixture-token'));
  });
}

test('rejects a missing timing ID without a request', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch');
  const output = await observe('timing', 'errors', { payload: {} });
  assert.match(output.error.message, /audio ID/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('does not retry or expose response content when timing fails', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private timing', { status: 429 }));
  const output = await observe('timing', 'errors', { payload: 'song-1' });
  assert.match(output.error.message, /HTTP 429/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private timing'));
});

test('uploads an audio URL and preserves the returned audio ID and response', async t => {
  await load();
  const result = { success: true, task_id: id, data: { audio_id: 'uploaded-1', duration: 14.5 } };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { requests.push({ url, options }); return Response.json(result); });
  const output = await observe('upload', 'upload-result', { topic: 'reference', payload: ' https://example.test/song.mp3?signature=fixture ' });
  assert.equal(output.topic, 'reference');
  assert.equal(output.aceService, 'suno');
  assert.deepEqual(output.payload, result);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://api.acedata.cloud/suno/upload');
  assert.deepEqual(JSON.parse(requests[0].options.body), { audio_url: 'https://example.test/song.mp3?signature=fixture' });
  assert.equal(requests[0].options.redirect, 'error');
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

test('passes documented upload options and returns the accepted callback task', async t => {
  await load();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { requests.push({ url, options }); return Response.json({ task_id: id }); });
  const payload = { audio_url: 'https://example.test/song.mp3', mode: 'enhanced', name: ' Reference ', persona_id: ' persona-1 ', callback_url: 'https://example.test/callback' };
  const output = await observe('upload', 'upload-result', { payload });
  assert.deepEqual(output.payload, { task_id: id });
  assert.deepEqual(JSON.parse(requests[0].options.body), { ...payload, name: 'Reference', persona_id: 'persona-1' });
  assert.equal(requests.length, 1);
});

for (const payload of ['', {}, { audio_url: 'file:///tmp/song.mp3' }, { audio_url: 'https://user:pass@example.test/song.mp3' },
  { audio_url: 'https://example.test/song.mp3', mode: 'unsupported' },
  { audio_url: 'https://example.test/song.mp3', name: '' },
  { audio_url: 'https://example.test/song.mp3', callback_url: 'not-a-url' }]) {
  test('rejects invalid upload input before sending a request: ' + JSON.stringify(payload), async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch');
    const output = await observe('upload', 'errors', { payload });
    assert.match(output.error.message, /URL|mode|name|request object/i);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

for (const [label, result] of [
  ['failed upload', { success: false, task_id: id }],
  ['missing audio ID', { success: true, task_id: id, data: {} }],
  ['unrequested async response', { task_id: id }]
]) {
  test('reports ' + label + ' without retrying', async t => {
    await load();
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
    const output = await observe('upload', 'errors', { payload: 'https://example.test/song.mp3' });
    assert.match(output.error.message, /audio ID or accepted task/);
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test('reports uncertain upload without exposing private transport details or retrying', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private upload detail'); });
  const output = await observe('upload', 'errors', { payload: 'https://example.test/song.mp3' });
  assert.match(output.error.message, /application history before retrying/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('private upload detail'));
});

test('submits one asynchronous request then looks up the accepted Suno task', async t => {
  await load();
  const body = { action: 'generate', model: 'chirp-v6', prompt: 'A piano instrumental' };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return Response.json(requests.length === 1 ? { success: true, task_id: id } : completed);
  });
  const accepted = await observe('generate', 'accepted', { topic: 'song', payload: body });
  assert.equal(accepted.payload, id);
  assert.equal(accepted.aceService, 'suno');
  const output = await observe('task', 'tracks', accepted);
  assert.equal(output.topic, 'song');
  assert.deepEqual(output.payload, { id, state: 'complete', tracks: [
    { id: song.id, title: song.title, url: audio, state: 'succeeded', duration: song.duration }
  ] });
  assert.deepEqual(output.sunoResponse, completed.response);
  assert.deepEqual(requests.map(({ url, options }) => [url, JSON.parse(options.body)]), [
    ['https://api.acedata.cloud/suno/audios', { ...body, async: true }],
    ['https://api.acedata.cloud/suno/tasks', { action: 'retrieve', id }]
  ]);
  for (const { options } of requests) {
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
  }
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});

for (const [kind, data] of [
  ['MP3', [{ file_url: 'https://example.test/audio.mp3' }]],
  ['WAV', [{ file_url: 'https://example.test/audio.wav' }]],
  ['MIDI', [{ state: 'complete', instruments: [{ name: 'Piano', notes: [{ pitch: 60, start: 0, end: 1, velocity: 0.8 }] }] }]],
  ['lyrics', [{ title: 'Fixture', text: 'Synthetic chorus', status: 'complete' }]],
  ['MP4', { video_url: 'https://example.test/video.mp4' }]
]) {
  test('preserves the full ' + kind + ' response from a finished task', async t => {
    await load();
    const response = { success: true, task_id: id, data };
    t.mock.method(globalThis, 'fetch', async () => Response.json({ id, finished_at: 1700000000, response }));
    const output = await observe('task', 'progress', { topic: 'result', payload: id });
    assert.equal(output.topic, 'result');
    assert.deepEqual(output.payload, { id, state: 'complete', tracks: [] });
    assert.deepEqual(output.sunoResponse, response);
  });
}

test('routes a finished legacy audio task without item states to completed tracks', async t => {
  await load();
  const response = { success: true, task_id: id, data: [{ id: 'song-1', audio_url: audio }] };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id, finished_at: 1700000000, response }));
  const output = await observe('task', 'tracks', { payload: id });
  assert.equal(output.payload.state, 'complete');
  assert.equal(output.payload.tracks[0].url, audio);
  assert.deepEqual(output.sunoResponse, response);
});

test('does not promote a pending item or explicit pending state to complete', async t => {
  await load();
  const responses = [
    { id, finished_at: 1700000000, response: { success: true, task_id: id, state: 'pending', data: [song] } },
    { id, finished_at: 1700000000, response: { success: true, task_id: id, data: [song, { state: 'pending' }] } }
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  for (let i = 0; i < 2; i++) {
    const output = await observe('task', 'progress', { payload: id });
    assert.equal(output.payload.state, 'pending');
    assert.equal(output.payload.tracks[0].url, audio);
  }
});

test('clears a stale endpoint response while a task has no response', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id }));
  const output = await observe('task', 'progress', { payload: id, sunoResponse: { data: 'old' } });
  assert.equal(output.payload.state, 'pending');
  assert.equal(output.sunoResponse, null);
});

test('sends an available preview to progress while the task is pending', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id, response: { success: true, task_id: id, state: 'pending', data: [song, { state: 'pending' }] }
  }));
  const output = await observe('task', 'progress', { payload: id });
  assert.equal(output.payload.state, 'pending');
  assert.equal(output.payload.tracks[0].url, audio);
});

test('routes a completed task without a usable HTTPS track to the second port', async t => {
  await load();
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id, response: { success: true, task_id: id, state: 'complete', data: [{ audio_url: 'https://a:b@example.org/song' }] }
  }));
  const output = await observe('task', 'progress', { payload: id });
  assert.deepEqual(output.payload, { id, state: 'complete', tracks: [] });
});

for (const [label, fixture, expected] of [
  ['missing task', {}, /No matching Suno task/],
  ['task identity mismatch', { id, response: { task_id: 'other-task' } }, /does not match/],
  ['failed task', { id, response: { task_id: id, success: false } }, /did not complete successfully/]
]) {
  test(label + ' reaches Catch', async t => {
    await load();
    t.mock.method(globalThis, 'fetch', async () => Response.json(fixture));
    const output = await observe('task', 'errors', { payload: id });
    assert.match(output.error.message, expected);
  });
}

test('rejects a task for another provider before making a request', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch');
  const output = await observe('task', 'errors', { payload: id, aceService: 'acemusic' });
  assert.match(output.error.message, /created by Suno/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('rejects a missing credential before making a request', async t => {
  await load('');
  const fetch = t.mock.method(globalThis, 'fetch');
  const output = await observe('generate', 'errors', { payload: { prompt: 'A song' } });
  assert.match(output.error.message, /application token/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('reports rate limits without automatically resubmitting a billable request', async t => {
  await load();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  const output = await observe('generate', 'errors', { payload: { prompt: 'A song' } });
  assert.match(output.error.message, /HTTP 429/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(!JSON.stringify(output).includes('fixture-token'));
});
