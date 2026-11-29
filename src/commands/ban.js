const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = new SlashCommandBuilder()
  .setName('ban')
  .setDescription('Bane um usuário do servidor')
  .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
  .addUserOption((option) =>
    option
      .setName('usuario')
      .setDescription('Usuário que será banido')
      .setRequired(true),
  )
  .addStringOption((option) =>
    option
      .setName('motivo')
      .setDescription('Motivo do banimento')
      .setRequired(false)
      .setMaxLength(1000),
  )
  .toJSON();
