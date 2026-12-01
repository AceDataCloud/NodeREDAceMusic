'use strict';

const { inputHandler, isText, post, taskResult } = require('../lib/producer');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      if (!isText(msg.payload)) throw new Error('Set msg.payload to an existing Producer task ID.');
      if (msg.aceService && msg.aceService !== 'producer') throw new Error('Select a task created by Producer.');
      const id = msg.payload.trim();
      msg.payload = taskResult(await post('tasks', { action: 'retrieve', id }, token), id);
      msg.aceService = 'producer';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-producer-task', Task);
};
