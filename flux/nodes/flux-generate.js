'use strict';

const { inputHandler, post, generationRequest } = require('../lib/flux');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const operation = config.operation || 'images';
      const response = await post(operation, generationRequest(msg.payload, operation), token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('Flux did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'flux';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-flux-generate', Generate);
};
