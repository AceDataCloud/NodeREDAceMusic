'use strict';

const { request, post, result } = require('../lib/face-transform');

module.exports = function registerFaceTransform(RED) {
  function FaceTransform(config) {
    RED.nodes.createNode(this, config);
    this.on('input', async (msg, send, done) => {
      try {
        const token = RED.nodes.getNode(config.account)?.credentials?.token?.trim();
        if (!token || /\s/.test(token)) throw new Error('Configure a raw application token with existing Face Transform access.');
        const operation = config.operation || 'analyze';
        const body = request(operation, msg.payload);
        const outcome = result(operation, await post(operation, body, token));
        msg.payload = outcome.payload;
        msg.aceService = 'face-change';
        msg.faceOperation = operation;
        msg.faceStatus = outcome.state;
        send(outcome.state === 'pending' ? [null, msg] : [msg, null]);
        done();
      } catch (error) {
        done(error);
      }
    });
  }
  RED.nodes.registerType('acedatacloud-face-transform', FaceTransform);
};
