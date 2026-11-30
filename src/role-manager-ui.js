const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

// Configuração central do painel h!gerenciar.
const ROLE_MANAGER_CONFIG = {
  managerRoleId: '1540876666929287318',
  pageSize: 4,
  emojis: {
    managing: '1576342688553242714',
    currentRoles: '1576342438518202479',
    role: '1576342438518202479',
    members: '1576342688553242714',
    add: '1576342573931307191',
    locked: '1576837307892371536',
    info: '1576342577081491627',
    previous: '1576342571779629106',
    next: '1576342686653358312',
  },
};

function logRoleManagerError(context, err) {
  console.error(`[gerenciar] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
}

/** Resolve emoji markup/ID to API emoji data; use a Unicode fallback on invalid input. */
function resolveRoleEmoji(guild, value, fallback = '•') {
  try {
    const input = String(value ?? '').trim();
    const markup = input.match(/^<(a)?:([\w~]+):(\d{17,20})>$/);
    const id = markup?.[3] ?? input.match(/^\d{17,20}$/)?.[0];

    if (!id) return input || fallback;

    const cachedEmoji = guild?.emojis?.cache?.get(id);
    if (cachedEmoji) {
      return {
        id: cachedEmoji.id,
        name: cachedEmoji.name,
        animated: cachedEmoji.animated,
      };
    }

    // Discord aceita ID com nome auxiliar quando o emoji não está em cache.
    return {
      id,
      name: markup?.[2] ?? 'icon',
      animated: Boolean(markup?.[1]),
    };
  } catch (err) {
    logRoleManagerError('Falha ao resolver emoji; usando fallback.', err);
    return fallback;
  }
}

function createRoleActionRow({ guild, targetId, role, page, canAdd, blockedReason }) {
  const addOrLock = canAdd
    ? new ButtonBuilder()
        .setCustomId(`role_manager:add:${targetId}:${role.id}:${page}`)
        .setStyle(ButtonStyle.Success)
        .setEmoji(resolveRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.add, '➕'))
        .setLabel('Adicionar')
    : new ButtonBuilder()
        // Mantém o botão ativo para que o clique possa explicar por que a ação está bloqueada.
        .setCustomId(`role_manager:blocked:${targetId}:${role.id}:${page}`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(resolveRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.locked, '🔒'))
        .setLabel(blockedReason ? 'Bloqueado' : 'Sem permissão');

  const infoButton = new ButtonBuilder()
    .setCustomId(`role_manager:info:${targetId}:${role.id}:${page}`)
    .setStyle(ButtonStyle.Primary)
    .setEmoji(resolveRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.info, 'ℹ️'))
    .setLabel('Info');

  return new ActionRowBuilder().addComponents(addOrLock, infoButton);
}

function buildRoleManagerPanel({ guild, executor, target, roles, page = 0, canManageRole, getBlockedReason }) {
  const pageSize = ROLE_MANAGER_CONFIG.pageSize;
  const pageCount = Math.max(1, Math.ceil(roles.length / pageSize));
  const safePage = Math.min(Math.max(0, page), pageCount - 1);
  const start = safePage * pageSize;
  const visibleRoles = roles.slice(start, start + pageSize);
  const currentRoles = target.roles.cache
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((a, b) => b.position - a.position);
  const currentRoleList = currentRoles.size
    ? currentRoles.map((role) => `<@&${role.id}>`).join(', ')
    : 'Nenhum cargo';

  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('# GERENCIAR CARGOS HOE®'))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `${formatRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.managing, '👤')} Você ${executor} está gerenciando os cargos de ${target}.`,
      ),
      new TextDisplayBuilder().setContent(
        `${formatRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.currentRoles, '📋')} **Cargos atuais:** ${currentRoleList}`,
      ),
    )
    // Separa visualmente o resumo do alvo da lista e dos botões de gerenciamento.
    .addSeparatorComponents(new SeparatorBuilder());

  for (const role of visibleRoles) {
    const canAdd = Boolean(canManageRole(role));
    const blockedReason = canAdd ? '' : (getBlockedReason?.(role) || 'Cargo fora da hierarquia permitida.');
    const memberCount = role.members?.size ?? 0;

    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `${formatRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.role, '🏷️')} **Cargo:** <@&${role.id}>\n` +
          `${formatRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.members, '👥')} **Membros:** ${memberCount}`,
        ),
      )
      .addActionRowComponents(createRoleActionRow({
        guild,
        targetId: target.id,
        role,
        page: safePage,
        canAdd,
        blockedReason,
      }));
  }

  if (pageCount > 1) {
    const previous = new ButtonBuilder()
      .setCustomId(`role_manager:page:${target.id}:${safePage - 1}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(resolveRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.previous, '⬅️'))
      .setLabel('Voltar')
      .setDisabled(safePage === 0);
    const next = new ButtonBuilder()
      .setCustomId(`role_manager:page:${target.id}:${safePage + 1}`)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(resolveRoleEmoji(guild, ROLE_MANAGER_CONFIG.emojis.next, '➡️'))
      .setLabel('Avançar')
      .setDisabled(safePage >= pageCount - 1);

    container.addActionRowComponents(new ActionRowBuilder().addComponents(previous, next));
  }

  return container;
}

function formatRoleEmoji(guild, value, fallback) {
  const emoji = resolveRoleEmoji(guild, value, fallback);
  if (typeof emoji === 'string') return emoji;
  return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
}

module.exports = {
  ROLE_MANAGER_CONFIG,
  buildRoleManagerPanel,
  createRoleActionRow,
  logRoleManagerError,
  resolveRoleEmoji,
  MessageFlags,
};
