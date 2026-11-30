'use strict';

module.exports = function register(RED) {
  function Chat(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Gemini Generate Content.');
        const payload = msg.payload;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error('Set msg.payload to a request object.');
        }
        const { model, stream, ...body } = payload;
        if (typeof model !== 'string' || !/^gemini-[a-z0-9][a-z0-9.-]*$/.test(model) || /(?:^|-)image(?:-|$)/.test(model)) {
          throw new Error('Set msg.payload.model to a published Gemini chat model.');
        }
        if (!Array.isArray(body.contents) || body.contents.length === 0) {
          throw new Error('Set msg.payload.contents to a nonempty array.');
        }
        const modalities = body.generationConfig?.responseModalities;
        if (stream !== undefined || (modalities !== undefined &&
          (!Array.isArray(modalities) || modalities.some(modality => modality !== 'TEXT')))) {
          throw new Error('This node accepts a non-streaming Gemini text reply request.');
        }
        const endpoint = 'https://api.acedata.cloud/v1/models/' + model + ':generateContent';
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
          throw new Error('Gemini Generate Content request failed or timed out.');
        }
        if (!response.ok) throw new Error('Gemini Generate Content returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Gemini Generate Content did not return valid JSON.');
        }
        if (!(Array.isArray(result?.candidates) || typeof result?.promptFeedback?.blockReason === 'string')) {
          throw new Error('Gemini Generate Content did not return a Gemini Generate Content response.');
        }
        msg.payload = result;
        msg.aceService = 'gemini';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-gemini-generate-content', Chat);
};
