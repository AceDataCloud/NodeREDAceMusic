'use strict';

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to Maestro.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/maestro/' + path, {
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
  if (!response.ok) throw new Error('Maestro returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('Maestro did not return valid JSON.');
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

const actions = new Set(['generate', 'remix', 'edit', 'extend']);
const pending = new Set(['pending', 'planning', 'producing']);

function generationRequest(payload) {
  if (!isObject(payload) || !isText(payload.prompt)) {
    throw new Error('Set msg.payload to a Maestro production brief with a nonempty prompt.');
  }
  const action = payload.action ?? 'generate';
  if (!actions.has(action)) throw new Error('Select Maestro generate, remix, edit, or extend.');
  if (action !== 'generate' && !isText(payload.ref_task_id)) {
    throw new Error('Set the original ref_task_id to remix, edit, or extend a Maestro video.');
  }
  const { file_urls: files, langs } = payload;
  if (files !== undefined && (!Array.isArray(files) || files.length > 20 || files.some(url => !isWebUrl(url)))) {
    throw new Error('Set file_urls to an array of up to 20 HTTP or HTTPS media URLs.');
  }
  if (langs !== undefined && (!Array.isArray(langs) || langs.length !== 1 || !isText(langs[0]))) {
    throw new Error('Select one output language per Maestro task.');
  }
  return { ...payload, action };
}

function taskResult(record, id) {
  if (!isObject(record) || !Object.keys(record).length) throw new Error('No matching Maestro task was found.');
  const { response, status } = record;
  if (record.id !== id || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task ID in the response does not match the requested ID.');
  }
  if (record.error || response?.error || response?.success === false || status === 'failed') {
    throw new Error('The Maestro task failed. Check the original task in application history.');
  }
  if (pending.has(status)) {
    const { percent, stage, message } = record.progress ?? {};
    return { id, state: status, progress: { percent, stage, message }, result: null };
  }
  if (status !== 'succeeded') throw new Error('Maestro did not return a recognized task status.');

  const data = response?.data;
  const variants = Array.isArray(data?.variants) ? data.variants : [];
  const videos = variants.filter(video => video?.kind === 'video' && isWebUrl(video.output_url, true))
    .map(({ lang, aspect, title, output_url }) => ({ lang, aspect, title, output_url }));
  if (!videos.length) throw new Error('The completed Maestro task has no playable HTTPS video.');
  const result = { variants: videos };
  if (isWebUrl(data.project?.tarball_url, true)) result.project_url = data.project.tarball_url;
  return { id, state: 'succeeded', result };
}

module.exports = { generationRequest, inputHandler, post, taskResult };
