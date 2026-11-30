'use strict';

const { inputHandler, post, taskResult } = require('../lib/fish-audio');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Fish Audio task ID.');
      if (msg.aceService && msg.aceService !== 'fish-audio') throw new Error('Select a task created by Fish Audio.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'fish-audio';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-fish-audio-task', Task);
};
