'use strict';

const { inputHandler, post, generationRequest } = require('../lib/tripo');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const response = await post('generations', generationRequest(msg.payload), token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('Tripo 3D did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'tripo';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-tripo-generate', Generate);
};
