'use strict';

module.exports = function register(RED) {
  function Chat(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to OpenAI Chat.');
        const payload = msg.payload;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error('Set msg.payload to a request object.');
        }
        const { model, messages, stream } = payload;
        if (typeof model !== 'string' || !/^(?:gpt-(?:[0-9][a-z0-9.:-]*|oss:free)|o[134](?:-[a-z0-9-]+)?)$/.test(model) || /(?:^|-)image(?:-|$)/.test(model)) {
          throw new Error('Set msg.payload.model to a published OpenAI chat model.');
        }
        if (!Array.isArray(messages) || messages.length === 0) {
          throw new Error('Set msg.payload.messages to a nonempty array.');
        }
        if (stream !== undefined && stream !== false) {
          throw new Error('This node accepts a non-streaming request.');
        }
        const body = { ...payload, stream: false };
        const endpoint = 'https://api.acedata.cloud/openai/chat/completions';
        let response;
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(120000),
            headers: {
              Authorization: 'Bearer ' + token,
              Accept: 'application/json',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
          });
        } catch {
          throw new Error('OpenAI Chat request failed or timed out.');
        }
        if (!response.ok) throw new Error('OpenAI Chat returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('OpenAI Chat did not return valid JSON.');
        }
        if (!(Array.isArray(result?.choices))) {
          throw new Error('OpenAI Chat did not return a OpenAI Chat response.');
        }
        msg.payload = result;
        msg.aceService = 'openai';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-openai-chat-completions', Chat);
};
