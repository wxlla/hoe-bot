const {
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

const EMOJI_IDS = {
  title: '1571157099835301960',
  author: '1571157058328334448',
  reason: '1571157134278787233',
};

const EMOJI_FALLBACKS = {
  title: '🔒',
  author: '👤',
  reason: '📝',
};

function logLockError(context, err) {
  console.error(`[lock] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
}

/** Resolve emoji markup from a custom-emoji markup or a numeric ID. */
function resolveCustomEmoji(guild, input, fallback) {
  try {
    const value = String(input ?? '').trim();
    const markup = value.match(/^<(a)?:([\w~]+):(\d{17,20})>$/);
    const id = markup?.[3] ?? (value.match(/^\d{17,20}$/)?.[0]);
    if (!id) return value || fallback;

    const cachedEmoji = guild?.emojis?.cache?.get(id);
    if (cachedEmoji) {
      return `<${cachedEmoji.animated ? 'a' : ''}:${cachedEmoji.name}:${cachedEmoji.id}>`;
    }

    // Keep an explicit custom-emoji representation when it's not in cache.
    return `<:${markup?.[2] ?? 'icon'}:${id}>`;
  } catch (err) {
    logLockError('Falha ao resolver emoji; usando fallback.', err);
    return fallback;
  }
}

function buildLockCard({ guild, locked, author, reason }) {
  const title = locked ? 'Canal Trancado' : 'Canal Destrancado';
  const titleEmoji = resolveCustomEmoji(guild, EMOJI_IDS.title, EMOJI_FALLBACKS.title);
  const authorEmoji = resolveCustomEmoji(guild, EMOJI_IDS.author, EMOJI_FALLBACKS.author);
  const reasonEmoji = resolveCustomEmoji(guild, EMOJI_IDS.reason, EMOJI_FALLBACKS.reason);

  return new ContainerBuilder()
    .setAccentColor(0x9B7BFF)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${titleEmoji} ${title}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${authorEmoji} **Autor:** ${author}`),
      new TextDisplayBuilder().setContent(`${reasonEmoji} **Motivo:** ${escapeMarkdown(reason || 'Não informado')}`),
    );
}

async function executeLockAction({ channel, member, config, locked, reason = 'Não informado' }) {
  if (!channel?.guild || !channel.permissionOverwrites || !channel.guild.roles?.everyone) {
    return { ok: false, message: 'Este comando só pode ser usado em um canal de texto do servidor.' };
  }

  const memberPermissions = member?.permissions;
  const isAdministrator = memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false;
  const canModerate = memberPermissions?.has(PermissionFlagsBits.ManageChannels) ?? false;
  const staffRoleId = config?.lockStaffRoleId;
  const hasStaffRole = Boolean(staffRoleId && member?.roles?.cache?.has(staffRoleId));

  if (!isAdministrator && !canModerate && !hasStaffRole) {
    return { ok: false, message: 'Você precisa fazer parte da staff ou ter **Gerenciar canais** para usar este comando.' };
  }

  try {
    const botMember = channel.guild.members.me ?? await channel.guild.members.fetchMe();
    if (!channel.permissionsFor(botMember)?.has(PermissionFlagsBits.ManageChannels)) {
      return { ok: false, message: 'O bot precisa da permissão **Gerenciar canais** neste canal.' };
    }

    const everyoneId = channel.guild.roles.everyone.id;
    await channel.permissionOverwrites.edit(everyoneId, {
      SendMessages: locked ? false : null,
      SendMessagesInThreads: locked ? false : null,
      CreatePublicThreads: locked ? false : null,
      CreatePrivateThreads: locked ? false : null,
    });

    const displayName = member?.displayName ?? member?.user?.tag ?? member?.user?.username ?? 'Staff';
    const card = buildLockCard({
      guild: channel.guild,
      locked,
      author: `<@${member.id}> (${escapeMarkdown(displayName)})`,
      reason: String(reason || 'Não informado').slice(0, 1000),
    });

    await channel.send({ components: [card], flags: MessageFlags.IsComponentsV2 });
    return { ok: true, message: locked ? 'Canal trancado.' : 'Canal destrancado.' };
  } catch (err) {
    logLockError(`Falha ao ${locked ? 'trancar' : 'destrancar'} canal ${channel.id}.`, err);
    return { ok: false, message: 'Não consegui alterar as permissões deste canal. Verifique as permissões do bot.' };
  }
}

function escapeMarkdown(value) {
  return String(value).replace(/[\\`*_{}\[\]()#+\-.!|~]/g, '\\$&');
}

module.exports = {
  EMOJI_IDS,
  buildLockCard,
  executeLockAction,
  logLockError,
  resolveCustomEmoji,
};
