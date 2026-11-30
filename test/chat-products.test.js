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
const contents = [{ role: 'user', parts: [{ text: 'Fixture input' }] }];
const providers = [
  {
    name: 'openai-chat', service: 'openai', operation: 'completions', path: '/openai/chat/completions',
    input: { model: 'gpt-4.1-mini', messages },
    body: { model: 'gpt-4.1-mini', messages, stream: false },
    reply: { choices: [{ message: { role: 'assistant', content: 'OpenAI reply' } }], usage: { total_tokens: 8 } },
    invalid: { model: 'gpt-4o-image', messages },
    invalidMessage: /published OpenAI chat model/
  },
  {
    name: 'claude', service: 'claude', operation: 'messages', path: '/v1/messages',
    input: { model: 'claude-sonnet-4-6', messages, max_tokens: 256 },
    body: { model: 'claude-sonnet-4-6', messages, max_tokens: 256, stream: false },
    reply: { type: 'message', content: [{ type: 'text', text: 'Claude reply' }], usage: { output_tokens: 4 } },
    invalid: { model: 'claude-sonnet-4-6', messages, max_tokens: 0 },
    invalidMessage: /positive integer max_tokens/
  },
  {
    name: 'gemini', service: 'gemini', operation: 'generate-content', path: '/v1/models/gemini-3.5-flash:generateContent',
    input: { model: 'gemini-3.5-flash', contents, generationConfig: { maxOutputTokens: 1024 } },
    body: { contents, generationConfig: { maxOutputTokens: 1024 } },
    reply: { candidates: [{ content: { role: 'model', parts: [{ text: 'Gemini reply' }] } }], usageMetadata: { totalTokenCount: 8 } },
    invalid: { model: 'gemini-3.5-flash?key=fixture', contents },
    invalidMessage: /published Gemini chat model/
  }
];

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
    request.mock.mockImplementationOnce(async () => Response.json({ unexpected: 'fixture-private' }), 3);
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

test('Gemini preserves a prompt safety block and refuses image-generation inputs', async t => {
  const provider = providers[2];
  await load(provider);
  const reply = { promptFeedback: { blockReason: 'SAFETY' } };
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(reply));
  assert.deepEqual((await receive('result', provider.input)).payload, reply);
  assert.match((await receive('errors', { ...provider.input, model: 'gemini-3.1-flash-image' })).error.message, /published Gemini chat model/);
  assert.match((await receive('errors', { ...provider.input, generationConfig: { responseModalities: ['IMAGE'] } })).error.message, /text reply request/);
  assert.equal(request.mock.callCount(), 1);
});
