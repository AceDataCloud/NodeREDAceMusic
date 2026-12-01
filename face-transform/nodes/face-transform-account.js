'use strict';

module.exports = function registerFaceTransformAccount(RED) {
  function Account(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType('acedatacloud-face-transform-account', Account, {
    credentials: { token: { type: 'password' } }
  });
};
