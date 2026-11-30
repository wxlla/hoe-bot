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

// Resolve by the client's emoji cache; if missing, omit the custom emoji rather
// than serializing an invalid ID. Text uses a neutral fallback glyph.
function resolveCallEmoji(client, id, fallback = '•') {
  try {
    const emoji = client?.emojis?.cache?.get(id);
    if (!emoji) return { text: fallback, button: null };
    return {
      text: `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`,
      button: { id: emoji.id, name: emoji.name, animated: emoji.animated },
    };
  } catch (err) {
    logCallUiError('resolve_custom_emoji', err);
    return { text: fallback, button: null };
  }
}

function actionButton(client, id, label) {
  const button = new ButtonBuilder()
    .setCustomId(`call:${id}`)
    .setLabel(label)
    .setStyle(ButtonStyle.Secondary);
  const customEmoji = resolveCallEmoji(client, CALL_EMOJI_IDS.action, '•').button;
  if (customEmoji) button.setEmoji(customEmoji);
  return button;
}

function sectionText(client, heading, lines, headingEmojiId, fallback) {
  const actionEmoji = resolveCallEmoji(client, CALL_EMOJI_IDS.action, '•').text;
  const headingEmoji = resolveCallEmoji(client, headingEmojiId, fallback).text;
  return new TextDisplayBuilder().setContent(
    `### ${headingEmoji} ${heading}\n` +
    lines.map(([label, description]) => `${actionEmoji} **${label}** — ${description}`).join('\n'),
  );
}

function buildCallManagementPanel(client, guild) {
  const iconURL = guild.iconURL({ extension: 'png', size: 256 }) ||
    client.user.displayAvatarURL({ extension: 'png', size: 256 });
  const headerEmoji = resolveCallEmoji(client, CALL_EMOJI_IDS.settings, '•').text;
  const header = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${headerEmoji} Gerenciamento de Call`),
      new TextDisplayBuilder().setContent('Utilize os botões abaixo para gerenciar sua call.'),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(iconURL));

  const container = new ContainerBuilder()
    .setAccentColor(0x9b00ff)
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
