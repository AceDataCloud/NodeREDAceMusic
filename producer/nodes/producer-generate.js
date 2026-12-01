'use strict';

const { generationRequest, inputHandler, isText, post } = require('../lib/producer');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const result = await post('audios', generationRequest(msg.payload), token);
      if (result?.success === false || result?.error || !isText(result?.task_id)) {
        throw new Error('Producer did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = result.task_id;
      msg.aceService = 'producer';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-producer-generate', Generate);
};
