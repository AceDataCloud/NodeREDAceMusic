'use strict';

const { inputHandler, post, taskResult } = require('../lib/digitalhuman');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Digital Human task ID.');
      if (msg.aceService && msg.aceService !== 'digitalhuman') throw new Error('Select a task created by Digital Human.');
      msg.payload = taskResult(await post('tasks', { task_id: id }, token), id);
      msg.aceService = 'digitalhuman';
      send(msg.payload.state === 'succeeded' ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-digitalhuman-task', Task);
};
