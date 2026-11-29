require('dotenv').config();

const { Client, Events, GatewayIntentBits, PermissionFlagsBits } = require('discord.js');
const { attachVoiceTrafficListener } = require('./voice-traffic');
const { executeBan, handlePrefixBan } = require('./ban');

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

// Monitoramento de call (Parte 1 já existente).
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
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'ban') return;

  try {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: 'Este comando só pode ser usado em um servidor.', ephemeral: true });
    }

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
  } catch (error) {
    console.error('[ban] Erro no comando de barra:', error);
    const content = 'Não foi possível concluir o banimento. Confira as permissões e a hierarquia de cargos do bot.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(content).catch(() => {});
    } else {
      await interaction.reply({ content, ephemeral: true }).catch(() => {});
    }
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild || !message.content.startsWith('h!ban')) return;
  if (message.content.length > 4 && !/^h!ban(?:\s|$)/i.test(message.content)) return;

  try {
    await handlePrefixBan(message, client);
  } catch (error) {
    console.error('[ban] Erro no comando de prefixo:', error);
    await message.reply('Não foi possível concluir o banimento. Confira as permissões e a hierarquia de cargos do bot.').catch(() => {});
  }
});

client.login(token);
