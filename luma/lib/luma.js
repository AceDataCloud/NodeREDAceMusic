'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Luma.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/luma/' + path, {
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
  if (!response.ok) throw new Error('Luma returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Luma did not return valid JSON.');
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
  if (Object.prototype.toString.call(payload) !== '[object Object]') {
    throw new Error('Set msg.payload to a Luma video request object.');
  }
  const action = payload.action ?? 'generate';
  if (action === 'generate') {
    if (!isText(payload.prompt)) throw new Error('Set a prompt for Luma video generation.');
  } else if (action === 'extend') {
    if (!isText(payload.video_id) && !isHttps(payload.video_url)) {
      throw new Error('Set a Luma video ID or HTTPS video URL to extend.');
    }
  } else {
    throw new Error('Select Luma generate or extend.');
  }
  return { ...payload, action, async: true };
}

function taskResult(record, id) {
  if (Object.prototype.toString.call(record) !== '[object Object]' || !Object.keys(record).length) {
    throw new Error('No matching Luma task was found.');
  }
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || '').toLowerCase();
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (failed.has(state) || (finished && (record.error || response?.error || response?.success === false))) {
    throw new Error('The Luma task failed. Check the original task in application history.');
  }
  if (!finished) return { id, state: 'pending', result: null };
  if (!isHttps(response?.video_url)) throw new Error('The completed Luma task has no playable HTTPS video.');
  const result = { video_url: response.video_url };
  if (isText(response.video_id)) result.video_id = response.video_id;
  if (isHttps(response.thumbnail_url)) result.thumbnail_url = response.thumbnail_url;
  return { id, state: 'succeeded', result };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
