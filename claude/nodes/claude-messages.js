'use strict';

module.exports = function register(RED) {
  function Chat(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Claude Messages.');
        const payload = msg.payload;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error('Set msg.payload to a request object.');
        }
        const { model, messages, max_tokens: maxTokens, stream } = payload;
        if (typeof model !== 'string' || !/^claude-[a-z0-9][a-z0-9.-]*$/.test(model)) {
          throw new Error('Set msg.payload.model to a published Claude model.');
        }
        if (!Array.isArray(messages) || messages.length === 0 || !Number.isSafeInteger(maxTokens) || maxTokens < 1) {
          throw new Error('Set a nonempty messages array and a positive integer max_tokens.');
        }
        if (stream !== undefined && stream !== false) {
          throw new Error('This node accepts a non-streaming request.');
        }
        const body = { ...payload, stream: false };
        const endpoint = 'https://api.acedata.cloud/v1/messages';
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
          throw new Error('Claude Messages request failed or timed out.');
        }
        if (!response.ok) throw new Error('Claude Messages returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Claude Messages did not return valid JSON.');
        }
        if (!(result?.type === 'message' && Array.isArray(result.content))) {
          throw new Error('Claude Messages did not return a Claude Messages response.');
        }
        msg.payload = result;
        msg.aceService = 'claude';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-claude-messages', Chat);
};
