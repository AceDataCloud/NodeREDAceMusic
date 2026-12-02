'use strict';

const { request, post, result, IdentityError } = require('../lib/identity');

module.exports = function registerIdentity(RED) {
  function Identity(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      const safeMessage = { _msgid: msg._msgid, aceService: 'identity' };
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token || /\s/.test(token)) throw new IdentityError('Configure a raw application token with Identity API access.');
        const operation = config.operation || 'phone/check-1e';
        const body = request(operation, msg.payload);
        const response = await post(operation, body, token);
        safeMessage.identityOperation = operation;
        safeMessage.payload = result(operation, response, config.includeDetails === true);
        send(safeMessage);
        done();
      } catch (error) {
        // A Catch node must not receive the input message, which can contain identity data.
        this.error(error instanceof IdentityError ? error : new Error('Identity request failed. Check application history.'), safeMessage);
        done();
      }
    });
  }
  RED.nodes.registerType('acedatacloud-identity', Identity);
};
