'use strict';

const { inputHandler, post } = require('../lib/midjourney');

module.exports = function register(RED) {
  function Describe(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? msg.payload : msg.payload?.image_url;
      const imageUrl = typeof input === 'string' ? input.trim() : '';
      if (!URL.canParse(imageUrl)) throw new Error('Enter an HTTP or HTTPS image URL.');
      const url = new URL(imageUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        throw new Error('Enter an HTTP or HTTPS image URL without embedded credentials.');
      }

      let response;
      try {
        response = await post('describe', { image_url: imageUrl }, token, 120000);
      } catch (error) {
        if (/^Midjourney returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Midjourney Describe request. Check application history before retrying.');
      }
      if (response?.success === false || response?.error || !Array.isArray(response?.descriptions) ||
          !response.descriptions.length ||
          !response.descriptions.every(item => typeof item === 'string' && item.trim())) {
        throw new Error('Midjourney did not return image descriptions. Check application history before retrying.');
      }
      msg.payload = response;
      msg.aceService = 'midjourney';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-midjourney-describe', Describe);
};
