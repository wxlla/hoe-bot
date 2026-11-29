require('dotenv').config();

const { Client, Events, GatewayIntentBits } = require('discord.js');
const { attachVoiceTrafficListener } = require('./voice-traffic');

const token = process.env.DISCORD_TOKEN;
if (!token) {
  throw new Error('DISCORD_TOKEN não foi definido. Copie .env.example para .env e informe o token do bot.');
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Bot conectado como ${readyClient.user.tag}.`);
});

// Parte 1: detecta mudanças de call e identifica ações de moderadores via Audit Log.
// A montagem e publicação dos cards Components V2 será adicionada na Parte 2.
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

client.login(token);
