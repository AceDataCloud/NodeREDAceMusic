'use strict';

class IdentityError extends Error {}

const operations = {
  'bankcard/check-1e': { required: ['bank_card'] },
  'bankcard/check-2e': { required: ['name', 'bank_card'] },
  'bankcard/check-3e': { required: ['name', 'id_card', 'bank_card'], optional: ['cert_type'] },
  'bankcard/check-4e': { required: ['name', 'id_card', 'phone', 'bank_card'], optional: ['cert_type'] },
  'idcard/check-1e': { required: ['image_url'] },
  'idcard/check-2e': { required: ['name', 'id_card', 'validity_begin', 'validity_end'] },
  'idcard/ocr': { required: [], optional: ['name', 'id_card', 'image_url'] },
  'phone/check-1e': { required: ['mobile'] },
  'phone/check-2e': { required: ['mobile', 'name'] },
  'phone/check-3e': { required: ['phone', 'name', 'id_card'], optional: ['verify_mode'] }
};

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function request(operation, payload) {
  const definition = Object.hasOwn(operations, operation) ? operations[operation] : null;
  if (!definition) throw new IdentityError('Select a supported Identity operation.');
  if (!object(payload)) throw new IdentityError('Set msg.payload to an Identity request object.');
  const permitted = [...definition.required, ...(definition.optional || [])];
  if (Object.keys(payload).some(key => !permitted.includes(key))) {
    throw new IdentityError('The request contains unsupported fields. Encrypted requests are not supported by this candidate.');
  }
  const body = {};
  for (const key of permitted) {
    const value = payload[key];
    if (value === undefined && !definition.required.includes(key)) continue;
    if (key === 'cert_type') {
      if (!Number.isInteger(value)) throw new IdentityError('Set cert_type to an integer.');
      body[key] = value;
    } else {
      if (typeof value !== 'string' || value.trim() === '') throw new IdentityError('Supply the required non-empty request fields.');
      if (key === 'image_url') {
        let url;
        try { url = new URL(value); } catch { throw new IdentityError('Set image_url to an HTTPS URL without credentials.'); }
        if (url.protocol !== 'https:' || url.username || url.password || /[\s\\]/.test(value)) {
          throw new IdentityError('Set image_url to an HTTPS URL without credentials.');
        }
      }
      body[key] = value;
    }
  }
  if (operation === 'idcard/ocr' && !body.image_url && !(body.name && body.id_card)) {
    throw new IdentityError('For ID card recognition, provide image_url or both name and id_card.');
  }
  return body;
}

async function post(operation, body, token) {
  let response;
  try {
    response = await fetch('https://api.acedata.cloud/identity/' + operation, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new IdentityError('The Identity request could not be confirmed. Check application history before trying again.');
  }
  if (!response.ok) {
    throw new IdentityError('Identity returned HTTP ' + response.status + '. Check application history before retrying.');
  }
  try { return await response.json(); } catch { throw new IdentityError('Identity did not return valid JSON.'); }
}

function result(operation, response, includeDetails) {
  if (!object(response) || response.error || typeof response.result !== 'string' || !response.result) {
    throw new IdentityError('Identity returned an invalid result. Check application history.');
  }
  const output = { result: response.result };
  const common = ['description', 'trace_id', 'status_code', 'account_bank', 'account_type', 'isp', 'result_detail', 'sim', 'quality', 'warnings'];
  const personal = ['name', 'id_card', 'id_num', 'sex', 'nation', 'birth', 'address', 'portrait'];
  for (const key of common) if (response[key] !== undefined) output[key] = response[key];
  if (includeDetails && operation.startsWith('idcard/')) {
    for (const key of personal) if (response[key] !== undefined) output[key] = response[key];
  }
  return output;
}

module.exports = { request, post, result, operations, IdentityError };
