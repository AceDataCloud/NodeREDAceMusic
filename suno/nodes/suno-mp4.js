'use strict';

const { inputHandler, post } = require('../lib/suno');

function isHttpsUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password;
}

module.exports = function register(RED) {
  function Mp4(config) {
    inputHandler(RED, this, config, async (msg, send, token) => {
      const input = typeof msg.payload === 'string' ? msg.payload : msg.payload?.audio_id;
      const audioId = typeof input === 'string' ? input.trim() : '';
      if (!audioId) throw new Error('Set msg.payload to an existing Suno audio ID.');

      let result;
      try {
        result = await post('mp4', { audio_id: audioId }, token, 120000);
      } catch (error) {
        if (/^Suno returned HTTP \d+\.$/.test(error?.message || '')) throw error;
        throw new Error('Could not confirm the Suno MP4 request. Check application history before retrying.');
      }
      if (result?.success !== true || !isHttpsUrl(result.data?.video_url)) {
        const taskId = typeof result?.task_id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(result.task_id)
          ? result.task_id : '';
        throw new Error('Suno did not return an MP4 video URL. Check ' +
          (taskId ? 'task ' + taskId : 'application history') + ' before retrying.');
      }
      msg.payload = result;
      msg.aceService = 'suno';
      msg.sunoExport = 'mp4';
      send(msg);
    });
  }
  RED.nodes.registerType('acedatacloud-suno-mp4', Mp4);
};
