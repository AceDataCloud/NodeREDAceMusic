'use strict';

const actions = new Set(['text2video', 'image2video', 'extend']);
const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Kling.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/kling/' + path, {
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
  if (!response.ok) throw new Error('Kling returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Kling did not return valid JSON.');
  }
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !actions.has(payload.action)) {
    throw new Error('Set msg.payload to a Kling text2video, image2video, or extend request object.');
  }
  return { ...payload, async: true };
}

function isHttps(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password;
}

function taskResult(record, id) {
  if (!record || !Object.keys(record).length) throw new Error('No matching Kling task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The Kling task failed. Check the original task in application history.');
  }
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (!finished) return { id, state: 'pending', result: null };
  const { video_url, video_id } = response || {};
  if (!isHttps(video_url)) throw new Error('The completed Kling task has no playable HTTPS video.');
  const result = { video_url };
  if (typeof video_id === 'string') result.video_id = video_id;
  return { id, state: 'succeeded', result };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
