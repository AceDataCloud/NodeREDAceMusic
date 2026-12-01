'use strict';

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

module.exports = function register(RED) {
  function Chat(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Ace Chat.');
        const payload = msg.payload;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error('Set msg.payload to a request object.');
        }
        const { action = 'chat', id, model, question } = payload;
        if (action !== 'chat' && action !== 'retrieve') {
          throw new Error('Use chat or retrieve for Ace Chat conversations.');
        }
        if ((id !== undefined || action === 'retrieve') && !hasText(id)) {
          throw new Error('Set the original Ace Chat conversation ID.');
        }
        if (action === 'chat' && (!hasText(model) || !hasText(question))) {
          throw new Error('Set a published Ace Chat model and a text question.');
        }
        const body = action === 'retrieve' ? { action, id } : {
          action, id, model, question, stateful: true,
          unattended_policy: { allowed_skills: [], allowed_mcp_servers: [] }
        };
        const endpoint = 'https://api.acedata.cloud/aichat2/conversations';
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
          throw new Error('Ace Chat request failed or timed out.');
        }
        if (!response.ok) throw new Error('Ace Chat returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Ace Chat did not return valid JSON.');
        }
        if (!hasText(result?.id) || result.error) throw new Error('Ace Chat did not return a conversation.');
        if (id !== undefined && result.id !== id) throw new Error('The Ace Chat response ID does not match the requested ID.');
        msg.aceConversationId = result.id;
        if (action === 'retrieve') {
          const { id, title, model, messages } = result;
          if (!Array.isArray(messages)) throw new Error('Ace Chat did not return the saved messages.');
          msg.payload = { id, title, model, messages };
        } else {
          const { id, answer, usage, terminal_reason: terminalReason } = result;
          if (terminalReason && terminalReason !== 'completed' && terminalReason !== 'natural_stop') {
            throw new Error('Ace Chat did not complete the turn. Use the original conversation ID to check its history.');
          }
          if (!hasText(answer)) throw new Error('Ace Chat did not return a text answer.');
          msg.payload = { id, answer, usage };
        }
        msg.aceService = 'aichat';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-aichat-conversation', Chat);
};
