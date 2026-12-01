'use strict';

const { inputHandler, post, generationRequest } = require('../lib/webextrator');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const { operation, body } = generationRequest(msg.payload);
      const response = await post(operation, body, token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('WebExtrator did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'webextrator';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-webextrator-generate', Generate);
};
