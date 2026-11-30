const { Events, PermissionFlagsBits, MessageFlags } = require('discord.js');
const {
  ROLE_MANAGER_CONFIG,
  buildRoleManagerPanel,
  logRoleManagerError,
} = require('./role-manager-ui');
const { getManageableRoles, isRoleManager } = require('./role-manager');

function canExecutorManageRole(guild, executor, botMember, role) {
  if (!botMember?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
    return { allowed: false, reason: 'O bot não possui a permissão Gerenciar cargos.' };
  }
  if (!role.editable) {
    return { allowed: false, reason: 'O cargo está acima ou não pode ser gerenciado pelo bot.' };
  }
  if (executor.roles.highest.comparePositionTo(role) <= 0) {
    return { allowed: false, reason: 'Seu cargo precisa estar acima deste cargo.' };
  }
  return { allowed: true, reason: '' };
}

function attachRoleManagerButtons(client, config) {
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isButton()) return;
    if (!interaction.customId.startsWith('role_manager:')) return;

    try {
      if (!interaction.inGuild()) {
        await interaction.reply({ content: 'Este painel só pode ser usado em um servidor.', ephemeral: true });
        return;
      }

      if (!isRoleManager(interaction.member, config)) {
        await interaction.reply({
          content: 'Apenas membros com o cargo **Manager** podem interagir com este painel.',
          ephemeral: true,
        });
        return;
      }

      const parts = interaction.customId.split(':');
      const [, action, targetId, roleIdOrPage, maybePage] = parts;

      if (action === 'page') {
        const page = Number(roleIdOrPage);
        const target = await interaction.guild.members.fetch(targetId);
        const roles = getManageableRoles(interaction.guild);
        const botMember = interaction.guild.members.me ?? await interaction.guild.members.fetchMe();

        const canManageRole = (role) =>
          canExecutorManageRole(interaction.guild, interaction.member, botMember, role).allowed;
        const getBlockedReason = (role) =>
          canExecutorManageRole(interaction.guild, interaction.member, botMember, role).reason;

        await interaction.update({
          components: [buildRoleManagerPanel({
            guild: interaction.guild,
            executor: `<@${interaction.member.id}>`,
            target,
            roles,
            page,
            canManageRole,
            getBlockedReason,
          })],
          flags: MessageFlags.IsComponentsV2,
        });
        return;
      }

      const roleId = roleIdOrPage;
      const role = interaction.guild.roles.cache.get(roleId);
      const target = await interaction.guild.members.fetch(targetId);

      if (!role) {
        await interaction.reply({ content: 'Este cargo não existe mais neste servidor.', ephemeral: true });
        return;
      }

      if (action === 'info') {
        const hasRole = target.roles.cache.has(role.id);
        await interaction.reply({
          content: hasRole
            ? `${target} **possui** o cargo ${role}.`
            : `${target} **não possui** o cargo ${role}.`,
          ephemeral: true,
        });
        return;
      }

      if (action === 'blocked') {
        const botMember = interaction.guild.members.me ?? await interaction.guild.members.fetchMe();
        const check = canExecutorManageRole(interaction.guild, interaction.member, botMember, role);
        await interaction.reply({ content: check.reason, ephemeral: true });
        return;
      }

      if (action === 'add') {
        const botMember = interaction.guild.members.me ?? await interaction.guild.members.fetchMe();
        const check = canExecutorManageRole(interaction.guild, interaction.member, botMember, role);
        if (!check.allowed) {
          await interaction.reply({ content: check.reason, ephemeral: true });
          return;
        }

        if (target.roles.cache.has(role.id)) {
          await interaction.reply({ content: `${target} já possui o cargo ${role}.`, ephemeral: true });
          return;
        }

        await target.roles.add(role, `Cargo gerenciado por ${interaction.user.tag} via h!gerenciar`);

        const page = Number(maybePage ?? 0);
        const roles = getManageableRoles(interaction.guild);
        const canManageRole = (item) =>
          canExecutorManageRole(interaction.guild, interaction.member, botMember, item).allowed;
        const getBlockedReason = (item) =>
          canExecutorManageRole(interaction.guild, interaction.member, botMember, item).reason;

        await interaction.update({
          components: [buildRoleManagerPanel({
            guild: interaction.guild,
            executor: `<@${interaction.member.id}>`,
            target,
            roles,
            page,
            canManageRole,
            getBlockedReason,
          })],
          flags: MessageFlags.IsComponentsV2,
        });
      }
    } catch (err) {
      logRoleManagerError('Falha ao processar uma interação do painel.', err);
      const response = 'Não foi possível concluir esta ação do painel.';
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(response).catch((replyErr) => {
          logRoleManagerError('Falha ao editar resposta de erro do painel.', replyErr);
        });
      } else {
        await interaction.reply({ content: response, ephemeral: true }).catch((replyErr) => {
          logRoleManagerError('Falha ao responder erro do painel.', replyErr);
        });
      }
    }
  });
}

module.exports = {
  attachRoleManagerButtons,
  canExecutorManageRole,
};
