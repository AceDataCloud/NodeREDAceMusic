'use strict';

const { isIP } = require('node:net');

function inputHandler(RED, node, config, handle) {
  RED.nodes.createNode(node, config);
  node.on('input', async (msg, send, done) => {
    try {
      const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
      if (!token) throw new Error('Configure an application token with access to WebExtrator.');
      await handle(msg, send, token);
      done();
    } catch (error) {
      done(error);
    }
  });
}

async function post(path, body, token) {
  const response = await fetch('https://api.acedata.cloud/webextrator/' + path, {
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
  if (!response.ok) throw new Error('WebExtrator returned HTTP ' + response.status + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('WebExtrator did not return valid JSON.');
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
  const operation = payload?.operation ?? 'extract';
  if (!isObject(payload) || !isWebUrl(payload.url, true) || !['extract', 'render'].includes(operation)) {
    throw new Error('Provide a public HTTPS url and select extract or render.');
  }
  if (payload.headers != null || payload.cookies != null || payload.user_agent != null || payload.enable_llm === true) {
    throw new Error('This node accepts public pages without custom credentials, browser identity or LLM processing.');
  }
  const target = new URL(payload.url);
  const host = target.hostname.replace(/\.$/, '');
  if (target.port || isIP(host) || host.startsWith('[') || !host.includes('.') ||
    /\.(?:localhost|local|internal|lan|home\.arpa)$/.test(host)) {
    throw new Error('Provide a public HTTPS page on a domain.');
  }
  const body = { url: target.href, async: true };
  if (operation === 'extract' && payload.expected_type != null) {
    if (!['general', 'article', 'product'].includes(payload.expected_type)) throw new Error('Select a documented expected_type.');
    body.expected_type = payload.expected_type;
  }
  return { operation, body };
}

function taskResult(record, id) {
  if (!isObject(record)) throw new Error('WebExtrator did not return a task record.');
  if (!Object.keys(record).length) return { id, state: 'pending', result: null };
  const { response } = record;
  if (record.id !== id || !['extract', 'render'].includes(record.type) || (response?.task_id != null && response.task_id !== id)) {
    throw new Error('The task does not match the requested WebExtrator task.');
  }
  if (record.finished_at == null) return { id, state: 'pending', result: null };
  if (response?.success !== true || response.error || !isObject(response.data)) {
    throw new Error('WebExtrator task has no completed page data. Check application history.');
  }
  return { id, state: 'succeeded', result: response.data };
}

module.exports = { generationRequest, inputHandler, post, taskResult };
