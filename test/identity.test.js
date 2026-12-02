'use strict';

const { after, afterEach, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const helper = require('node-red-node-test-helper');

helper.init(require.resolve('node-red'));
before(() => helper.startServer());
after(() => helper.stopServer());
afterEach(() => helper.unload());

const token = 'synthetic-identity-token';
const image = 'https://media.example.test/synthetic-id.png';
const name = 'SYNTHETIC_NAME';
const id = 'SYNTHETIC_ID';
const bank = 'SYNTHETIC_BANK';
const phone = 'SYNTHETIC_PHONE';
const cases = [
  ['bankcard/check-1e', { bank_card: bank }],
  ['bankcard/check-2e', { name, bank_card: bank }],
  ['bankcard/check-3e', { name, id_card: id, bank_card: bank, cert_type: 1 }],
  ['bankcard/check-4e', { name, id_card: id, phone, bank_card: bank, cert_type: 2 }],
  ['idcard/check-1e', { image_url: image }],
  ['idcard/check-2e', { name, id_card: id, validity_begin: 'SYNTHETIC_BEGIN', validity_end: 'SYNTHETIC_END' }],
  ['idcard/ocr', { image_url: image }],
  ['idcard/ocr', { name, id_card: id }],
  ['phone/check-1e', { mobile: phone }],
  ['phone/check-2e', { mobile: phone, name }],
  ['phone/check-3e', { phone, name, id_card: id, verify_mode: 'SYNTHETIC_MODE' }]
];

function load(operation, includeDetails = false, credential = token) {
  const modules = ['identity-account', 'identity'].map(role => require('../identity/nodes/' + role));
  return helper.load(modules, [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: 'acedatacloud-identity-account' },
    { id: 'identity', type: 'acedatacloud-identity', z: 'tab', x: 100, y: 80, account: 'account', operation, includeDetails, wires: [['result']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 180, scope: ['identity'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token: credential } });
}

async function observe(target, payload) {
  const output = once(helper.getNode(target), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('identity').receive({ payload, topic: 'SYNTHETIC_OTHER_PII', extra: { private: 'SYNTHETIC_OTHER_PII' } });
  return (await output)[0];
}

for (const [operation, input] of cases) {
  test(`Identity ${operation} sends its documented plaintext fields once`, async t => {
    await load(operation);
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
      result: 'not_match', description: 'fixture business result', name: 'SYNTHETIC_RETURNED_NAME',
      id_card: 'SYNTHETIC_RETURNED_ID', undocumented: 'SYNTHETIC_DIAGNOSTIC'
    }));
    const msg = await observe('result', input);
    assert.deepEqual(msg.payload, { result: 'not_match', description: 'fixture business result' });
    assert.equal(msg.aceService, 'identity');
    assert.equal(msg.identityOperation, operation);
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'https://api.acedata.cloud/identity/' + operation);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.deepEqual(JSON.parse(options.body), input);
    const output = JSON.stringify(msg);
    assert.doesNotMatch(output, /SYNTHETIC_OTHER_PII|SYNTHETIC_RETURNED|SYNTHETIC_DIAGNOSTIC|synthetic-identity-token/);
  });
}

test('ID card details appear only when explicitly selected', async t => {
  await load('idcard/ocr', true);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ result: 'success', name, id_card: id, address: 'SYNTHETIC_ADDRESS', undocumented: 'SYNTHETIC_DIAGNOSTIC' }));
  const msg = await observe('result', { image_url: image });
  assert.deepEqual(msg.payload, { result: 'success', name, id_card: id, address: 'SYNTHETIC_ADDRESS' });
  assert.doesNotMatch(JSON.stringify(msg), /SYNTHETIC_OTHER_PII|SYNTHETIC_DIAGNOSTIC/);
});

test('Identity rejects missing fields, encrypted input, and unsafe image URLs before sending', async t => {
  await load('idcard/ocr');
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected network request'));
  for (const payload of [
    {}, { name }, { id_card: id }, { image_url: 'http://example.test/id.png' },
    { image_url: 'https://person:secret@example.test/id.png' },
    { image_url: image, encryption: [{ iv: 'SYNTHETIC_SECRET' }] }
  ]) {
    const msg = await observe('errors', payload);
    assert.ok(msg.error.message);
    assert.doesNotMatch(JSON.stringify(msg), /SYNTHETIC_(NAME|ID|SECRET|OTHER_PII)|person:secret/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('Identity errors never expose request, upstream diagnostics, or credential to Catch', async t => {
  await load('phone/check-1e');
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('SYNTHETIC_UPSTREAM_SECRET'); });
  for (const status of [400, 401, 403, 429, 500, 504]) {
    fetch.mock.mockImplementationOnce(async () => Response.json({ error: 'SYNTHETIC_UPSTREAM_SECRET' }, { status }));
    const msg = await observe('errors', { mobile: phone });
    assert.match(msg.error.message, new RegExp('HTTP ' + status));
    assert.doesNotMatch(JSON.stringify(msg), /SYNTHETIC_(PHONE|UPSTREAM_SECRET|OTHER_PII)|synthetic-identity-token/);
  }
  const uncertain = await observe('errors', { mobile: phone });
  assert.match(uncertain.error.message, /could not be confirmed/);
  assert.doesNotMatch(JSON.stringify(uncertain), /SYNTHETIC_(PHONE|UPSTREAM_SECRET|OTHER_PII)|synthetic-identity-token/);
  assert.equal(fetch.mock.callCount(), 7);
});

test('Identity sanitizes unexpected input failures and rejects invalid response shapes', async t => {
  await load('phone/check-1e');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ result: null, diagnostic: 'SYNTHETIC_UPSTREAM_SECRET' }));
  const invalid = await observe('errors', { mobile: phone });
  assert.match(invalid.error.message, /invalid result/);
  assert.doesNotMatch(JSON.stringify(invalid), /SYNTHETIC_(PHONE|UPSTREAM_SECRET|OTHER_PII)/);
  assert.equal(fetch.mock.callCount(), 1);
  const payload = new Proxy({}, { ownKeys() { throw new Error('SYNTHETIC_THROWN_PII'); } });
  const unexpected = await observe('errors', payload);
  assert.match(unexpected.error.message, /Identity request failed/);
  assert.doesNotMatch(JSON.stringify(unexpected), /SYNTHETIC_THROWN_PII|SYNTHETIC_OTHER_PII/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('Identity requires a configured credential', async t => {
  await load('phone/check-1e', false, '');
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected network request'));
  const missing = await observe('errors', { mobile: phone });
  assert.match(missing.error.message, /Configure a raw application token/);
  assert.doesNotMatch(JSON.stringify(missing), /SYNTHETIC_PHONE|SYNTHETIC_OTHER_PII/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Identity rejects unknown operations and the unreconciled portrait config', () => {
  const { request } = require('../identity/lib/identity');
  assert.throws(() => request('toString', {}), /supported Identity operation/);
  assert.throws(() => request('idcard/check-1e', { image_url: image, config: '{}' }), /unsupported fields/);
  assert.throws(() => request('bankcard/check-3e', { name, id_card: id, bank_card: bank, cert_type: 1.5 }), /integer/);
});
