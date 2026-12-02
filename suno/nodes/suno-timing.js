'use strict';

const { inputHandler, post } = require('../lib/suno');

module.exports = function register(RED) {
  function Timing(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? msg.payload : msg.payload?.audio_id;
      const audioId = typeof input === 'string' ? input.trim() : '';
      if (!audioId) throw new Error('Set msg.payload to an existing Suno audio ID.');

      let result;
      try {
        result = await post('timing', { audio_id: audioId }, token, 120000);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno timing request. Check application history before retrying.');
      }
      if (result?.success !== true || !result.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
        throw new Error('Suno did not return timing data. Check application history before retrying.');
      }
      msg.payload = result;
      msg.aceService = 'suno';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-timing', Timing);
};
