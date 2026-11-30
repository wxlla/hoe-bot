require('dotenv').config();

const { Client, Events, GatewayIntentBits } = require('discord.js');
const config = require('../config.json');
const { attachVoiceTrafficListener } = require('./voice-traffic');
const { executeBan, handlePrefixBan } = require('./ban');
const { executeLockAction } = require('./lock');
const { attachUnbanAllListener } = require('./unban-all');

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

// Monitoramento existente de entradas, saídas e movimentações de voz.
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

// O listener do unban_all registra seus próprios handlers de mensagem e botões.
attachUnbanAllListener(client, config);

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'Este comando só pode ser usado em um servidor.', ephemeral: true });
      return;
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
      const result = await executeLockAction({
        channel: interaction.channel,
        member: interaction.member,
        config,
        locked: interaction.commandName === 'lock',
      });

      if (result.ok) {
        // O cartão Components V2 enviado no canal é a confirmação da ação.
        await interaction.deleteReply();
      } else {
        await interaction.editReply(result.message);
      }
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
      await interaction.editReply(content).catch((replyErr) => {
        console.error('[interaction] Falha ao responder erro:', {
          message: replyErr?.message,
          code: replyErr?.code,
          rawError: replyErr?.rawError,
          stack: replyErr?.stack,
        });
      });
    } else {
      await interaction.reply({ content, ephemeral: true }).catch((replyErr) => {
        console.error('[interaction] Falha ao responder erro:', {
          message: replyErr?.message,
          code: replyErr?.code,
          rawError: replyErr?.rawError,
          stack: replyErr?.stack,
        });
      });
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

    if (/^h!lock(?:\s|$)/i.test(message.content) || /^h!unlock(?:\s|$)/i.test(message.content)) {
      const locked = /^h!lock(?:\s|$)/i.test(message.content);
      const result = await executeLockAction({
        channel: message.channel,
        member: message.member,
        config,
        locked,
      });

      // O cartão Components V2 já confirma a ação; responder apenas em caso de erro.
      if (!result.ok) await message.reply(result.message);
    }
  } catch (err) {
    console.error('[message] Erro ao processar comando de prefixo:', {
      message: err?.message,
      code: err?.code,
      rawError: err?.rawError,
      stack: err?.stack,
    });
    await message.reply('Não foi possível concluir a ação. Confira as permissões do bot.').catch((replyErr) => {
      console.error('[message] Falha ao enviar mensagem de erro:', {
        message: replyErr?.message,
        code: replyErr?.code,
        rawError: replyErr?.rawError,
        stack: replyErr?.stack,
      });
    });
  }
});

client.login(token);
