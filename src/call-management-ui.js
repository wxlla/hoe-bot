'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} = require('discord.js');

const MANAGER_ROLE_ID = '1540876666929287318';
const EMOJI = '<:e:1577071312575406283>';
const PEOPLE_EMOJI = '<:e:1577071314219438112>';
const ITEM_EMOJI = '<:e:1577071752284999711>';

const GROUPS = [
  {
    title: `${EMOJI} Configurações Gerais`,
    items: [
      ['Limite', 'call_limite'],
      ['Privar', 'call_privar'],
      ['Desprivar', 'call_desprivar'],
      ['Ver Dono', 'call_ver_dono'],
    ],
    descriptions: [
      'Limite: define o máximo de participantes.',
      'Privar: restringe conexões ao canal.',
      'Desprivar: libera conexões ao canal.',
      'Ver Dono: mostra a posse temporária.',
    ],
  },
  {
    title: `${PEOPLE_EMOJI} Controle de Participantes`,
    items: [
      ['Adicionar', 'call_adicionar'],
      ['Remover', 'call_remover'],
      ['Desconectar', 'call_desconectar'],
      ['Mover', 'call_mover'],
    ],
    descriptions: [
      'Adicionar: concede acesso de conexão.',
      'Remover: revoga acesso e desconecta.',
      'Desconectar: remove alguém da call.',
      'Mover: transfere alguém para sua call.',
    ],
  },
  {
    title: `${EMOJI} Opções Avançadas`,
    items: [
      ['Transferir', 'call_transferir'],
      ['Blacklist', 'call_blacklist'],
      ['Salvar Config', 'call_salvar_config'],
      ['Usar Config', 'call_usar_config'],
    ],
    descriptions: [
      'Transferir: passa a posse temporária.',
      'Blacklist: alterna o bloqueio de um usuário.',
      'Salvar Config: guarda as preferências atuais.',
      'Usar Config: aplica preferências salvas.',
    ],
  },
];

function buildCallPanel(guild, client) {
  const thumbnailUrl = guild.iconURL({ extension: 'png', size: 256 })
    || client.user.displayAvatarURL({ extension: 'png', size: 256 });

  const header = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${EMOJI} Gerenciamento de Call\nUtilize os botões abaixo para gerenciar sua call.`,
      ),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnailUrl));

  const container = new ContainerBuilder()
    .setAccentColor(0x8b5cf6)
    .addSectionComponents(header);

  for (const group of GROUPS) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### ${group.title}\n${group.descriptions.map((item) => `${ITEM_EMOJI} ${item}`).join('\n')}`,
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          ...group.items.map(([label, customId]) => new ButtonBuilder()
            .setCustomId(customId)
            .setLabel(label)
            .setStyle(ButtonStyle.Secondary)),
        ),
      );
  }

  return container;
}

async function sendCallPanel(message) {
  try {
    await message.channel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [buildCallPanel(message.guild, message.client)],
    });
  } catch (error) {
    console.error('[h!call] Erro ao montar/enviar painel Components V2:', {
      message: error?.message,
      code: error?.code,
      rawError: error?.rawError,
      stack: error?.stack,
    });
    throw error;
  }
}

function canUseCallPanel(member, guild) {
  return member?.id === guild.ownerId || member?.roles?.cache?.has(MANAGER_ROLE_ID);
}

module.exports = { MANAGER_ROLE_ID, buildCallPanel, canUseCallPanel, sendCallPanel };
