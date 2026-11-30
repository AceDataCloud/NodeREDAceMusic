'use strict';

function webUrl(value, httpsOnly = false) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:'));
}

module.exports = function register(RED) {
  function Create(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Short URL.');
        const value = typeof msg.payload === 'string' ? msg.payload : msg.payload?.content;
        if (!webUrl(value)) throw new Error('Set msg.payload to an HTTP or HTTPS URL without credentials.');
        const response = await fetch('https://api.acedata.cloud/shorturl', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ content: value.trim() })
        });
        if (!response.ok) throw new Error('Short URL returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Short URL did not return valid JSON.');
        }
        if (result?.success !== true || !webUrl(result.data?.url, true)) {
          throw new Error('Short URL did not return a usable HTTPS link.');
        }
        msg.payload = result.data.url;
        msg.aceService = 'short-url';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-short-url-create', Create);
};
