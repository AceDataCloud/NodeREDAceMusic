'use strict';

const { inputHandler, post } = require('../lib/suno');

module.exports = function register(RED) {
  function Vox(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = msg.payload;
      if (Object.prototype.toString.call(input) !== '[object Object]') {
        throw new Error('Set msg.payload to a Suno vocal extraction request object.');
      }
      const audioId = typeof input.audio_id === 'string' ? input.audio_id.trim() : '';
      if (!audioId) throw new Error('Enter an existing Suno audio_id.');
      const { vocal_start: start, vocal_end: end } = input;
      if (typeof start !== 'number' || !Number.isFinite(start) || start < 0 ||
          typeof end !== 'number' || !Number.isFinite(end) || end <= start || end - start >= 30) {
        throw new Error('Enter a non-negative vocal range shorter than 30 seconds, with end after start.');
      }
      const body = { audio_id: audioId, vocal_start: start, vocal_end: end, async: true };
      if (input.callback_url != null) {
        if (typeof input.callback_url !== 'string' || !URL.canParse(input.callback_url.trim())) {
          throw new Error('Enter a valid HTTP or HTTPS callback URL.');
        }
        const url = new URL(input.callback_url.trim());
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
          throw new Error('Enter an HTTP or HTTPS callback URL without embedded credentials.');
        }
        body.callback_url = input.callback_url.trim();
      }

      let result;
      try {
        result = await post('vox', body, token);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno vocal request. Check application history before retrying.');
      }
      const taskId = typeof result?.task_id === 'string' ? result.task_id.trim() : '';
      if (result?.success === false || result?.error || !taskId || taskId.length > 128) {
        throw new Error('Suno did not return a task ID. Check application history before resubmitting.');
      }
      msg.payload = taskId;
      msg.aceService = 'suno';
      msg.sunoOperation = 'vox';
      msg.sunoTraceId = typeof result.trace_id === 'string' ? result.trace_id : '';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-vox', Vox);
};
