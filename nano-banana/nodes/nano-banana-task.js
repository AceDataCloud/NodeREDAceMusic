'use strict';

const { inputHandler, post, taskResult } = require('../lib/nano-banana');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Nano Banana task ID.');
      if (msg.aceService && msg.aceService !== 'nano-banana') throw new Error('Select a task created by Nano Banana.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'nano-banana';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-nano-banana-task', Task);
};
