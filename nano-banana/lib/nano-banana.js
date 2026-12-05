'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled', 'rejected']);
const pending = new Set(['pending', 'queued', 'processing', 'running', 'in_progress', 'accepted', 'submitted', 'waiting']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Nano Banana.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/nano-banana/' + path, {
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
  if (!response.ok) throw new Error('Nano Banana returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Nano Banana did not return valid JSON.');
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

function states(value) {
  return [value?.state, value?.status]
    .filter(state => typeof state === 'string')
    .map(state => state.trim().toLowerCase())
    .filter(Boolean);
}

function taskResult(record, id) {
  if (!record || !Object.keys(record).length) throw new Error('No matching Nano Banana task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  if (isText(record.trace_id) && isText(response?.trace_id) && record.trace_id !== response.trace_id) {
    throw new Error('The trace ID in the response does not match the original task.');
  }
  const outerStates = states(record);
  const responseStates = states(response);
  if (outerStates.some(state => pending.has(state))) return { id, state: 'pending', result: null };
  if (record.error || record.success === false || response?.error || response?.success === false ||
      [...outerStates, ...responseStates].some(state => failed.has(state))) {
    throw new Error('The Nano Banana task failed. Check the original task in application history.');
  }
  const finishedAt = Number.isFinite(record.finished_at) && record.finished_at > 0;
  const explicitlyUnfinished = Object.prototype.hasOwnProperty.call(record, 'finished_at') && !finishedAt;
  if (explicitlyUnfinished || responseStates.some(state => pending.has(state)) ||
      (!finishedAt && !outerStates.some(state => succeeded.has(state)))) {
    return { id, state: 'pending', result: null };
  }
  return { id, state: 'succeeded', result: completedResult(response) };
}

function generationRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]' || !isText(payload.prompt)) {
    throw new Error('Set msg.payload to a Nano Banana request object with a prompt.');
  }
  if (!['generate', 'edit'].includes(payload.action)) {
    throw new Error('Set action to generate or edit.');
  }
  if (payload.action === 'edit' && (!Array.isArray(payload.image_urls) || !payload.image_urls.length)) {
    throw new Error('Set image_urls to the source images for editing.');
  }
  return { ...payload, async: true };
}

function completedResult(response) {
  const images = Array.isArray(response?.data) ? response.data : [];
  const data = images.filter(image => image?.success !== false && !image?.error &&
    !states(image).some(state => pending.has(state) || failed.has(state)) && isHttps(image?.image_url));
  if (!data.length) throw new Error('The completed Nano Banana task has no usable HTTPS image.');
  return { data };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
