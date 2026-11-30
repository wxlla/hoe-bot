const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

// Fácil de trocar: use `<:nome:ID>`, `<a:nome:ID>` ou o ID numérico.
const UNBAN_ALL_EMOJIS = {
  lock: '1576759367108399235',
  check: 'COLOQUE_AQUI_EMOJI_CHECK',
};

const FALLBACKS = {
  lock: '🔒',
  check: '✅',
};

function logUnbanAllError(context, err) {
  console.error(`[unban_all] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
}

/** Formata emoji customizado, usando cache quando disponível e fallback seguro em erro. */
function resolveEmoji(guild, configuredValue, fallback) {
  try {
    const value = String(configuredValue ?? '').trim();
    if (!value || value === 'COLOQUE_AQUI_EMOJI_CHECK') return fallback;

    const parsed = value.match(/^<(a)?:([\w~]+):(\d{17,20})>$/);
    const id = parsed?.[3] ?? value.match(/^\d{17,20}$/)?.[0];
    if (!id) return value;

    const cachedEmoji = guild?.emojis?.cache?.get(id);
    if (cachedEmoji) {
      return `<${cachedEmoji.animated ? 'a' : ''}:${cachedEmoji.name}:${cachedEmoji.id}>`;
    }

    // ID numérico ou markup válido mesmo que o emoji não esteja no cache.
    return `<${parsed?.[1] ? 'a' : ''}:${parsed?.[2] ?? 'icon'}:${id}>`;
  } catch (err) {
    logUnbanAllError('Falha ao formatar emoji; usando fallback.', err);
    return fallback;
  }
}

function buildConfirmationCard({ guild, count, config }) {
  const lockEmoji = resolveEmoji(guild, config?.unbanAll?.lockEmoji ?? UNBAN_ALL_EMOJIS.lock, FALLBACKS.lock);
  return new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${lockEmoji} Desbanir TODO MUNDO?`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`Isso vai remover o ban de **${count}** usuário(s). **Não dá pra desfazer.**`),
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('unban_all:confirm')
          .setLabel(`Desbanir ${count}`)
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId('unban_all:cancel')
          .setLabel('Cancelar')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
}

function buildResultCard({ guild, count, config }) {
  const lockEmoji = resolveEmoji(guild, config?.unbanAll?.lockEmoji ?? UNBAN_ALL_EMOJIS.lock, FALLBACKS.lock);
  const checkEmoji = resolveEmoji(guild, config?.unbanAll?.checkEmoji ?? UNBAN_ALL_EMOJIS.check, FALLBACKS.check);
  return new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`${lockEmoji} ${checkEmoji} **${count}** desbanido(s).`),
  );
}

function buildCancelledCard({ guild, config }) {
  const lockEmoji = resolveEmoji(guild, config?.unbanAll?.lockEmoji ?? UNBAN_ALL_EMOJIS.lock, FALLBACKS.lock);
  return new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`${lockEmoji} Operação cancelada. Nenhum usuário foi desbanido.`),
  );
}

function buildEmptyCard({ guild, config }) {
  const lockEmoji = resolveEmoji(guild, config?.unbanAll?.lockEmoji ?? UNBAN_ALL_EMOJIS.lock, FALLBACKS.lock);
  return new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`${lockEmoji} Não há usuários banidos neste servidor.`),
  );
}

module.exports = {
  FALLBACKS,
  UNBAN_ALL_EMOJIS,
  MessageFlags,
  buildCancelledCard,
  buildConfirmationCard,
  buildEmptyCard,
  buildResultCard,
  logUnbanAllError,
  resolveEmoji,
};
