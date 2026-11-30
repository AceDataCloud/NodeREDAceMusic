'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Seedance.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/seedance/' + path, {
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
  if (!response.ok) throw new Error('Seedance returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Seedance did not return valid JSON.');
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
  if (!record || !Object.keys(record).length) throw new Error('No matching Seedance task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.data?.status || response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The Seedance task failed. Check the original task in application history.');
  }
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.model) ||
      !Array.isArray(payload.content) || !payload.content.length) {
    throw new Error('Set msg.payload to a Seedance request object with a model and a content array.');
  }
  return { ...payload, async: true };
}

function completedResult(response) {
  const data = response?.data;
  const video = isHttps(data?.video_url) ? data : data?.content;
  if (!isHttps(video?.video_url)) throw new Error('The completed Seedance task has no playable HTTPS video.');
  const result = { video_url: video.video_url };
  if (isHttps(video.last_frame_url)) result.last_frame_url = video.last_frame_url;
  if (data.model) result.model = data.model;
  return result;
}

module.exports = { inputHandler, post, generationRequest, taskResult };
