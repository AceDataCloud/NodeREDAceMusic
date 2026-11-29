'use strict';

function songRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]') {
    throw new Error('Provide an ACE Music generation request object in msg.payload.');
  }
  if (payload.action != null && payload.action !== 'generate') {
    throw new Error('Use the generate action with this node.');
  }
  if (payload.custom != null && typeof payload.custom !== 'boolean') {
    throw new Error('Set custom to true for supplied lyrics or false for an idea.');
  }
  const required = payload.custom === true ? ['lyric', 'style', 'title'] : ['prompt'];
  for (const field of required) {
    if (typeof payload[field] !== 'string' || !payload[field].trim()) {
      throw new Error('Set a non-empty ' + field + ' in the generation request.');
    }
  }
  return { ...payload, action: 'generate', async: true };
}

module.exports = function register(RED) {
  function AceMusicGenerate(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const body = songRequest(msg.payload);
        const token = this.credentials?.token?.trim();
        if (!token) throw new Error('Configure an ACE Music application token in the node.');
        const response = await fetch('https://api.acedata.cloud/acemusic/audios', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (!response.ok) throw new Error('ACE Music generation returned HTTP ' + response.status + '.');
        const result = await response.json();
        if (result?.success === false || typeof result?.task_id !== 'string' || !result.task_id.trim()) {
          throw new Error('ACE Music did not return a task ID. Check application history before resubmitting.');
        }
        msg.payload = result.task_id;
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('ace-music-generate', AceMusicGenerate, {
    credentials: { token: { type: 'password' } }
  });
};
