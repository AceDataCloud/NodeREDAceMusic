'use strict';

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to MiniMax H3.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/minimax/' + path, {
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
  if (!response.ok) throw new Error('MiniMax H3 returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('MiniMax H3 did not return valid JSON.');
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
  if (Object.prototype.toString.call(payload) !== '[object Object]' || payload.model !== 'MiniMax-H3' ||
      !Array.isArray(payload.content) || !payload.content.length || !['480P', '768P', '2K'].includes(payload.resolution) ||
      !Number.isInteger(payload.duration) || payload.duration < 4 || payload.duration > 15) {
    throw new Error('Set msg.payload with the MiniMax-H3 model, content, resolution and duration from 4 to 15 seconds.');
  }
  return { ...payload, async: true };
}

function taskResult(record, id) {
  const task = record?.task;
  if (!task) throw new Error('No matching MiniMax H3 task was found.');
  if (task.id !== id) throw new Error('The task ID in the response does not match the requested ID.');
  if (task.model !== 'MiniMax-H3' || task.modality !== 'video') throw new Error('Select a MiniMax H3 video task.');
  if (['failed', 'cancelled'].includes(task.status)) {
    throw new Error('The MiniMax H3 task failed. Check the original task in application history.');
  }
  if (['queued', 'running'].includes(task.status)) return { id, state: 'pending', result: null };
  if (task.status !== 'succeeded' || !isHttps(task.content?.url)) {
    throw new Error('The completed MiniMax H3 task has no playable HTTPS video.');
  }
  return { id, state: 'succeeded', result: { video_url: task.content.url } };
}

module.exports = { inputHandler, post, generationRequest, taskResult };
