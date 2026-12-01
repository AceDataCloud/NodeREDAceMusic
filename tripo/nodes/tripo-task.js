'use strict';

const { inputHandler, post, taskResult } = require('../lib/tripo');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Tripo 3D task ID.');
      if (msg.aceService && msg.aceService !== 'tripo') throw new Error('Select a task created by Tripo 3D.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'tripo';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-tripo-task', Task);
};
