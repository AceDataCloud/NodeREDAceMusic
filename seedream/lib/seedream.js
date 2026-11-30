'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Seedream.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/seedream/' + path, {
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
  if (!response.ok) throw new Error('Seedream returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Seedream did not return valid JSON.');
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
  if (!record || !Object.keys(record).length) throw new Error('No matching Seedream task was found.');
  const direct = record.id == null && isText(record.task_id);
  const response = direct ? record : record.response;
  if ((direct ? record.task_id : record.id) !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The Seedream task failed. Check the original task in application history.');
  }
  const directResult = direct && response.success === true && Array.isArray(response.data);
  const finished = directResult || succeeded.has(state) || record.finished_at > 0;
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.model)) {
    throw new Error('Set msg.payload to a Seedream request object with a model.');
  }
  if (payload.stream === true) throw new Error('Use an asynchronous Seedream request with streaming disabled.');
  return { ...payload, async: true };
}

function completedResult(response) {
  const images = Array.isArray(response?.data) ? response.data : [];
  const data = images.flatMap(image => {
    if (image?.error || isHttps(image?.image_url)) return [image];
    if (!isText(image?.b64_json)) return [];
    const result = { ...image };
    delete result.image_url;
    return [result];
  });
  if (!data.some(image => !image.error)) throw new Error('The completed Seedream task has no usable image.');
  return { data, usage: response.usage, tools: response.tools, cost: response.cost };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
