const {
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

const BAN_LOG_CHANNEL_ID = '1566526761905164368';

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
    } catch (error) {
      console.error('[ban] Falha ao buscar usuário pelo ID:', {
        message: error?.message,
        code: error?.code,
        rawError: error?.rawError,
        stack: error?.stack,
      });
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
    console.error('[ban] Falha ao pesquisar membro pelo nome:', {
      message: error?.message,
      code: error?.code,
      rawError: error?.rawError,
      stack: error?.stack,
    });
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
    targetMember = await guild.members.fetch(targetUser.id).catch((error) => {
      if (error?.code !== 10007) {
        console.error('[ban] Falha ao buscar membro para validar hierarquia:', {
          message: error?.message,
          code: error?.code,
          rawError: error?.rawError,
          stack: error?.stack,
        });
      }
      return null;
    });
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

  // Tenta enviar o aviso privado antes do banimento. Falha de DM não impede a ação.
  try {
    await targetUser.send({
      components: [buildBanDm(guild.name, moderatorName, cleanReason, targetUser)],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.warn(`[ban] Não foi possível enviar DM para ${targetUser.tag} (${targetUser.id}):`, {
      message: error?.message,
      code: error?.code,
      rawError: error?.rawError,
    });
  }

  await guild.members.ban(targetUser.id, {
    reason: `${moderatorName}: ${cleanReason}`.slice(0, 512),
  });

  // Registra no canal configurado o mesmo cartão Components V2 enviado na DM.
  try {
    const logChannel = await client.channels.fetch(BAN_LOG_CHANNEL_ID);
    if (!logChannel?.isTextBased() || typeof logChannel.send !== 'function') {
      throw new Error(`O canal de logs ${BAN_LOG_CHANNEL_ID} não existe ou não aceita mensagens.`);
    }

    await logChannel.send({
      components: [buildBanDm(guild.name, moderatorName, cleanReason, targetUser)],
      flags: MessageFlags.IsComponentsV2,
    });
  } catch (error) {
    console.error(`[ban] Banimento aplicado, mas falhou o registro no canal ${BAN_LOG_CHANNEL_ID}:`, {
      message: error?.message,
      code: error?.code,
      rawError: error?.rawError,
      stack: error?.stack,
    });
  }

  return {
    ok: true,
    message: `🔨 **${escapeMarkdown(targetUser.tag)}** (${targetUser.id}) foi banido.\n**Motivo:** ${escapeMarkdown(cleanReason)}`,
  };
}

function buildBanDm(guildName, moderatorName, reason, targetUser) {
  const targetLine = targetUser
    ? `\n**Usuário banido:** ${escapeMarkdown(targetUser.tag ?? targetUser.username)} (${targetUser.id})`
    : '';

  return new ContainerBuilder()
    .setAccentColor(0x8B5CF6)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`# ${escapeMarkdown(guildName)} - Você foi banido do servidor!${targetLine}`),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.moderator} **Banido por:** ${escapeMarkdown(moderatorName)}`),
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.reason} **Motivo:** ${escapeMarkdown(reason)}`),
      new TextDisplayBuilder().setContent(`${BAN_EMOJIS.duration} **Duração:** Permanente`),
    );
}

function escapeMarkdown(value) {
  return String(value).replace(/[\\`*_{}\[\]()<>#+\-.!|~]/g, '\\$&');
}

module.exports = { executeBan, handlePrefixBan, buildBanDm };
