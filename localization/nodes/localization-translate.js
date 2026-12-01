'use strict';

function isObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function matchesFormat(input, extension) {
  return (extension === 'md' && typeof input === 'string') || (extension === 'json' && isObject(input));
}

module.exports = function register(RED) {
  function Translate(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token) throw new Error('Configure an application token with access to Localization.');
        const { input, extension, locale, model } = msg.payload ?? {};
        if (!matchesFormat(input, extension) || typeof locale !== 'string' || !locale.trim()) {
          throw new Error('Set a target locale and send Markdown text with extension md or a JSON object with extension json.');
        }
        const response = await fetch('https://api.acedata.cloud/localization/translate', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ input, extension, locale, model })
        });
        if (!response.ok) throw new Error('Localization returned HTTP ' + response.status + '.');
        let result;
        try {
          result = await response.json();
        } catch {
          throw new Error('Localization did not return valid JSON.');
        }
        if (result?.success === false || result?.error || !matchesFormat(result?.data, extension)) {
          throw new Error('Localization did not return a translation in the requested format.');
        }
        msg.payload = result;
        msg.aceService = 'localization';
        send(msg);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-localization-translate', Translate);
};
