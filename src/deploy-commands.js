require('dotenv').config();

const { REST, Routes } = require('discord.js');
const commands = require('./commands/ticket');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  throw new Error('Set DISCORD_TOKEN and CLIENT_ID in your .env file before deploying commands.');
}

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
const route = GUILD_ID
  ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
  : Routes.applicationCommands(CLIENT_ID);

rest.put(route, { body: commands })
  .then(() => console.log(`Registered ${commands.length} slash command(s)${GUILD_ID ? ` for guild ${GUILD_ID}` : ' globally'}.`))
  .catch((error) => {
    console.error('Could not register slash commands:', error);
    process.exitCode = 1;
  });
