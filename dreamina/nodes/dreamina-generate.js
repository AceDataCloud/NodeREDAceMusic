'use strict';

const { inputHandler, post, generationRequest } = require('../lib/dreamina');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const response = await post('videos', generationRequest(msg.payload), token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('Dreamina did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'dreamina';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-dreamina-generate', Generate);
};
