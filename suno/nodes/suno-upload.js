'use strict';

const { inputHandler, post } = require('../lib/suno');

function webUrl(value, field) {
  if (typeof value !== 'string' || !URL.canParse(value.trim())) throw new Error('Enter a valid ' + field + '.');
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter an HTTP or HTTPS ' + field + ' without embedded credentials.');
  }
  return value.trim();
}

module.exports = function register(RED) {
  function Upload(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? { audio_url: msg.payload } : msg.payload;
      if (Object.prototype.toString.call(input) !== '[object Object]') {
        throw new Error('Set msg.payload to an audio URL or upload request object.');
      }
      const body = { audio_url: webUrl(input.audio_url, 'audio URL') };
      if (input.mode != null) {
        if (!['standard', 'enhanced'].includes(input.mode)) throw new Error('Choose standard or enhanced upload mode.');
        body.mode = input.mode;
      }
      if (input.name != null) {
        if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 100) {
          throw new Error('Enter an upload name of 1–100 characters.');
        }
        body.name = input.name.trim();
      }
      if (input.persona_id != null) {
        if (typeof input.persona_id !== 'string' || !input.persona_id.trim()) throw new Error('Enter a persona ID.');
        body.persona_id = input.persona_id.trim();
      }
      if (input.callback_url != null) body.callback_url = webUrl(input.callback_url, 'callback URL');

      let result;
      try {
        result = await post('upload', body, token, 120000);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno upload request. Check application history before retrying.');
      }
      const hasAudio = result?.success === true && typeof result.data?.audio_id === 'string' && result.data.audio_id.trim();
      const accepted = body.callback_url && result?.success !== false &&
        typeof result?.task_id === 'string' && result.task_id.trim();
      if (!hasAudio && !accepted) {
        throw new Error('Suno did not return an audio ID or accepted task. Check application history before retrying.');
      }
      msg.payload = result;
      msg.aceService = 'suno';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-upload', Upload);
};
