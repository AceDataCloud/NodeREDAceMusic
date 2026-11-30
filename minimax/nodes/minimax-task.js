'use strict';

const { inputHandler, post, taskResult } = require('../lib/minimax');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing MiniMax H3 task ID.');
      if (msg.aceService && msg.aceService !== 'minimax') throw new Error('Select a task created by MiniMax H3.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'minimax';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-minimax-task', Task);
};
