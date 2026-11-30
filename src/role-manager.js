const { Events, MessageFlags, PermissionFlagsBits } = require('discord.js');
const {
  ROLE_MANAGER_CONFIG,
  buildRoleManagerPanel,
  logRoleManagerError,
} = require('./role-manager-ui');

function isRoleManager(member, config) {
  const managerRoleId = config?.roleManager?.managerRoleId ?? ROLE_MANAGER_CONFIG.managerRoleId;
  return Boolean(member?.roles?.cache?.has(managerRoleId));
}

async function resolveRoleTarget(message, input) {
  if (!input) return message.member;

  const id = input.replace(/^<@!?|>$/g, '').match(/^\d{17,20}$/)?.[0];
  if (id) {
    try {
      return await message.guild.members.fetch(id);
    } catch (err) {
      logRoleManagerError(`Não foi possível buscar o membro-alvo ${id}.`, err);
      return null;
    }
  }

  const normalized = input.toLowerCase();
  const cached = message.guild.members.cache.find((member) =>
    [member.user.username, member.user.tag, member.displayName]
      .some((name) => name?.toLowerCase() === normalized),
  );
  if (cached) return cached;

  try {
    const matches = await message.guild.members.fetch({ query: input, limit: 10 });
    return matches.find((member) =>
      [member.user.username, member.user.tag, member.displayName]
        .some((name) => name?.toLowerCase() === normalized),
    ) ?? null;
  } catch (err) {
    logRoleManagerError(`Falha ao pesquisar o membro-alvo ${input}.`, err);
    return null;
  }
}

function getManageableRoles(guild) {
  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((a, b) => b.position - a.position);
}

async function attachRoleManagerListener(client, config) {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.guild) return;
    if (!/^h!gerenciar(?:\s|$)/i.test(message.content)) return;

    if (!isRoleManager(message.member, config)) {
      await message.reply('Apenas membros com o cargo **Manager** podem usar `h!gerenciar`.').catch((err) => {
        logRoleManagerError('Falha ao responder acesso negado.', err);
      });
      return;
    }

    try {
      const input = message.content.trim().split(/\s+/).slice(1).join(' ').trim();
      const target = await resolveRoleTarget(message, input);
      if (!target) {
        await message.reply('Não encontrei esse usuário. Informe uma menção ou ID válido.').catch((err) => {
          logRoleManagerError('Falha ao informar alvo inválido.', err);
        });
        return;
      }

      const roles = getManageableRoles(message.guild);
      const executor = `<@${message.author.id}>`;
      const botMember = message.guild.members.me ?? await message.guild.members.fetchMe();

      const canManageRole = (role) => {
        if (!botMember?.permissions?.has(PermissionFlagsBits.ManageRoles)) return false;
        if (!role.editable) return false;
        return message.member.roles.highest.comparePositionTo(role) > 0;
      };

      const getBlockedReason = (role) => {
        if (!botMember?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
          return 'O bot não possui a permissão Gerenciar cargos.';
        }
        if (!role.editable) {
          return 'O cargo está acima ou não pode ser gerenciado pelo bot.';
        }
        if (message.member.roles.highest.comparePositionTo(role) <= 0) {
          return 'Seu cargo precisa estar acima deste cargo.';
        }
        return 'Você não pode adicionar este cargo.';
      };

      await message.channel.send({
        components: [buildRoleManagerPanel({
          guild: message.guild,
          executor,
          target,
          roles,
          page: 0,
          canManageRole,
          getBlockedReason,
        })],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (err) {
      logRoleManagerError('Falha ao abrir o painel de cargos.', err);
      await message.reply('Não foi possível abrir o painel de cargos.').catch((replyErr) => {
        logRoleManagerError('Falha ao enviar erro do painel.', replyErr);
      });
    }
  });
}

module.exports = {
  attachRoleManagerListener,
  getManageableRoles,
  isRoleManager,
  resolveRoleTarget,
};
