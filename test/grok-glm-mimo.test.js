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
const messages = [{ role: 'user', content: 'Fixture input' }];
const providers = [
  { name: 'grok', model: 'grok-4.7', options: { max_completion_tokens: 512 } },
  { name: 'glm', model: 'glm-5.3', options: { temperature: 0.4 } },
  { name: 'mimo', model: 'mimo-v2.6-flash', options: { thinking: { type: 'disabled' } } }
].map(({ name, model, options }) => ({
  name,
  service: name,
  operation: 'completions',
  path: `/${name}/chat/completions`,
  input: { model, messages, ...options },
  body: { model, messages, ...options, stream: false },
  reply: {
    object: 'chat.completion', model,
    choices: [{ message: { role: 'assistant', content: `${name} reply` } }],
    usage: { total_tokens: 8 }
  },
  invalid: { model: 'other-provider-model', messages },
  invalidMessage: /published .* Chat model/
}));

function load(provider, credential = token) {
  const { name, operation } = provider;
  const prefix = 'acedatacloud-' + name;
  return helper.load([
    require(`../${name}/nodes/${name}-account`),
    require(`../${name}/nodes/${name}-${operation}`)
  ], [
    { id: 'tab', type: 'tab' },
    { id: 'account', type: prefix + '-account' },
    { id: 'chat', type: prefix + '-' + operation, z: 'tab', x: 100, y: 80, account: 'account', wires: [['result']] },
    { id: 'result', type: 'helper', z: 'tab' },
    { id: 'catch', type: 'catch', z: 'tab', x: 100, y: 200, scope: ['chat'], wires: [['errors']] },
    { id: 'errors', type: 'helper', z: 'tab' }
  ], { account: { token: credential } });
}

async function receive(to, payload) {
  const output = once(helper.getNode(to), 'input', { signal: AbortSignal.timeout(3000) });
  helper.getNode('chat').receive({ payload, topic: 'fixture-topic', url: 'https://example.test/other', headers: { Authorization: 'ignore' } });
  return (await output)[0];
}

for (const provider of providers) {
  test(`${provider.name} sends one native request and preserves the provider reply`, async t => {
    await load(provider);
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json(provider.reply));
    const output = await receive('result', provider.input);
    assert.equal(request.mock.callCount(), 1);
    const [url, options] = request.mock.calls[0].arguments;
    assert.equal(url, 'https://api.acedata.cloud' + provider.path);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.deepEqual(JSON.parse(options.body), provider.body);
    assert.deepEqual(output.payload, provider.reply);
    assert.equal(output.topic, 'fixture-topic');
    assert.equal(output.aceService, provider.service);
    assert.doesNotMatch(JSON.stringify(output), /fixture-token/);
  });

  test(`${provider.name} rejects invalid and streaming requests before fetch`, async t => {
    await load(provider);
    const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'));
    assert.match((await receive('errors', provider.invalid)).error.message, provider.invalidMessage);
    assert.match((await receive('errors', { ...provider.input, stream: true })).error.message, /non-streaming/);
    assert.match((await receive('errors', 'invalid')).error.message, /request object/);
    assert.equal(request.mock.callCount(), 0);
  });

  test(`${provider.name} uses Catch for transport, throttling and malformed responses`, async t => {
    await load(provider);
    const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Missing fixture'));
    request.mock.mockImplementationOnce(async () => { throw new Error('fixture-private'); });
    request.mock.mockImplementationOnce(async () => Response.json({ error: 'fixture-private' }, { status: 429 }), 1);
    request.mock.mockImplementationOnce(async () => new Response('invalid json'), 2);
    request.mock.mockImplementationOnce(async () => Response.json({ choices: [], error: 'fixture-private' }), 3);
    for (const message of [/failed or timed out/, /HTTP 429/, /valid JSON/, /did not return a .* response/]) {
      const output = await receive('errors', provider.input);
      assert.match(output.error.message, message);
      assert.doesNotMatch(output.error.message, /fixture-private|fixture-token/);
    }
    assert.equal(request.mock.callCount(), 4);
  });

  test(`${provider.name} requires its account credential`, async t => {
    await load(provider, '');
    const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'));
    assert.match((await receive('errors', provider.input)).error.message, /Configure an application token/);
    assert.equal(request.mock.callCount(), 0);
  });
}
