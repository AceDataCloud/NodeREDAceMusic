'use strict';

const { inputHandler, post } = require('../lib/suno');

module.exports = function register(RED) {
  function Export(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = msg.payload;
      if (Object.prototype.toString.call(input) !== '[object Object]') {
        throw new Error('Set msg.payload to a Suno export request object.');
      }
      const format = typeof input.format === 'string' ? input.format.trim().toLowerCase() : '';
      const audioId = typeof input.audio_id === 'string' ? input.audio_id.trim() : '';
      if (!['mp3', 'wav', 'midi'].includes(format)) throw new Error('Choose the mp3, wav or midi export format.');
      if (!audioId) throw new Error('Enter an existing Suno audio_id.');
      const body = { audio_id: audioId, async: true };
      if (input.callback_url != null) {
        if (typeof input.callback_url !== 'string' || !input.callback_url.trim()) {
          throw new Error('Enter a callback URL as a non-empty string.');
        }
        body.callback_url = input.callback_url.trim();
      }

      let result;
      try {
        result = await post(format, body, token);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno export request. Check application history before retrying.');
      }
      if (result?.success === false || typeof result?.task_id !== 'string' || !result.task_id.trim()) {
        throw new Error('Suno did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = result.task_id.trim();
      msg.aceService = 'suno';
      msg.sunoExport = format;
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-export', Export);
};
