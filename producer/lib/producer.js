'use strict';

const actions = new Set([
  'generate', 'cover', 'extend', 'variation', 'swap_vocals', 'swap_instrumentals', 'replace_section', 'stems'
]);
const succeeded = new Set(['complete', 'completed', 'succeeded', 'success']);
const pending = new Set(['pending', 'queued', 'processing', 'running']);
const failed = new Set(['failed', 'failure', 'error', 'canceled', 'cancelled']);
const mediaFields = ['audio_url', 'video_url', 'stems_url'];

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Producer.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(operation, body, token) {
  const response = await fetch('https://api.acedata.cloud/producer/' + operation, {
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
  if (!response.ok) throw new Error('Producer returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Producer did not return valid JSON.');
  }
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttps(value) {
  if (!isText(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password;
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !actions.has(payload.action)) {
    throw new Error('Set msg.payload to a Producer Audios request with a supported action.');
  }
  if (payload.action === 'generate') {
    if (payload.custom === true) {
      if (payload.instrumental !== true && !isText(payload.lyric)) {
        throw new Error('Set lyrics or enable instrumental for custom Producer generation.');
      }
    } else if (!isText(payload.prompt)) {
      throw new Error('Set a prompt for Producer generation.');
    }
  } else if (!isText(payload.audio_id)) {
    throw new Error('Set the original Producer audio ID for editing or stems.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (Object.prototype.toString.call(record) !== '[object Object]' || !Object.keys(record).length) {
    throw new Error('No matching Producer task was found.');
  }
  const { response } = record;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || '').toLowerCase();
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (record.error || response?.error || failed.has(state) || (finished && response?.success === false)) {
    throw new Error('The Producer task failed. Check the original task in application history.');
  }
  if (!finished || pending.has(state)) return { id, state: 'pending', tracks: [] };
  const data = Array.isArray(response?.data) ? response.data : [];
  const tracks = [];
  for (const track of data) {
    if (track?.state && !succeeded.has(String(track.state).toLowerCase())) continue;
    const media = Object.fromEntries(mediaFields.filter(field => isHttps(track?.[field])).map(field => [field, track[field]]));
    if (!Object.keys(media).length) continue;
    for (const field of ['id', 'title', 'model']) {
      if (isText(track[field])) media[field] = track[field];
    }
    tracks.push(media);
  }
  if (!tracks.length) throw new Error('The completed Producer task has no usable HTTPS media.');
  return { id, state: 'succeeded', tracks };
}

module.exports = { generationRequest, inputHandler, isHttps, isText, post, taskResult };
