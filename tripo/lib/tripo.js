'use strict';

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Tripo 3D.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/tripo/' + path, {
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
  if (!response.ok) throw new Error('Tripo 3D returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Tripo 3D did not return valid JSON.');
  }
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function isWebUrl(value, httpsOnly = false) {
  if (!isText(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:'));
}

function generationRequest(payload) {
  if (!isObject(payload) || (payload.action != null && payload.action !== 'generate')) {
    throw new Error('Set msg.payload to a Tripo 3D generation request.');
  }
  const sources = ['prompt', 'image_url', 'image_urls'].filter(name => Object.hasOwn(payload, name));
  const [source] = sources;
  if (sources.length !== 1 || (source === 'prompt' && !isText(payload.prompt)) ||
    (source === 'image_url' && !isWebUrl(payload.image_url, true))) {
    throw new Error('Provide one prompt, HTTPS image_url, or image_urls array.');
  }
  if (source === 'image_urls') {
    const { image_urls: images } = payload;
    if (!Array.isArray(images) || images.length < 2 || images.length > 4 || !isWebUrl(images[0], true) ||
      images.some(image => image !== null && !isWebUrl(image, true)) || images.slice(1).every(image => image === null)) {
      throw new Error('Provide a front view and another HTTPS image. Use null to skip an optional view.');
    }
  }
  return { ...payload, action: 'generate', async: true };
}

function taskResult(record, id) {
  if (!isObject(record)) throw new Error('Tripo 3D did not return a task record.');
  if (!Object.keys(record).length) return { id, state: 'pending', result: null };
  const { response } = record;
  if (record.id !== id || record.type !== 'generations' || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task does not match the requested Tripo 3D generation.');
  }
  if (record.finished_at == null) return { id, state: 'pending', result: null };
  if (response?.success !== true || !Array.isArray(response.data)) {
    throw new Error('Tripo 3D generation failed. Check application history.');
  }
  const models = response.data.filter(model => isWebUrl(model?.model_url, true)).map(model => ({
    id: model.id, format: model.format, model_url: model.model_url,
    ...(isWebUrl(model.image_url, true) ? { image_url: model.image_url } : {})
  }));
  if (models.length === 0) throw new Error('The completed Tripo 3D task did not return an HTTPS model link.');
  return { id, state: 'succeeded', result: { models } };
}

module.exports = { generationRequest, inputHandler, post, taskResult };
