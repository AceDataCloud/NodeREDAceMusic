'use strict';

const { inputHandler, isHttps, isText, post } = require('../lib/producer');

const operations = {
  upload: { input: 'audio_url', validInput: isHttps, output: 'audio_id', validOutput: isText },
  lyrics: { input: 'prompt', validInput: isText, output: 'text', validOutput: isText },
  wav: { input: 'audio_id', validInput: isText, output: 'file_url', validOutput: isHttps },
  videos: { input: 'audio_id', validInput: isText, output: 'video_url', validOutput: isHttps }
};

module.exports = function register(RED) {
  function Assets(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      if (!Object.hasOwn(operations, config.operation)) throw new Error('Select a Producer assets operation.');
      const { input, validInput, output, validOutput } = operations[config.operation];
      if (!validInput(msg.payload?.[input])) throw new Error('Set a valid ' + input + ' for Producer.');
      const result = await post(config.operation, { [input]: msg.payload[input] }, token);
      const data = result?.data;
      const entries = Array.isArray(data) ? data : [data];
      if (result?.success === false || result?.error || !entries.some(entry => validOutput(entry?.[output]))) {
        throw new Error('Producer did not return a usable ' + output + '.');
      }
      msg.payload = data;
      msg.aceService = 'producer';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-producer-assets', Assets);
};
