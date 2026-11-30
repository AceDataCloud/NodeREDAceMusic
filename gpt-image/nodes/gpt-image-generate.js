'use strict';

const { inputHandler, post, generationRequest } = require('../lib/gpt-image');

module.exports = function register(RED) {
  function Generate(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const editing = config.operation === 'edit';
      const path = editing ? 'images/edits' : 'images/generations';
      const response = await post(path, generationRequest(msg.payload, editing), token);
      if (response?.success === false || response?.error || typeof response?.task_id !== 'string' || !response.task_id.trim()) {
        throw new Error('GPT Image did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = response.task_id;
      msg.aceService = 'openai';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-gpt-image-generate', Generate);
};
