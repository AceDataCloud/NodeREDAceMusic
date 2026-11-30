'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Qwen Image.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/qwen-image/' + path, {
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
  if (!response.ok) throw new Error('Qwen Image returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Qwen Image did not return valid JSON.');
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
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.model) || !isText(payload.prompt)) {
    throw new Error('Set msg.payload to a Qwen Image request with a model and prompt.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !Object.keys(record).length) {
    throw new Error('No matching Qwen Image task was found.');
  }
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (failed.has(state) || (finished && (record.error || response?.error || response?.success === false))) {
    throw new Error('The Qwen Image task failed. Check the original task in application history.');
  }
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function completedResult(response) {
  const data = Array.isArray(response?.data) ? response.data : [];
  const images = data.filter(item => isHttps(item?.image_url)).map(({ image_url }) => ({ image_url }));
  if (!images.length) throw new Error('The completed Qwen Image task has no usable HTTPS image.');
  return { images };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
