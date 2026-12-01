'use strict';

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Dreamina.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/dreamina/' + path, {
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
  if (!response.ok) throw new Error('Dreamina returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Dreamina did not return valid JSON.');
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
  if (!isObject(payload) || !isWebUrl(payload.image_url) || !isWebUrl(payload.audio_url)) {
    throw new Error('Set msg.payload to a Dreamina request with image_url and audio_url.');
  }
  if (payload.mask_url !== undefined && (!Array.isArray(payload.mask_url) || payload.mask_url.some(url => !isWebUrl(url)))) {
    throw new Error('Set mask_url to an array of HTTP or HTTPS image URLs.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (!isObject(record)) throw new Error('Dreamina did not return a task record.');
  if (!Object.keys(record).length) return { id, state: 'pending', result: null };
  const { response } = record;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const status = String(response?.data?.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || ['failed', 'error', 'canceled', 'cancelled'].includes(status)) {
    throw new Error('The Dreamina task failed. Check the original task in application history.');
  }
  if (status !== 'done') return { id, state: 'pending', result: null };
  const videoUrl = response.data.video_url;
  if (!isWebUrl(videoUrl, true)) throw new Error('The completed Dreamina task has no playable HTTPS video.');
  return { id, state: 'succeeded', result: { video_url: videoUrl } };
}

module.exports = { generationRequest, inputHandler, post, taskResult };
