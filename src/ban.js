const {
  ActionRowBuilder,
  AuditLogEvent,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

const BAN_EMOJIS = {
  moderator: '<:banido_por:1576643632344076338>',
  reason: '<:motivo:1576342567816003735>',
  duration: '<:duracao:1576643739324121130>',
};

async function handlePrefixBan(message, client) {
  const args = message.content.trim().split(/\s+/).slice(1);
  if (!args.length) {
    return message.reply('Uso: `h!ban <usuário/ID> [motivo]`');
  }

  const targetInput = args.shift().replace(/^<@!?|>$/g, '');
  const reason = args.join(' ').trim() || 'Não informado';
  const targetUser = await resolvePrefixTarget(message.guild, client, targetInput);
  if (!targetUser) {
    return message.reply('Não encontrei esse usuário. Informe uma menção, ID, nome de usuário ou tag.');
  }

  const result = await executeBan({
    guild: message.guild,
    moderator: message.member,
    targetUser,
    reason,
    client,
  });
  return message.reply(result.message);
}

async function resolvePrefixTarget(guild, client, input) {
  const id = input.match(/^\d{17,20}$/)?.[0];
  if (id) {
    try {
      return await client.users.fetch(id);
    } catch {
      return null;
    }
  }

  const normalized = input.toLowerCase();
  const cachedMember = guild.members.cache.find((member) =>
    [member.user.username, member.user.tag, member.displayName].some((name) => name.toLowerCase() === normalized),
  );
  if (cachedMember) return cachedMember.user;

  try {
    const matches = await guild.members.fetch({ query: input, limit: 10 });
    const exact = matches.find((member) =>
      [member.user.username, member.user.tag, member.displayName].some((name) => name.toLowerCase() === normalized),
    );
    if (exact) return exact.user;
  } catch (error) {
    console.error('[ban] Falha ao pesquisar membro pelo nome:', error);
  }

  // Nome/tag de usuário de quem não está no servidor não pode ser consultado pela API;
  // para banir alguém fora do servidor, use o ID diretamente.
  return null;
}

async function executeBan({ guild, moderator, targetUser, reason, client }) {
  if (!moderator.permissions?.has(PermissionFlagsBits.BanMembers)) {
    return { ok: false, message: 'Você precisa da permissão **Banir membros** para usar este comando.' };
  }

  const botMember = guild.members.me ?? await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionFlagsBits.BanMembers)) {
    return { ok: false, message: 'O bot não tem a permissão **Banir membros** neste servidor.' };
  }

  if (targetUser.id === guild.ownerId) {
    return { ok: false, message: 'Não é possível banir o dono do servidor.' };
  }
  if (targetUser.id === moderator.id) {
    return { ok: false, message: 'Você não pode banir a si mesmo.' };
  }
  if (targetUser.id === client.user.id) {
    return { ok: false, message: 'O bot não pode banir a si mesmo.' };
  }

  let targetMember = guild.members.cache.get(targetUser.id) ?? null;
  if (!targetMember) {
    targetMember = await guild.members.fetch(targetUser.id).catch(() => null);
  }

  if (targetMember) {
    if (!targetMember.bannable) {
      return { ok: false, message: 'Esse membro não é banível pelo bot. Confira a hierarquia de cargos e as permissões.' };
    }

    const moderatorIsAdmin = moderator.permissions.has(PermissionFlagsBits.Administrator);
    if (!moderatorIsAdmin && moderator.roles.highest.comparePositionTo(targetMember.roles.highest) <= 0) {
      return { ok: false, message: 'Seu cargo precisa estar acima do cargo do usuário que você está tentando banir.' };
    }
  }

  const cleanReason = String(reason || 'Não informado').trim().slice(0, 1000) || 'Não informado';
  const moderatorName = moderator.user?.tag ?? moderator.user?.username ?? 'Moderador';
  const dmMessage = buildBanDm(guild.name, moderatorName, cleanReason);

  // Envia a DM antes do banimento. DM fechada ou bloqueada não impede a ação.
  try {
    await targetUser.send({
      components: [dmMessage],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.warn(`[ban] Não foi possível enviar DM para ${targetUser.tag} (${targetUser.id}):`, error.message);
  }

  await guild.members.ban(targetUser.id, {
    reason: `${moderatorName}: ${cleanReason}`.slice(0, 512),
  });

  return {
    ok: true,
    message: `🔨 **${escapeMarkdown(targetUser.tag)}** (${targetUser.id}) foi banido.\n**Motivo:** ${escapeMarkdown(cleanReason)}`,
  };
}

function buildBanDm(guildName, moderatorName, reason) {
  const container = new ContainerBuilder()
    .setAccentColor(0x8B5CF6)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`# ${escapeMarkdown(guildName)} - Você foi banido do servidor!`),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.moderator} **Banido por:** ${escapeMarkdown(moderatorName)}`),
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.reason} **Motivo:** ${escapeMarkdown(reason)}`),
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.duration} **Duração:** Permanente`),
    );

  return container;
}

function escapeMarkdown(value) {
  return String(value).replace(/[\\`*_{}\[\]()<>#+\-.!|~]/g, '\\$&');
}

module.exports = { executeBan, handlePrefixBan, buildBanDm };
