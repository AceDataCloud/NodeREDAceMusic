'use strict';

const { inputHandler, post, taskResult } = require('../lib/seedance');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Seedance task ID.');
      if (msg.aceService && msg.aceService !== 'seedance') throw new Error('Select a task created by Seedance.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'seedance';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-seedance-task', Task);
};
