const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const banCommand = new SlashCommandBuilder()
  .setName('ban')
  .setDescription('Bane um usuário do servidor')
  .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
  .addUserOption((option) => option.setName('usuario').setDescription('Usuário que será banido').setRequired(true))
  .addStringOption((option) => option.setName('motivo').setDescription('Motivo do banimento').setRequired(false).setMaxLength(1000));

const lockCommand = new SlashCommandBuilder()
  .setName('lock')
  .setDescription('Tranca o canal atual')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
  .addStringOption((option) => option.setName('motivo').setDescription('Motivo do bloqueio').setRequired(false).setMaxLength(1000));

const unlockCommand = new SlashCommandBuilder()
  .setName('unlock')
  .setDescription('Destranca o canal atual')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
  .addStringOption((option) => option.setName('motivo').setDescription('Motivo do desbloqueio').setRequired(false).setMaxLength(1000));

module.exports = { banCommand, lockCommand, unlockCommand };
