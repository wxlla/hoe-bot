require('dotenv').config();

const { REST, Routes } = require('discord.js');
const { banCommand, lockCommand, unlockCommand } = require('./commands/moderation');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  throw new Error('Defina DISCORD_TOKEN e CLIENT_ID no arquivo .env antes de registrar os comandos.');
}

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
const route = GUILD_ID
  ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
  : Routes.applicationCommands(CLIENT_ID);

rest.put(route, { body: [banCommand, lockCommand, unlockCommand] })
  .then(() => console.log(`Comandos /ban, /lock e /unlock registrados${GUILD_ID ? ` no servidor ${GUILD_ID}` : ' globalmente'}.`))
  .catch((err) => {
    console.error('[deploy] Falha ao registrar comandos:', {
      message: err?.message,
      code: err?.code,
      rawError: err?.rawError,
      stack: err?.stack,
    });
    process.exitCode = 1;
  });
