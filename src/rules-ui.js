const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

// Ajuste estes valores aqui caso queira trocar o banner, link ou cargo permitido.
const RULES_MANAGER_ROLE_ID = '1540876666929287318';
const RULES_BANNER_URL = 'https://cdn.discordapp.com/attachments/1576317598658723883/1576832273691447356/IMG_20261020_134743_947.jpg?ex=6b0e5afe&is=6b0d097e&hm=aacfc2ad56aaf3b7e67db50edfaaf8796677c2954165b2d4c6c55501d3ecfa34&';
const DISCORD_TERMS_URL = 'https://discord.com/terms';
const RULES_ACCENT_COLOR = 0xB5BAC1;

function logRulesError(context, err) {
  console.error(`[rules] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
}

function buildRulesCard() {
  const container = new ContainerBuilder();

  // AccentColor não existe em todas as versões do discord.js v14; degrade sem falhar.
  try {
    if (typeof container.setAccentColor === 'function') {
      container.setAccentColor(RULES_ACCENT_COLOR);
    }
  } catch (err) {
    logRulesError('Não foi possível aplicar a cor de destaque; usando o padrão.', err);
  }

  return container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('### Hoe - Rules'))
    .addSeparatorComponents(new SeparatorBuilder())
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(RULES_BANNER_URL),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Discord Terms')
          .setStyle(ButtonStyle.Link)
          .setURL(DISCORD_TERMS_URL),
      ),
    );
}

module.exports = {
  DISCORD_TERMS_URL,
  RULES_ACCENT_COLOR,
  RULES_BANNER_URL,
  RULES_MANAGER_ROLE_ID,
  buildRulesCard,
  logRulesError,
  MessageFlags,
};
