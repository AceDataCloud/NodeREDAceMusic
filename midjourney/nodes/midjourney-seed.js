'use strict';

const { inputHandler, post } = require('../lib/midjourney');

module.exports = function register(RED) {
  function Seed(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? msg.payload : msg.payload?.image_id;
      const imageId = typeof input === 'string' ? input.trim() : '';
      if (!imageId) throw new Error('Enter an existing Midjourney image ID.');

      let response;
      try {
        response = await post('seed', { image_id: imageId }, token, 120000);
      } catch (error) {
        if (/^Midjourney returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Midjourney Seed request. Check application history before retrying.');
      }
      const seed = response?.seed;
      if (response?.success === false || response?.error ||
          !((typeof seed === 'string' && seed.trim()) || (Number.isSafeInteger(seed) && seed >= 0))) {
        throw new Error('Midjourney did not return a seed. Check application history before retrying.');
      }
      msg.payload = response;
      msg.aceService = 'midjourney';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-midjourney-seed', Seed);
};
