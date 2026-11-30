'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Fish Audio.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/fish/' + path, {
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
  if (!response.ok) throw new Error('Fish Audio returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Fish Audio did not return valid JSON.');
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
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.text)) {
    throw new Error('Set msg.payload to a Fish Audio text-to-speech request with text.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !Object.keys(record).length) {
    throw new Error('No matching Fish Audio task was found.');
  }
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (failed.has(state) || (finished && (record.error || response?.error || response?.success === false))) {
    throw new Error('The Fish Audio task failed. Check the original task in application history.');
  }
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function completedResult(response) {
  const data = Array.isArray(response?.data) ? response.data : [response];
  const audio = data.find(item => isHttps(item?.audio_url));
  if (!audio) throw new Error('The completed Fish Audio task has no usable HTTPS audio.');
  return { audio_url: audio.audio_url };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
