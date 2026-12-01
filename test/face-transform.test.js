'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const image = 'https://example.test/fixture-image.png';
const target = 'https://example.test/fixture-target.png';
const callback = 'https://example.test/fixture-callback';
const resultImage = 'https://example.test/fixture-result.png';
const swap = { source_image_url: image, target_image_url: target };
const cases = [
  ['analyze', { image_url: image, mode: 1, need_rotate_detection: 0, face_model_version: 2 },
    { image_url: image, mode: 1, need_rotate_detection: 0, face_model_version: '2.0' },
    { image_width: 2, image_height: 2, face_shape_set: [], face_model_version: '2.0' }],
  ['beautify', { image_url: image, smoothing: 0, whitening: 100 },
    { image_url: image, smoothing: 0, whitening: 100 }, { image_url: resultImage }],
  ['change-age', { image_url: image, age_infos: [{ age: 30 }] },
    { image_url: image, age_infos: [{ age: 30 }] }, { image_url: resultImage }],
  ['change-gender', { image_url: image, gender_infos: [{ gender: 0, face_rect: { x: 0, y: 1, width: 2, height: 3 } }] },
    { image_url: image, gender_infos: [{ gender: 0, face_rect: { x: 0, y: 1, width: 2, height: 3 } }] }, { image_url: resultImage }],
  ['detect-live', { image_url: image, face_model_version: 3 },
    { image_url: image, face_model_version: '3.0' }, { score: 0, face_model_version: '3.0' }],
  ['swap', { ...swap, async: false, timeout: 20 },
    { ...swap, async: false, timeout: 20 }, { image_url: resultImage, image_width: 2, image_height: 2 }],
  ['cartoon', { image_url: image }, { image_url: image }, { image_url: resultImage }]
];

function load(operation, token = 'fixture-token') {
  const roles = ['face-transform-account', 'face-transform'];
  return helper.load(roles.map(role => require('../face-transform/nodes/' + role)), [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: 'acedatacloud-face-transform-account' },
    { id: 'face', type: 'acedatacloud-face-transform', z: 'tab', x: 100, y: 80, account: 'account', operation, wires: [['result'], ['pending']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'pending', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 180, scope: ['face'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token } });
}

async function observe(targetNode, payload) {
  const received = once(helper.getNode(targetNode), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('face').receive({ payload, topic: 'synthetic fixture' });
  return (await received)[0];
}

for (const [operation, input, expected, output] of cases) {
  test(`Face Transform ${operation} uses its exact contract in the runtime`, async t => {
    await load(operation);
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ...output, private_diagnostic: 'hidden fixture' }));
    const message = await observe('result', { ...input, unknown_parameter: 'ignored' });
    assert.deepEqual(message.payload, output);
    assert.equal(message.aceService, 'face-change');
    assert.equal(message.faceStatus, 'completed');
    assert.equal(message.topic, 'synthetic fixture');
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'https://api.acedata.cloud/face/' + operation);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.deepEqual(JSON.parse(options.body), expected);
    assert.ok(!JSON.stringify(message).includes('fixture-token'));
  });
}

test('Face Transform routes one accepted asynchronous swap to the second output', async t => {
  await load('swap');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ task_id: 'original-async-id', trace_id: 'original-trace-id' }));
  const output = await observe('pending', { ...swap, callback_url: callback });
  assert.deepEqual(output.payload, { task_id: 'original-async-id', trace_id: 'original-trace-id' });
  assert.equal(output.faceStatus, 'pending');
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), { ...swap, async: true, callback_url: callback });
});

test('Face Transform sends private access errors, rate limits and uncertain transport to Catch once each', async t => {
  await load('detect-live');
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private upstream diagnostics'); });
  for (const status of [401, 403, 429, 504]) {
    fetch.mock.mockImplementationOnce(async () => Response.json({ error: 'private upstream diagnostics' }, { status }));
    const output = await observe('errors', { image_url: image });
    assert.match(output.error.message, new RegExp('HTTP ' + status));
    assert.ok(!JSON.stringify(output).includes('private upstream diagnostics'));
  }
  const output = await observe('errors', { image_url: image });
  assert.match(output.error.message, /could not be confirmed/);
  assert.ok(!JSON.stringify(output).includes('private upstream diagnostics'));
  assert.equal(fetch.mock.callCount(), 5);
});

test('Face Transform rejects invalid model versions and image addresses before dispatch', async t => {
  await load('detect-live');
  const fetch = t.mock.method(globalThis, 'fetch');
  const model = await observe('errors', { image_url: image, face_model_version: 2 });
  assert.match(model.error.message, /requires face_model_version/);
  const url = await observe('errors', { image_url: 'file:///tmp/fixture' });
  assert.match(url.error.message, /HTTP or HTTPS/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Face Transform gates execution on a configured application credential', async t => {
  await load('analyze', '');
  const fetch = t.mock.method(globalThis, 'fetch');
  const output = await observe('errors', { image_url: image });
  assert.match(output.error.message, /existing Face Transform access/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Face Transform rejects error envelopes and invalid successful result shapes', async t => {
  await load('detect-live');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false, error: 'private fixture diagnostics' }));
  fetch.mock.mockImplementationOnce(async () => Response.json({ score: 'invalid' }));
  const shape = await observe('errors', { image_url: image });
  assert.match(shape.error.message, /no liveness score/);
  const failed = await observe('errors', { image_url: image });
  assert.match(failed.error.message, /did not complete/);
  assert.ok(!JSON.stringify(failed).includes('private fixture diagnostics'));
  assert.equal(fetch.mock.callCount(), 2);
});
