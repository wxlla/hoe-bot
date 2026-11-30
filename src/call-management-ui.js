'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  MessageFlags,
} = require('discord.js');

const CALL_EMOJI_IDS = Object.freeze({
  settings: '1577071312575406283',
  people: '1577071314219438112',
  action: '1577071752284999711',
});

function logCallUiError(stage, err) {
  console.error(`[call-management:${stage}]`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
  });
}

// Discord custom emoji are sent by ID; use Unicode whenever it is not cached.
function resolveCallEmoji(client, id, fallback) {
  try {
    const emoji = client?.emojis?.cache?.get(id);
    if (!emoji) return { name: fallback };
    return { id: emoji.id, name: emoji.name, animated: emoji.animated };
  } catch (err) {
    logCallUiError('resolve_emoji', err);
    return { name: fallback };
  }
}

function emojiText(client, id, fallback) {
  const emoji = resolveCallEmoji(client, id, fallback);
  return emoji.id ? `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>` : emoji.name;
}

function actionButton(client, id, label) {
  return new ButtonBuilder()
    .setCustomId(`call:${id}`)
    .setLabel(label)
    .setStyle(ButtonStyle.Secondary)
    .setEmoji(resolveCallEmoji(client, CALL_EMOJI_IDS.action, '✏️'));
}

function sectionText(client, heading, lines, headingEmojiId, headingFallback) {
  const actionEmoji = emojiText(client, CALL_EMOJI_IDS.action, '✏️');
  const headingEmoji = emojiText(client, headingEmojiId, headingFallback);
  return new TextDisplayBuilder().setContent(
    `### ${headingEmoji} ${heading}\n` +
    lines.map(([label, description]) => `${actionEmoji} **${label}** — ${description}`).join('\n'),
  );
}

function buildCallManagementPanel(client, guild) {
  const iconURL = guild.iconURL({ extension: 'png', size: 256 }) ||
    client.user.displayAvatarURL({ extension: 'png', size: 256 });
  const headerEmoji = emojiText(client, CALL_EMOJI_IDS.settings, '⚙️');
  const header = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${headerEmoji} Gerenciamento de Call`),
      new TextDisplayBuilder().setContent('Utilize os botões abaixo para gerenciar sua call.'),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(iconURL));

  const container = new ContainerBuilder()
    .setAccentColor(0x9b59b6)
    .addSectionComponents(header)
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(sectionText(client, 'Configurações Gerais', [
      ['Limite', 'Controla quantas pessoas podem entrar'],
      ['Privar', 'Bloqueia o acesso para todos exceto você'],
      ['Desprivar', 'Libera o acesso público novamente'],
      ['Ver Dono', 'Mostra quem controla a call'],
    ], CALL_EMOJI_IDS.settings, '⚙️'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      actionButton(client, 'limit', 'Limite'),
      actionButton(client, 'private', 'Privar'),
      actionButton(client, 'public', 'Desprivar'),
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(actionButton(client, 'owner', 'Ver Dono')))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(sectionText(client, 'Controle de Participantes', [
      ['Adicionar', 'Permite que um usuário entre na call.'],
      ['Remover', 'Remove a permissão de entrada.'],
      ['Desconectar', 'Desconecta um usuário da call.'],
      ['Mover', 'Move um usuário para sua call.'],
    ], CALL_EMOJI_IDS.people, '👥'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      actionButton(client, 'add', 'Adicionar'),
      actionButton(client, 'remove', 'Remover'),
      actionButton(client, 'disconnect', 'Desconectar'),
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(actionButton(client, 'move', 'Mover')))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(sectionText(client, 'Opções Avançadas', [
      ['Transferir', 'Transfere a propriedade da call.'],
      ['Blacklist', 'Bloqueia usuários específicos.'],
      ['Salvar Config', 'Salva suas preferências.'],
      ['Usar Config', 'Aplica configurações salvas.'],
    ], CALL_EMOJI_IDS.settings, '⚙️'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      actionButton(client, 'transfer', 'Transferir'),
      actionButton(client, 'blacklist', 'Blacklist'),
      actionButton(client, 'save-config', 'Salvar Config'),
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(actionButton(client, 'use-config', 'Usar Config')));

  return container;
}

module.exports = {
  CALL_EMOJI_IDS,
  MessageFlags,
  buildCallManagementPanel,
  logCallUiError,
  resolveCallEmoji,
};
