'use strict';

const succeeded = new Set(['succeeded', 'completed', 'complete', 'success']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Flux.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/flux/' + path, {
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
  if (!response.ok) throw new Error('Flux returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Flux did not return valid JSON.');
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

function generationRequest(payload, operation) {
  if (Object.prototype.toString.call(payload) !== '[object Object]') {
    throw new Error('Set msg.payload to a Flux request object.');
  }
  if (operation === 'images') {
    if (!['generate', 'edit'].includes(payload.action) || !isText(payload.prompt) || !isText(payload.size)) {
      throw new Error('Set action, prompt and size for a Flux image request.');
    }
  } else if (operation === 'videos') {
    const { action = 'generate', mode, prompt, keyframes, start_video, draft_task_id } = payload;
    if (action !== 'generate' || !['t2v', 'i2v', 'v2v', 'draft_enhance'].includes(mode)) {
      throw new Error('Select a documented Flux video mode.');
    }
    if (mode === 'draft_enhance' ? !isText(draft_task_id) : !isText(prompt)) {
      throw new Error('Provide a prompt for video generation or the original draft task ID for enhancement.');
    }
    if ((mode === 'i2v' && !isText(keyframes) && (!Array.isArray(keyframes) || !keyframes.length)) ||
        (mode === 'v2v' && !isText(start_video))) {
      throw new Error('Provide keyframes for image-to-video or start_video for video-to-video.');
    }
  } else {
    throw new Error('Select the Flux Image or Video operation.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !Object.keys(record).length) {
    throw new Error('No matching Flux task was found.');
  }
  const response = record.response;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  const state = String(response?.state || response?.status || record.state || record.status || '').toLowerCase();
  const finished = succeeded.has(state) || (Number.isFinite(record.finished_at) && record.finished_at > 0);
  if (failed.has(state) || (finished && (record.error || response?.error || response?.success === false))) {
    throw new Error('The Flux task failed. Check the original task in application history.');
  }
  if (!finished) return { id, state: 'pending', result: null };
  return { id, state: 'succeeded', result: completedResult(response) };
}

function completedResult(response) {
  const data = Array.isArray(response?.data) ? response.data : [response];
  const images = [];
  const videos = [];
  for (const item of data) {
    if (isHttps(item?.image_url)) images.push({ image_url: item.image_url });
    if (isHttps(item?.video_url)) {
      const video = { video_url: item.video_url };
      if (isText(item.draft_task_id)) video.draft_task_id = item.draft_task_id;
      videos.push(video);
    }
  }
  if (!images.length && !videos.length) throw new Error('The completed Flux task has no usable HTTPS media.');
  return { images, videos };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
