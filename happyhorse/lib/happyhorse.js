'use strict';

const actions = new Set(['generate', 'image_to_video', 'reference_to_video', 'video_edit']);
const succeeded = new Set(['succeeded', 'completed', 'complete']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to HappyHorse.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/happyhorse/' + path, {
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
  if (!response.ok) throw new Error('HappyHorse returned HTTP ' + response.status + '.');
  return response.json();
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseUrl(value) {
  if (!isText(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.username || url.password ? null : url;
}

function isWebUrl(value) {
  const protocol = parseUrl(value)?.protocol;
  return protocol === 'https:' || protocol === 'http:';
}

function videoRequest(payload) {
  if (Object.prototype.toString.call(payload) !== '[object Object]') {
    throw new Error('Set msg.payload to a HappyHorse video request object.');
  }
  const action = payload.action ?? 'generate';
  if (!actions.has(action)) throw new Error('Select a supported HappyHorse action.');
  if (action !== 'image_to_video' && !isText(payload.prompt)) {
    throw new Error('Set a non-empty prompt for this HappyHorse action.');
  }
  if (action === 'image_to_video' && !isWebUrl(payload.image_url)) {
    throw new Error('Set image_url to the first frame’s HTTP or HTTPS URL.');
  }
  if (action === 'video_edit' && !isWebUrl(payload.video_url)) {
    throw new Error('Set video_url to the source video’s HTTP or HTTPS URL.');
  }
  if (action === 'reference_to_video') {
    checkReferences(payload.image_urls, 1, 9);
  }
  if (action === 'video_edit' && payload.image_urls !== undefined) {
    checkReferences(payload.image_urls, 0, 5);
  }
  return { ...payload, action, async: true };
}

function checkReferences(urls, min, max) {
  if (!Array.isArray(urls) || urls.length < min || urls.length > max || !urls.every(isWebUrl)) {
    throw new Error(`Set image_urls to an array of ${min} to ${max} HTTP or HTTPS image URLs.`);
  }
}

function completedVideo(item) {
  if (!item || (item.state && !succeeded.has(item.state))) return null;
  const url = parseUrl(item.video_url);
  if (url?.protocol !== 'https:') return null;
  return { id: item.id, url: item.video_url, duration: item.duration, resolution: item.resolution, ratio: item.ratio };
}

function taskResult(record, id) {
  if (!record || !Object.keys(record).length) throw new Error('No matching HappyHorse task was found.');
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = response?.state || response?.status || record.state || record.status;
  const items = Array.isArray(response?.data) ? response.data : [];
  if (record.error || response?.error || response?.success === false || failed.has(state) || items.some(item => failed.has(item?.state))) {
    throw new Error('The HappyHorse task failed. Check the original task in application history.');
  }
  const itemsSucceeded = items.length > 0 && items.every(item => succeeded.has(item?.state));
  const hasFinished = Number.isFinite(record.finished_at) && record.finished_at > 0;
  const complete = succeeded.has(state) || (!state && response?.success === true && (itemsSucceeded || hasFinished));
  if (!complete) return { id, state: 'pending', videos: [] };

  const videos = items.map(completedVideo).filter(Boolean);
  if (!videos.length) throw new Error('The completed HappyHorse task has no playable HTTPS video.');
  return { id, state: 'succeeded', videos };
}

module.exports = { inputHandler, post, videoRequest, taskResult };
