'use strict';

const { inputHandler, post, generationRequest } = require('../lib/midjourney');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const path = config.operation || 'imagine';
      const response = await post(path, generationRequest(path, msg.payload), token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('Midjourney did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'midjourney';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-midjourney-generate', Generate);
};
