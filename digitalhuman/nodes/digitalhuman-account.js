'use strict';

module.exports = function register(RED) {
  function Account(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType('acedatacloud-digitalhuman-account', Account, {
    credentials: { token: { type: 'password' } }
  });
};
