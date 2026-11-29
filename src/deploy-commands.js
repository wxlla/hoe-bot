require('dotenv').config();

const { REST, Routes } = require('discord.js');
const banCommand = require('./commands/ban');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  throw new Error('Defina DISCORD_TOKEN e CLIENT_ID no arquivo .env antes de registrar os comandos.');
}

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
const route = GUILD_ID
  ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
  : Routes.applicationCommands(CLIENT_ID);

rest.put(route, { body: [banCommand] })
  .then(() => console.log(`Comando /ban registrado${GUILD_ID ? ` no servidor ${GUILD_ID}` : ' globalmente'}.`))
  .catch((error) => {
    console.error('Não foi possível registrar os comandos:', error);
    process.exitCode = 1;
  });
