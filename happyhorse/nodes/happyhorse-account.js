'use strict';

module.exports = function register(RED) {
  function HappyHorseAccount(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType('acedatacloud-happyhorse-account', HappyHorseAccount, {
    credentials: { token: { type: 'password' } }
  });
};
