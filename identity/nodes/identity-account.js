'use strict';

module.exports = function registerIdentityAccount(RED) {
  function Account(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType('acedatacloud-identity-account', Account, {
    credentials: { token: { type: 'password' } }
  });
};
