'use strict';

const searchTypes = new Set(['search', 'images', 'news', 'maps', 'places', 'videos']);

function requestBody(payload, searchType) {
  if (typeof payload === 'string') payload = { query: payload };
  const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
  if (!query) throw new Error('Set msg.payload to a query string or a search request with a query.');
  const type = payload.type ?? (searchType || 'search');
  if (!searchTypes.has(type)) throw new Error('Select a supported Google Search type.');
  if (type !== 'images' && payload.image_size !== undefined) {
    throw new Error('Use image_size with Google image search.');
  }
  return { ...payload, query, type };
}

module.exports = function register(RED) {
  function Search(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Google Search.');
        const response = await fetch('https://api.acedata.cloud/serp/google', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(requestBody(msg.payload, config.searchType))
        });
        if (!response.ok) throw new Error('Google Search returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Google Search did not return valid JSON.');
        }
        if (Object.prototype.toString.call(result) !== '[object Object]' || result.success === false || result.error) {
          throw new Error('Google Search did not return a result.');
        }
        msg.payload = result;
        msg.aceService = 'serp';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }

  RED.nodes.registerType('acedatacloud-serp-search', Search);
};
