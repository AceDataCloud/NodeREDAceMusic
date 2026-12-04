'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Midjourney.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token, timeoutMs = 30000) {
  const response = await fetch('https://api.acedata.cloud/midjourney/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Midjourney returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Midjourney did not return valid JSON.');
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
  if (!record || !Object.keys(record).length) throw new Error('No matching Midjourney task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  if (record.error || response?.error || response?.success === false || failed.has(state)) {
    throw new Error('The Midjourney task failed. Check the original task in application history.');
  }
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(record) };
}

function generationRequest(path, payload) {
  if (!['imagine', 'edits', 'videos'].includes(path)) throw new Error('Select a supported Midjourney operation.');
  if (Object.prototype.toString.call(payload) !== '[object Object]') {
    throw new Error('Set msg.payload to a Midjourney request object.');
  }
  const action = payload.action || 'generate';
  if (action === 'generate') {
    if (!isText(payload.prompt)) throw new Error('Set a non-empty Midjourney prompt.');
    if (path === 'edits' || path === 'videos') {
      const protocol = parseUrl(payload.image_url)?.protocol;
      if (protocol !== 'https:' && protocol !== 'http:') {
        throw new Error('Set image_url to an HTTP or HTTPS image URL.');
      }
    }
  } else if (path === 'imagine' && !isText(payload.image_id)) {
    throw new Error('Set image_id to the original Midjourney image ID for this action.');
  } else if (path === 'videos' && (action !== 'extend' || !isText(payload.video_id))) {
    throw new Error('Set action to extend and include the original Midjourney video_id.');
  }
  return { ...payload, async: true };
}

function completedResult(record) {
  const {
    image_url, raw_image_url, image_id, image_width, image_height, raw_image_width, raw_image_height,
    sub_image_urls, actions, video_id, video_urls, descriptions, seed
  } = record.response || {};
  const result = {};
  if (isHttps(image_url)) result.image_url = image_url;
  if (isHttps(raw_image_url)) result.raw_image_url = raw_image_url;
  if (Array.isArray(sub_image_urls)) result.sub_image_urls = sub_image_urls.filter(isHttps);
  if (Array.isArray(video_urls)) result.video_urls = video_urls.filter(isHttps);
  if (Array.isArray(descriptions)) result.descriptions = descriptions.filter(isText);
  if (isText(seed) || (Number.isSafeInteger(seed) && seed >= 0)) result.seed = seed;
  const hasImages = result.raw_image_url || result.image_url || result.sub_image_urls?.length;
  const hasOutput = record.type === 'videos' ? result.video_urls?.length :
    hasImages || result.video_urls?.length || result.descriptions?.length || result.seed !== undefined;
  if (!hasOutput) throw new Error('The completed Midjourney task has no usable result.');

  const metadata = { image_id, image_width, image_height, raw_image_width, raw_image_height, actions, video_id };
  for (const [key, value] of Object.entries(metadata)) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

module.exports = { inputHandler, post, generationRequest, taskResult };
