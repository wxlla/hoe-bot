require('dotenv').config();

const { Client, Events, GatewayIntentBits, MessageFlags } = require('discord.js');
const config = require('../config.json');
const { attachVoiceTrafficListener } = require('./voice-traffic');
const { executeBan, handlePrefixBan } = require('./ban');
const { executeLockAction } = require('./lock');
const { attachUnbanAllListener } = require('./unban-all');
const { buildRulesCard, RULES_MANAGER_ROLE_ID, logRulesError } = require('./rules-ui');
const { attachRoleManagerSystem } = require('./role-manager-system');
const { attachInstagramUploadListener } = require('./instagram-upload');
const { handleInstagramInteraction } = require('./instagram-interactions');
const { attachCallManagement } = require('./call-management-system');
const { executeCallCommand } = require('./commands/call');
const { attachChannelCreateLogs } = require('./channel-create-logs');
const { attachRoleAddedLogs } = require('./role-added-logs');
const { attachVoiceRankProgression } = require('./voice-rank-progression');

const token = process.env.DISCORD_TOKEN;
if (!token || token === 'your_bot_token') {
  throw new Error('DISCORD_TOKEN ausente/inválido. Crie .env na raiz e coloque o token real do bot.');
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

client.on(Events.Error, (err) => {
  console.error('[discord] Erro no cliente:', {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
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

attachUnbanAllListener(client, config);
attachRoleManagerSystem(client, config);
attachInstagramUploadListener(client);
attachCallManagement(client);
attachChannelCreateLogs(client);
attachRoleAddedLogs(client);
attachVoiceRankProgression(client);

client.on(Events.InteractionCreate, async (interaction) => {
  if (await handleInstagramInteraction(client, interaction)) return;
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
      const result = await executeBan({ guild: interaction.guild, moderator: interaction.member, targetUser, reason, client });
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
      if (result.ok) await interaction.deleteReply();
      else await interaction.editReply(result.message);
    }
  } catch (err) {
    console.error('[interaction] Erro ao executar comando:', {
      message: err?.message,
      code: err?.code,
      rawError: err?.rawError,
      stack: err?.stack,
    });
    const response = 'Não foi possível concluir a ação. Confira as permissões e tente novamente.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(response).catch((replyErr) => {
        console.error('[interaction] Falha ao responder erro:', {
          message: replyErr?.message,
          code: replyErr?.code,
          rawError: replyErr?.rawError,
          stack: replyErr?.stack,
        });
      });
    } else {
      await interaction.reply({ content: response, ephemeral: true }).catch((replyErr) => {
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
    if (await executeCallCommand(message)) return;
    if (/^h!rules\s*$/i.test(message.content)) {
      const managerRoleId = config?.rulesManagerRoleId || RULES_MANAGER_ROLE_ID;
      if (!message.member?.roles?.cache?.has(managerRoleId)) {
        await message.reply('Apenas membros com o cargo **Manager** podem usar `h!rules`.');
        return;
      }
      await message.channel.send({ components: [buildRulesCard()], flags: MessageFlags.IsComponentsV2 });
      return;
    }
    if (/^h!ban(?:\s|$)/i.test(message.content)) {
      await handlePrefixBan(message, client);
      return;
    }
    if (/^h!lock(?:\s|$)/i.test(message.content) || /^h!unlock(?:\s|$)/i.test(message.content)) {
      const locked = /^h!lock(?:\s|$)/i.test(message.content);
      const result = await executeLockAction({ channel: message.channel, member: message.member, config, locked });
      if (!result.ok) await message.reply(result.message);
    }
  } catch (err) {
    if (/^h!call\s*$/i.test(message.content)) {
      console.error('[h!call] Erro no evento messageCreate:', {
        message: err?.message,
        code: err?.code,
        rawError: err?.rawError,
        stack: err?.stack,
      });
    }
    logRulesError('Erro ao executar comando de prefixo ou enviar cartão.', err);
    await message.reply('Não foi possível concluir a ação. Confira as permissões e tente novamente.').catch((replyErr) => {
      logRulesError('Falha ao enviar mensagem de erro do comando.', replyErr);
    });
  }
});

client.login(token).catch((err) => {
  console.error('[startup] Não foi possível conectar o bot ao Discord:', {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
  process.exitCode = 1;
});
