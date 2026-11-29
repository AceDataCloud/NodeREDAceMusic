'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Veo.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/veo/' + path, {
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
  if (!response.ok) throw new Error('Veo returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Veo did not return valid JSON.');
  }
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseUrl(value) {
  if (!isText(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.username || url.password ? null : url;
}

function isHttps(value) {
  return parseUrl(value)?.protocol === 'https:';
}

function taskResult(record, id) {
  if (!record || !Object.keys(record).length) throw new Error('No matching Veo task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The Veo task failed. Check the original task in application history.');
  }
  const clips = Array.isArray(response?.data) ? response.data : [];
  if (clips.length && clips.every(clip => failed.has(clip?.state))) {
    throw new Error('The Veo task failed. Check the original task in application history.');
  }
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(clips) };
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.action)) {
    throw new Error('Set msg.payload to a Veo video request object with an action.');
  }
  return { ...payload, async: true };
}

function completedResult(clips) {
  const videos = [];
  for (const clip of clips) {
    if (!clip || (clip.state && !succeeded.has(clip.state)) || !isHttps(clip.video_url)) continue;
    videos.push({ id: clip.id, url: clip.video_url });
  }
  if (!videos.length) throw new Error('The completed Veo task has no playable HTTPS video.');
  return { videos };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
