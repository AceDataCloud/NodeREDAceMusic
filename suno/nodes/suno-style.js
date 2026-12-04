'use strict';

const { inputHandler, post } = require('../lib/suno');

module.exports = function register(RED) {
  function Style(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? msg.payload : msg.payload?.prompt;
      const prompt = typeof input === 'string' ? input.trim() : '';
      if (!prompt) throw new Error('Set msg.payload to a Suno style prompt.');

      let result;
      try {
        result = await post('style', { prompt }, token, 120000);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno style request. Check application history before retrying.');
      }
      if (result?.success !== true || result.error || typeof result.data?.upsampled_tags !== 'string' ||
          !result.data.upsampled_tags.trim()) {
        const taskId = typeof result?.task_id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(result.task_id)
          ? result.task_id : '';
        throw new Error('Suno did not return an optimized style. Check ' +
          (taskId ? 'task ' + taskId : 'application history') + ' before retrying.');
      }
      msg.payload = result;
      msg.aceService = 'suno';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-style', Style);
};
