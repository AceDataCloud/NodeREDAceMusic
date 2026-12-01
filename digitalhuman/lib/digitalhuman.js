'use strict';

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Digital Human.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/digital-human/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Digital Human returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Digital Human did not return valid JSON.');
  }
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function isWebUrl(value, httpsOnly = false) {
  if (!isText(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:'));
}

function generationRequest(payload) {
  if (!isObject(payload)) throw new Error('Set msg.payload to a Digital Human video request.');
  const { image_url: image, video_url: video, audio_url: audio, text, voice_id: voice } = payload;
  const validSource = (isWebUrl(image, true) && video == null) || (isWebUrl(video, true) && image == null);
  const validAudio = (isWebUrl(audio, true) && text == null && voice == null) || (audio == null && isText(text) && isText(voice));
  if (!validSource || !validAudio) {
    throw new Error('Provide one HTTPS source image or video, and HTTPS audio or text plus an authorized voice_id.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (!isObject(record)) throw new Error('Digital Human did not return a task record.');
  if (!Object.keys(record).length) return { id, state: 'pending', result: null };
  if (record.task_id !== id || record.voice_id != null) {
    throw new Error('The task does not match the requested Digital Human video.');
  }
  const state = String(record.state ?? '').toLowerCase();
  if (record.success === false || record.error || ['fail', 'failed', 'canceled', 'cancelled', 'error'].includes(state)) {
    throw new Error('Digital Human video generation failed. Check application history.');
  }
  if (state !== 'succeed') return { id, state: 'pending', result: null };
  if (!isWebUrl(record.video_url, true)) throw new Error('The completed Digital Human task did not return an HTTPS video.');
  return { id, state: 'succeeded', result: { video_url: record.video_url } };
}

module.exports = { generationRequest, inputHandler, post, taskResult };
