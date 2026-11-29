require('dotenv').config();

const { Client, Events, GatewayIntentBits, MessageFlags } = require('discord.js');
const config = require('../config.json');
const { buildTicketMessage } = require('./ticket-ui');

const token = process.env.DISCORD_TOKEN;
if (!token) {
  throw new Error('DISCORD_TOKEN is missing. Copy .env.example to .env and set the bot token.');
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'ticket') {
      if (interaction.options.getSubcommand() === 'painel') {
        const { container } = buildTicketMessage(config, 'panel');
        await interaction.channel.send({
          components: [container],
          flags: MessageFlags.IsComponentsV2,
        });
        await interaction.reply({ content: 'Painel de tickets publicado!', ephemeral: true });
      }
      return;
    }

    if (!interaction.isButton()) return;

    if (interaction.customId === 'ticket:create') {
      await openTicket(interaction);
    } else if (interaction.customId === 'ticket:close') {
      await closeTicket(interaction);
    }
  } catch (error) {
    console.error('Interaction error:', error);
    const response = { content: 'Não consegui concluir essa ação. Verifique as permissões do bot e tente novamente.', ephemeral: true };
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(response).catch(() => {});
    } else {
      await interaction.reply(response).catch(() => {});
    }
  }
});

async function openTicket(interaction) {
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  if (!guild) {
    return interaction.editReply('Este botão só pode ser usado dentro de um servidor.');
  }

  const existing = guild.channels.cache.find((channel) => channel.topic === `ticket:open:${interaction.user.id}`);
  if (existing) {
    return interaction.editReply(`Você já tem um ticket aberto: ${existing}`);
  }

  const permissionOverwrites = [
    { id: guild.roles.everyone.id, deny: ['ViewChannel'] },
    {
      id: interaction.user.id,
      allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AttachFiles'],
    },
    {
      id: guild.members.me.id,
      allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'ManageChannels'],
    },
  ];

  if (config.supportRoleId) {
    permissionOverwrites.push({
      id: config.supportRoleId,
      allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'],
    });
  }

  const channelOptions = {
    name: `ticket-${slugify(interaction.user.username)}`.slice(0, 90),
    type: 0,
    topic: `ticket:open:${interaction.user.id}`,
    permissionOverwrites,
  };
  if (config.ticketCategoryId) channelOptions.parent = config.ticketCategoryId;

  const channel = await guild.channels.create(channelOptions);
  const { container } = buildTicketMessage(config, 'ticket', interaction.user);
  await channel.send({ components: [container], flags: MessageFlags.IsComponentsV2 });
  await interaction.editReply(`Seu ticket foi criado: ${channel}`);
}

async function closeTicket(interaction) {
  const channel = interaction.channel;
  const match = channel?.topic?.match(/^ticket:(open|closed):(\d+)$/);
  if (!match || match[1] !== 'open') {
    return interaction.reply({ content: 'Este canal não é um ticket aberto.', ephemeral: true });
  }

  const ownerId = match[2];
  const isOwner = interaction.user.id === ownerId;
  const isSupport = config.supportRoleId && interaction.member?.roles?.cache?.has(config.supportRoleId);
  const isManager = interaction.memberPermissions?.has('ManageChannels');
  if (!isOwner && !isSupport && !isManager) {
    return interaction.reply({ content: 'Só o autor do ticket ou a equipe de suporte pode fechá-lo.', ephemeral: true });
  }

  await channel.permissionOverwrites.edit(ownerId, { ViewChannel: false });
  await channel.setTopic(`ticket:closed:${ownerId}`);
  await channel.setName(`fechado-${channel.name}`.slice(0, 100));
  await interaction.reply({ content: 'Ticket fechado e arquivado. As mensagens foram preservadas.', ephemeral: true });
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'membro';
}

client.login(token);
