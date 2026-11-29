const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

function buildTicketMessage(config, kind, user) {
  const accentColor = parseColor(config.accentColor);
  const container = new ContainerBuilder().setAccentColor(accentColor);

  if (kind === 'panel') {
    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`# ${config.serverName || 'Central de suporte'}\n${config.ticketDescription || 'Abra um ticket para falar com nossa equipe.'}`),
      )
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket:create')
            .setLabel('Abrir ticket')
            .setStyle(ButtonStyle.Primary)
            .setEmoji(parseEmoji(config.ticketOpenEmoji)),
        ),
      );
  } else {
    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`# Ticket de ${user.username}\nOlá ${user}, conte à equipe como podemos ajudar. Evite compartilhar dados sensíveis.`),
      )
      .addSeparatorComponents(new SeparatorBuilder())
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket:close')
            .setLabel('Fechar ticket')
            .setStyle(ButtonStyle.Danger)
            .setEmoji(parseEmoji(config.ticketCloseEmoji)),
        ),
      );
  }

  return { container };
}

function parseColor(value) {
  const normalized = String(value || '#8B5CF6').replace('#', '');
  const color = Number.parseInt(normalized, 16);
  return Number.isInteger(color) && color >= 0 && color <= 0xFFFFFF ? color : 0x8B5CF6;
}

function parseEmoji(value) {
  if (!value) return undefined;
  const match = String(value).match(/^<(?:(a):)?([^:]+):(\d+)>$/) || String(value).match(/^([^:]+):(\d{17,20})$/);
  if (!match) return value;

  if (match.length === 4) {
    return { animated: Boolean(match[1]), name: match[2], id: match[3] };
  }
  return { name: match[1], id: match[2] };
}

module.exports = { buildTicketMessage, parseEmoji };
