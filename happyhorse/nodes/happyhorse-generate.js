'use strict';

const { inputHandler, post, videoRequest } = require('../lib/happyhorse');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const result = await post('videos', videoRequest(msg.payload), token);
      if (result?.success === false || typeof result?.task_id !== 'string' || !result.task_id.trim()) {
        throw new Error('HappyHorse did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = result.task_id;
      msg.aceService = 'happyhorse';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-happyhorse-generate', Generate);
};
