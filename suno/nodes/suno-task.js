'use strict';

const { inputHandler, post, taskResult } = require('../lib/suno');

module.exports = function register(RED) {
  function Task(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const id = typeof msg.payload === 'string' ? msg.payload.trim() : '';
      if (!id) throw new Error('Set msg.payload to an existing Suno task ID.');
      if (msg.aceService && msg.aceService !== 'suno') throw new Error('Select a task created by Suno.');
      const record = await post('tasks', { action: 'retrieve', id }, token);
      const { completed, ...payload } = taskResult(record, id);
      msg.payload = payload;
      // Preserve endpoint-specific output without copying the original request.
      // Reset it on every lookup so an earlier response cannot look current.
      msg.sunoResponse = record.response ?? null;
      msg.aceService = 'suno';
      send(completed && payload.tracks.length ? [msg, null] : [null, msg]);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-task', Task);
};
