const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = [
  new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Gerencie o painel de tickets do servidor')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((subcommand) =>
      subcommand
        .setName('painel')
        .setDescription('Publica o painel de suporte com Components V2'),
    )
    .toJSON(),
];
