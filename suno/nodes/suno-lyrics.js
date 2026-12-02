'use strict';

const { inputHandler, post } = require('../lib/suno');

module.exports = function register(RED) {
  function Lyrics(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? { prompt: msg.payload } : msg.payload;
      if (Object.prototype.toString.call(input) !== '[object Object]') {
        throw new Error('Set msg.payload to a lyric prompt or request object.');
      }
      const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
      const model = input.model == null ? 'default' : input.model;
      if (!prompt) throw new Error('Enter a lyric prompt.');
      if (model !== 'default' && model !== 'remi-v1') throw new Error('Choose the default or remi-v1 lyric model.');

      let result;
      try {
        result = await post('lyrics', { prompt, model }, token, 120000);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno lyric request. Check application history before retrying.');
      }
      if (result?.success !== true || !Array.isArray(result.data) || !result.data.length) {
        const taskId = typeof result?.task_id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(result.task_id)
          ? result.task_id : '';
        throw new Error('Suno did not return lyric candidates. Check ' +
          (taskId ? 'task ' + taskId : 'application history') + ' before retrying.');
      }
      msg.payload = result;
      msg.aceService = 'suno';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-lyrics', Lyrics);
};
