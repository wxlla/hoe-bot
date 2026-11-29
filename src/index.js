require('dotenv').config();

const { Client, Events, GatewayIntentBits, PermissionFlagsBits } = require('discord.js');
const { attachVoiceTrafficListener } = require('./voice-traffic');
const { executeBan, handlePrefixBan } = require('./ban');
const { executeLockAction, logLockError } = require('./lock');
const config = require('../config.json');

const token = process.env.DISCORD_TOKEN;
if (!token) {
  throw new Error('DISCORD_TOKEN não foi definido. Copie .env.example para .env e informe o token do bot.');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Bot conectado como ${readyClient.user.tag}.`);
});

attachVoiceTrafficListener(client, (event) => {
  console.log('[voice-traffic] Evento identificado:', {
    type: event.type,
    member: event.member.user.tag,
    userId: event.member.id,
    oldChannel: event.oldChannel?.name ?? null,
    newChannel: event.newChannel?.name ?? null,
    executor: event.executor?.tag ?? null,
    occurredAt: new Date(event.occurredAt).toISOString(),
  });
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: 'Este comando só pode ser usado em um servidor.', ephemeral: true });
    }

    if (interaction.commandName === 'ban') {
      const targetUser = interaction.options.getUser('usuario', true);
      const reason = interaction.options.getString('motivo') || 'Não informado';
      await interaction.deferReply({ ephemeral: true });

      const result = await executeBan({
        guild: interaction.guild,
        moderator: interaction.member,
        targetUser,
        reason,
        client,
      });

      await interaction.editReply(result.message);
      return;
    }

    if (interaction.commandName === 'lock' || interaction.commandName === 'unlock') {
      await interaction.deferReply({ ephemeral: true });
      const locked = interaction.commandName === 'lock';
      const reason = interaction.options.getString('motivo') || 'Não informado';

      const result = await executeLockAction({
        channel: interaction.channel,
        member: interaction.member,
        config,
        locked,
        reason,
      });

      await interaction.editReply(result.message);
    }
  } catch (err) {
    console.error('[interaction] Erro ao processar comando:', {
      message: err?.message,
      code: err?.code,
      rawError: err?.rawError,
      stack: err?.stack,
    });

    const content = 'Não foi possível concluir a ação. Confira as permissões do bot.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(content).catch(() => {});
    } else {
      await interaction.reply({ content, ephemeral: true }).catch(() => {});
    }
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;

  try {
    if (/^h!ban(?:\s|$)/i.test(message.content)) {
      await handlePrefixBan(message, client);
      return;
    }

    if (/^h!lock(?:\s|$)/i.test(message.content)) {
      const reason = message.content.trim().split(/\s+/).slice(1).join(' ').trim() || 'Não informado';
      const result = await executeLockAction({
        channel: message.channel,
        member: message.member,
        config,
        locked: true,
        reason,
      });
      await message.reply(result.message).catch(() => {});
      return;
    }

    if (/^h!unlock(?:\s|$)/i.test(message.content)) {
      const reason = message.content.trim().split(/\s+/).slice(1).join(' ').trim() || 'Não informado';
      const result = await executeLockAction({
        channel: message.channel,
        member: message.member,
        config,
        locked: false,
        reason,
      });
      await message.reply(result.message).catch(() => {});
    }
  } catch (err) {
    console.error('[message] Erro ao processar comando de prefixo:', {
      message: err?.message,
      code: err?.code,
      rawError: err?.rawError,
      stack: err?.stack,
    });
    await message.reply('Não foi possível concluir a ação. Confira as permissões do bot.').catch(() => {});
  }
});

client.login(token);
