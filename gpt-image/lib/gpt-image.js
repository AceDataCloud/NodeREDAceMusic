'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to GPT Image.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/openai/' + path, {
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
  if (!response.ok) throw new Error('GPT Image returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('GPT Image did not return valid JSON.');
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
  if (!record || !Object.keys(record).length) throw new Error('No matching GPT Image task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The GPT Image task failed. Check the original task in application history.');
  }
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function generationRequest(payload, editing) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.prompt)) {
    throw new Error('Set msg.payload to a GPT Image request object with a prompt.');
  }
  if (editing) {
    const images = Array.isArray(payload.image) ? payload.image : [payload.image];
    if (!images.length || images.some(image => !['https:', 'http:'].includes(parseUrl(image)?.protocol))) {
      throw new Error('Set image to an HTTP or HTTPS image URL or an array of image URLs.');
    }
  } else if (!isText(payload.model)) {
    throw new Error('Select a GPT Image model in msg.payload.model.');
  }
  return { ...payload, async: true };
}

function completedResult(response) {
  const images = Array.isArray(response?.data) ? response.data : [];
  const data = images.flatMap(image => {
    if (isHttps(image?.url)) return [image];
    if (!isText(image?.b64_json)) return [];
    const result = { ...image };
    delete result.url;
    return [result];
  });
  if (!data.length) throw new Error('The completed GPT Image task has no usable image.');
  return { data, created: response.created, usage: response.usage };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
