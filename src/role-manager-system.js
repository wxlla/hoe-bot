const { attachRoleManagerListener } = require('./role-manager');
const { attachRoleManagerButtons } = require('./role-manager-buttons');

const roleManagerListenerMarker = Symbol.for('hoe.roleManager.listenersAttached');

function attachRoleManagerSystem(client, config) {
  if (client[roleManagerListenerMarker]) return;
  client[roleManagerListenerMarker] = true;
  attachRoleManagerListener(client, config);
  attachRoleManagerButtons(client, config);
}

module.exports = { attachRoleManagerSystem };
