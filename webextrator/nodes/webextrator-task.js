'use strict';

const { inputHandler, post, taskResult } = require('../lib/webextrator');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing WebExtrator task ID.');
      if (msg.aceService && msg.aceService !== 'webextrator') throw new Error('Select a task created by WebExtrator.');
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'webextrator';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-webextrator-task', Task);
};
