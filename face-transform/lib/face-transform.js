'use strict';

const operations = new Set(['analyze', 'beautify', 'change-age', 'change-gender', 'detect-live', 'swap', 'cartoon']);
const effects = ['smoothing', 'whitening', 'face_lifting', 'eye_enlarging'];

function object(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function webUrl(value, field, secureOnly = false) {
  const allowed = secureOnly ? ['https:'] : ['http:', 'https:'];
  if (typeof value === 'string' && URL.canParse(value) && !/[\s\\]/.test(value.trim())) {
    const parsed = new URL(value);
    if (allowed.includes(parsed.protocol) && !parsed.username && !parsed.password) return value.trim();
  }
  throw new Error('Set ' + field + ' to an ' + (secureOnly ? 'HTTPS' : 'HTTP or HTTPS') + ' URL without credentials.');
}

function modelVersion(value) {
  const version = typeof value === 'number' && Number.isFinite(value)
    ? (Number.isInteger(value) ? value.toFixed(1) : String(value)) : value;
  if (typeof version !== 'string' || !/^\d+(?:\.\d+)?$/.test(version.trim())) {
    throw new Error('Set face_model_version to a version such as "3.0".');
  }
  return version.includes('.') ? version.trim() : version.trim() + '.0';
}

function faceDetails(input, field, operation) {
  if (!Array.isArray(input) || !input.length) throw new Error('Set ' + field + ' to a non-empty array.');
  return input.map(entry => {
    if (operation === 'change-age') {
      if (!object(entry) || !Number.isFinite(entry.age)) throw new Error('Each age_infos entry needs a numeric age.');
      return { age: entry.age };
    }
    if (!object(entry) || ![0, 1].includes(entry.gender)) throw new Error('Each gender_infos entry needs gender 0 or 1.');
    if (entry.face_rect === undefined) return { gender: entry.gender };
    const rect = entry.face_rect;
    if (!object(rect) || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(rect[key]))) {
      throw new Error('Set face_rect with numeric x, y, width and height.');
    }
    const { x, y, width, height } = rect;
    return { gender: entry.gender, face_rect: { x, y, width, height } };
  });
}

function request(operation, payload) {
  if (!operations.has(operation)) throw new Error('Select one of the seven Face Transform operations.');
  if (!object(payload)) throw new Error('Set msg.payload to a Face Transform request object.');

  if (operation === 'swap') {
    const body = {
      source_image_url: webUrl(payload.source_image_url, 'source_image_url'),
      target_image_url: webUrl(payload.target_image_url, 'target_image_url'),
      async: payload.async === undefined ? true : payload.async
    };
    if (typeof body.async !== 'boolean') throw new Error('Set async to true or false.');
    if (payload.callback_url !== undefined) body.callback_url = webUrl(payload.callback_url, 'callback_url', true);
    if (payload.timeout !== undefined) {
      if (!Number.isFinite(payload.timeout) || payload.timeout <= 0) throw new Error('Set timeout to a positive number of seconds.');
      body.timeout = payload.timeout;
    }
    return body;
  }

  const body = { image_url: webUrl(payload.image_url, 'image_url') };
  if (operation === 'analyze') {
    for (const key of ['mode', 'need_rotate_detection']) {
      if (payload[key] === undefined) continue;
      if (![0, 1].includes(payload[key])) throw new Error('Set ' + key + ' to 0 or 1.');
      body[key] = payload[key];
    }
    if (payload.face_model_version !== undefined) body.face_model_version = modelVersion(payload.face_model_version);
  } else if (operation === 'detect-live') {
    body.face_model_version = modelVersion(payload.face_model_version ?? '3.0');
    if (body.face_model_version !== '3.0') throw new Error('Liveness requires face_model_version "3.0".');
  } else if (operation === 'beautify') {
    for (const field of effects) {
      if (payload[field] === undefined) continue;
      if (!Number.isFinite(payload[field]) || payload[field] < 0 || payload[field] > 100) {
        throw new Error('Set ' + field + ' to a number from 0 to 100.');
      }
      body[field] = payload[field];
    }
  } else if (operation === 'change-age' || operation === 'change-gender') {
    const field = operation === 'change-age' ? 'age_infos' : 'gender_infos';
    body[field] = faceDetails(payload[field], field, operation);
  }
  return body;
}

async function post(operation, body, token) {
  let response;
  const wait = operation === 'swap' && !body.async && !body.callback_url
    ? Math.min(2147483647, Math.ceil((body.timeout ?? 120) * 1000) + 10000) : 30000;
  try {
    response = await fetch('https://api.acedata.cloud/face/' + operation, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(wait),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error('Face Transform request could not be confirmed. Check application history before trying again.');
  }
  if (!response.ok) {
    let hint = '';
    if (response.status === 401 || response.status === 403) hint = ' Check the key and existing Face Transform access.';
    if (response.status === 429) hint = ' The request was rate limited.';
    if (response.status === 504) hint = ' Check the original request in application history.';
    throw new Error('Face Transform returned HTTP ' + response.status + '.' + hint);
  }
  try {
    return await response.json();
  } catch {
    throw new Error('Face Transform did not return valid JSON.');
  }
}

function result(operation, response) {
  if (!object(response) || response.error || response.success === false) {
    throw new Error('Face Transform did not complete successfully. Check application history.');
  }
  const data = object(response.data) ? response.data : response;
  const output = {};
  for (const key of ['task_id', 'trace_id']) {
    if (typeof (response[key] ?? data[key]) === 'string') output[key] = response[key] ?? data[key];
  }
  for (const field of ['image_width', 'image_height']) {
    if (Number.isFinite(data[field])) output[field] = data[field];
  }
  if (typeof data.face_model_version === 'string') output.face_model_version = data.face_model_version;
  if (operation === 'analyze') {
    if (!Array.isArray(data.face_shape_set)) throw new Error('Face Transform returned no keypoint result.');
    output.face_shape_set = data.face_shape_set;
  } else if (operation === 'detect-live') {
    if (!Number.isFinite(data.score)) throw new Error('Face Transform returned no liveness score.');
    output.score = data.score;
  } else if (operation === 'swap' && data.image_url == null && output.task_id) {
    return { state: 'pending', payload: output };
  } else {
    output.image_url = webUrl(data.image_url, 'the result image URL');
  }
  return { state: 'completed', payload: output };
}

module.exports = { request, post, result };
