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
  {
    name: 'kimi', service: 'kimi', operation: 'completions', path: '/kimi/chat/completions',
    input: { model: 'kimi-k3', messages },
    body: { model: 'kimi-k3', messages, stream: false },
    reply: { choices: [{ message: { role: 'assistant', tool_calls: [{ id: 'tool-call-1' }] } }], usage: { total_tokens: 8 } },
    invalid: { model: 'deepseek-v4-flash', messages },
    invalidMessage: /published Kimi Chat model/
  },
  {
    name: 'deepseek', service: 'deepseek', operation: 'completions', path: '/deepseek/chat/completions',
    input: { model: 'deepseek-v4-flash', messages },
    body: { model: 'deepseek-v4-flash', messages, stream: false },
    reply: { choices: [{ message: { role: 'assistant', content: 'DeepSeek answer', reasoning_content: 'Fixture reasoning' } }], usage: { total_tokens: 12 } },
    invalid: { model: 'kimi-k3', messages },
    invalidMessage: /published DeepSeek Chat model/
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

const aceChat = { name: 'aichat', operation: 'conversation' };
const id = 'fixture-original-conversation';
const model = 'gpt-4.1-mini';
const question = 'Tell me one sentence about rainbows.';
const unattendedPolicy = { allowed_skills: [], allowed_mcp_servers: [] };
const chatBody = { action: 'chat', model, question, stateful: true, unattended_policy: unattendedPolicy };

test('Ace Chat starts, continues, and retrieves the same original conversation', async t => {
  await load(aceChat);
  const usage = { total_tokens: 8 };
  const saved = [{ role: 'user', content: question }, { role: 'assistant', content: 'Answer one' }];
  const replies = [
    { id, answer: 'Answer one', terminal_reason: 'completed', usage },
    { id, answer: 'Shorter answer', terminal_reason: 'completed', usage },
    { id, model, title: 'Rainbow', messages: saved, user_id: 'fixture-private' }
  ];
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift()));
  const start = await receive('result', { model, question, async: true, allowed_skills: ['ignored'], callback_url: 'https://example.test/ignored' });
  assert.deepEqual(start.payload, { id, answer: 'Answer one', usage });
  assert.equal(start.aceConversationId, id);
  assert.equal(start.aceService, 'aichat');
  const continued = await receive('result', { id: start.aceConversationId, model, question: 'Make that simpler.' });
  assert.deepEqual(continued.payload, { id, answer: 'Shorter answer', usage });
  const retrieved = await receive('result', { action: 'retrieve', id: continued.aceConversationId });
  assert.deepEqual(retrieved.payload, { id, model, title: 'Rainbow', messages: saved });
  assert.doesNotMatch(JSON.stringify(retrieved), /fixture-private|fixture-token/);
  const bodies = request.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(url, 'https://api.acedata.cloud/aichat2/conversations');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.headers.Accept, 'application/json');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    return JSON.parse(options.body);
  });
  assert.deepEqual(bodies, [chatBody, { ...chatBody, id, question: 'Make that simpler.' }, { action: 'retrieve', id }]);
});

test('Ace Chat rejects delete, sharing, and missing original IDs before fetching', async t => {
  await load(aceChat);
  const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'));
  for (const action of ['delete', 'share', 'update', 'retrieve_batch']) {
    assert.match((await receive('errors', { action, id })).error.message, /chat or retrieve/);
  }
  assert.match((await receive('errors', { action: 'retrieve' })).error.message, /original Ace Chat conversation ID/);
  assert.match((await receive('errors', { model })).error.message, /text question/);
  assert.equal(request.mock.callCount(), 0);
});

test('Ace Chat preserves the original ID on a nonterminal or failed turn', async t => {
  await load(aceChat);
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ id, answer: 'partial', terminal_reason: 'max_turns' }));
  const failed = await receive('errors', { id, model, question });
  assert.match(failed.error.message, /did not complete the turn/);
  assert.equal(failed.aceConversationId, id);
  assert.equal(request.mock.callCount(), 1);
});

test('Ace Chat routes mismatched responses and bad saved messages to Catch', async t => {
  await load(aceChat);
  const responses = [{ id: 'different-id', messages: [] }, { id, messages: null }];
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  const input = { action: 'retrieve', id };
  assert.match((await receive('errors', input)).error.message, /does not match/);
  assert.match((await receive('errors', input)).error.message, /did not return the saved messages/);
  assert.equal(request.mock.callCount(), 2);
});

test('Ace Chat surfaces HTTP failures without retrying or leaking returned error text', async t => {
  await load(aceChat);
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'fixture-private' }, { status: 403 }));
  const failed = await receive('errors', { action: 'retrieve', id });
  assert.match(failed.error.message, /HTTP 403/);
  assert.doesNotMatch(failed.error.message, /fixture-private|fixture-token/);
  assert.equal(request.mock.callCount(), 1);
});
