'use strict';

module.exports = function register(RED) {
  function Account(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType('acedatacloud-tripo-account', Account, {
    credentials: { token: { type: 'password' } }
  });
};
