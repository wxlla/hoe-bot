'use strict';

const {
  ActionRowBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const db = require('./call-management-db');

const NAME_CHANGE_WINDOW_MS = 10 * 60 * 1000;
const NAME_CHANGE_LIMIT = 2;
const nameChanges = new Map();
const ACTIONS = new Set([
  'call_limite', 'call_privar', 'call_desprivar', 'call_ver_dono',
  'call_adicionar', 'call_remover', 'call_desconectar', 'call_mover',
  'call_transferir', 'call_blacklist', 'call_salvar_config', 'call_usar_config',
]);
const SELECT_ACTIONS = new Set([
  'call_adicionar', 'call_remover', 'call_desconectar', 'call_mover',
  'call_transferir', 'call_blacklist',
]);

function logError(where, error) {
  console.error(`[h!call] ${where}`, {
    message: error?.message,
    code: error?.code,
    rawError: error?.rawError,
    stack: error?.stack,
  });
}

async function reply(interaction, content) {
  const payload = { content, flags: MessageFlags.Ephemeral };
  try {
    if (interaction.deferred) return await interaction.editReply(payload);
    if (interaction.replied) return await interaction.followUp(payload);
    return await interaction.reply(payload);
  } catch (error) {
    logError('Falha ao enviar resposta da interação', error);
  }
}

async function deferIfNeeded(interaction) {
  if (interaction.deferred || interaction.replied) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
}

function snapshot(channel) {
  return [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString(),
  }));
}

function claimCall(channel, member) {
  const current = db.getActiveCall(channel.id);
  if (current) return current.owner_id === member.id ? { ok: true, record: current } : { ok: false, record: current };

  const record = db.createActiveCallIfAbsent({
    channelId: channel.id,
    guildId: channel.guild.id,
    ownerId: member.id,
    originalName: channel.name,
    originalUserLimit: channel.userLimit,
    originalOverwrites: snapshot(channel),
  });
  return record.owner_id === member.id
    ? { ok: true, record }
    : { ok: false, record };
}

function getVoiceCall(interaction) {
  return interaction.member?.voice?.channel ?? null;
}

async function requireOwnedCall(interaction) {
  const channel = getVoiceCall(interaction);
  if (!channel?.isVoiceBased()) {
    await reply(interaction, 'Você precisa estar conectado a um canal de voz.');
    return null;
  }
  const claim = claimCall(channel, interaction.member);
  if (!claim.ok) {
    await reply(interaction, `Esta call está sob controle temporário de <@${claim.record.owner_id}>.`);
    return null;
  }
  return { channel, record: claim.record };
}

function canRename(channel) {
  const now = Date.now();
  const recent = (nameChanges.get(channel.id) ?? []).filter((time) => now - time < NAME_CHANGE_WINDOW_MS);
  if (recent.length >= NAME_CHANGE_LIMIT) {
    nameChanges.set(channel.id, recent);
    return false;
  }
  recent.push(now);
  nameChanges.set(channel.id, recent);
  return true;
}

async function safeSetName(channel, name) {
  if (!name || name === channel.name) return true;
  if (!canRename(channel)) return false;
  try {
    await channel.setName(name, 'Call configuration');
    return true;
  } catch (error) {
    logError('Não foi possível alterar o nome da call', error);
    return false;
  }
}

function parseOverwrites(record) {
  try { return JSON.parse(record.original_overwrites); } catch { return []; }
}

async function restoreCall(channel, record) {
  try {
    await channel.edit({
      userLimit: record.original_user_limit,
      permissionOverwrites: parseOverwrites(record).map((overwrite) => ({
        id: overwrite.id,
        type: overwrite.type,
        allow: BigInt(overwrite.allow),
        deny: BigInt(overwrite.deny),
      })),
    });
    if (record.original_name !== channel.name) {
      if (!await safeSetName(channel, record.original_name)) {
        console.warn(`[h!call] Restauração do nome do canal ${channel.id} adiada/limitada.`);
      }
    }
  } catch (error) {
    logError('Falha ao restaurar snapshot original', error);
    return false;
  }
  db.removeActiveCall(channel.id, channel.guild.id);
  return true;
}

function normalizeConfig(config) {
  return {
    userId: config.userId,
    customName: config.customName ?? null,
    userLimit: Number(config.userLimit) || 0,
    isPrivate: Boolean(config.isPrivate),
    allowedUsers: [...new Set(config.allowedUsers ?? [])],
    blacklist: [...new Set(config.blacklist ?? [])],
    autoApply: config.autoApply !== false,
  };
}

async function applyConfig(channel, config, { applyName = true } = {}) {
  const botMember = channel.guild.members.me;
  if (!botMember?.permissionsIn(channel).has('ManageChannels')) {
    throw new Error('O bot precisa da permissão ManageChannels neste canal.');
  }
  if (applyName && config.customName && config.customName !== channel.name) {
    if (!await safeSetName(channel, config.customName)) {
      console.warn(`[h!call] Nome personalizado não aplicado ao canal ${channel.id}.`);
    }
  }
  await channel.setUserLimit(config.userLimit);
  await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
    Connect: config.isPrivate ? false : null,
  });

  for (const userId of config.allowedUsers) {
    if (!config.blacklist.includes(userId)) {
      await channel.permissionOverwrites.edit(userId, { Connect: true });
    }
  }
  for (const userId of config.blacklist) {
    await channel.permissionOverwrites.edit(userId, { Connect: false });
    const member = await channel.guild.members.fetch(userId).catch(() => null);
    if (member?.voice?.channelId === channel.id) {
      await member.voice.disconnect('Blocked by this call configuration').catch((error) => {
        logError('Falha ao desconectar usuário bloqueado', error);
      });
    }
  }
}

function configFromCall(channel, userId, previous = null) {
  const everyoneOverwrite = channel.permissionOverwrites.cache.get(channel.guild.id);
  const allowedFromOverwrites = [...channel.permissionOverwrites.cache.values()]
    .filter((overwrite) => overwrite.id !== channel.guild.id && overwrite.allow.has('Connect'))
    .map((overwrite) => overwrite.id);
  return normalizeConfig({
    userId,
    customName: channel.name,
    userLimit: channel.userLimit,
    isPrivate: Boolean(everyoneOverwrite?.deny.has('Connect')),
    allowedUsers: previous?.allowedUsers?.length ? previous.allowedUsers : allowedFromOverwrites,
    blacklist: previous?.blacklist ?? [],
    autoApply: true,
  });
}

async function showModal(interaction) {
  const modal = new ModalBuilder()
    .setCustomId('call_modal_limite')
    .setTitle('Definir limite da call')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('limit')
        .setLabel('Número de 0 a 99')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(2),
    ));
  await interaction.showModal(modal);
}

async function showUserSelect(interaction, action) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`call_select_${action}`)
    .setPlaceholder('Escolha um membro')
    .setMinValues(1)
    .setMaxValues(1);
  await interaction.reply({
    content: 'Selecione um membro para esta ação.',
    components: [new ActionRowBuilder().addComponents(menu)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleButton(interaction) {
  if (!interaction.isButton() || !ACTIONS.has(interaction.customId)) return false;
  const action = interaction.customId;

  try {
    if (action === 'call_ver_dono') {
      await deferIfNeeded(interaction);
      const channel = getVoiceCall(interaction);
      if (!channel) { await reply(interaction, 'Entre em uma call para consultar a posse.'); return true; }
      const record = db.getActiveCall(channel.id);
      await reply(interaction, record ? `Dono temporário: <@${record.owner_id}>.` : 'Esta call não tem dono temporário.');
      return true;
    }

    if (action === 'call_limite') {
      if (!await requireOwnedCall(interaction)) return true;
      await showModal(interaction);
      return true;
    }

    if (SELECT_ACTIONS.has(action)) {
      if (!await requireOwnedCall(interaction)) return true;
      await showUserSelect(interaction, action.slice('call_'.length));
      return true;
    }

    await deferIfNeeded(interaction);
    const owned = await requireOwnedCall(interaction);
    if (!owned) return true;
    const { channel } = owned;

    if (action === 'call_privar') {
      await channel.permissionOverwrites.edit(channel.guild.roles.everyone, { Connect: false });
      await reply(interaction, 'A call foi privada.');
    } else if (action === 'call_desprivar') {
      await channel.permissionOverwrites.edit(channel.guild.roles.everyone, { Connect: null });
      await reply(interaction, 'A call foi desprivada.');
    } else if (action === 'call_salvar_config') {
      const config = configFromCall(channel, interaction.user.id, db.getUserConfig(interaction.user.id));
      db.saveUserConfig(config);
      await reply(interaction, 'Configuração salva.');
    } else if (action === 'call_usar_config') {
      const config = db.getUserConfig(interaction.user.id);
      if (!config) { await reply(interaction, 'Você ainda não tem uma configuração salva.'); return true; }
      await applyConfig(channel, config);
      await reply(interaction, 'Configuração aplicada.');
    }
  } catch (error) {
    logError(`Falha na ação ${action}`, error);
    await reply(interaction, 'Não foi possível concluir a ação. Verifique as permissões do bot e tente novamente.');
  }
  return true;
}

async function handleModal(interaction) {
  if (!interaction.isModalSubmit() || interaction.customId !== 'call_modal_limite') return false;
  try {
    await deferIfNeeded(interaction);
    const owned = await requireOwnedCall(interaction);
    if (!owned) return true;
    const raw = interaction.fields.getTextInputValue('limit').trim();
    if (!/^\d{1,2}$/.test(raw) || Number(raw) > 99) {
      await reply(interaction, 'Informe um número inteiro de 0 a 99.');
      return true;
    }
    await owned.channel.setUserLimit(Number(raw));
    await reply(interaction, 'Limite da call atualizado.');
  } catch (error) {
    logError('Falha ao aplicar limite', error);
    await reply(interaction, 'Não foi possível alterar o limite. Verifique a permissão ManageChannels.');
  }
  return true;
}

async function handleUserSelect(interaction) {
  if (!interaction.isUserSelectMenu() || !interaction.customId.startsWith('call_select_')) return false;
  const action = interaction.customId.slice('call_select_'.length);
  const targetId = interaction.values[0];
  try {
    await deferIfNeeded(interaction);
    const owned = await requireOwnedCall(interaction);
    if (!owned) return true;
    const { channel } = owned;
    const member = await channel.guild.members.fetch(targetId).catch(() => null);
    if (!member) { await reply(interaction, 'Membro não encontrado neste servidor.'); return true; }

    if (action === 'adicionar') {
      await channel.permissionOverwrites.edit(targetId, { Connect: true });
      const config = db.getUserConfig(interaction.user.id) ?? normalizeConfig({ userId: interaction.user.id });
      db.saveUserConfig({ ...config, allowedUsers: [...new Set([...config.allowedUsers, targetId])] });
      await reply(interaction, 'Acesso concedido.');
    } else if (action === 'remover') {
      await channel.permissionOverwrites.edit(targetId, { Connect: null });
      if (member.voice.channelId === channel.id) await member.voice.disconnect('Access revoked by call owner');
      const config = db.getUserConfig(interaction.user.id) ?? normalizeConfig({ userId: interaction.user.id });
      db.saveUserConfig({ ...config, allowedUsers: config.allowedUsers.filter((id) => id !== targetId) });
      await reply(interaction, 'Acesso removido.');
    } else if (action === 'desconectar') {
      if (member.voice.channelId !== channel.id) { await reply(interaction, 'Esse membro não está na sua call.'); return true; }
      await member.voice.disconnect('Disconnected by call owner');
      await reply(interaction, 'Membro desconectado.');
    } else if (action === 'mover') {
      if (!member.voice.channel || member.voice.channelId === channel.id) { await reply(interaction, 'O membro precisa estar em outra call do servidor.'); return true; }
      await member.voice.setChannel(channel, 'Moved by call owner');
      await reply(interaction, 'Membro movido para sua call.');
    } else if (action === 'transferir') {
      if (member.voice.channelId !== channel.id) { await reply(interaction, 'O novo dono precisa estar nesta call.'); return true; }
      db.setActiveOwner(channel.id, channel.guild.id, targetId);
      await reply(interaction, 'Posse temporária transferida.');
    } else if (action === 'blacklist') {
      const config = db.getUserConfig(interaction.user.id) ?? normalizeConfig({ userId: interaction.user.id });
      const blocked = config.blacklist.includes(targetId);
      const blacklist = blocked ? config.blacklist.filter((id) => id !== targetId) : [...config.blacklist, targetId];
      db.saveUserConfig({ ...config, blacklist });
      if (blocked) {
        await channel.permissionOverwrites.edit(targetId, { Connect: null });
        await reply(interaction, 'Usuário removido da blacklist.');
      } else {
        await channel.permissionOverwrites.edit(targetId, { Connect: false });
        if (member.voice.channelId === channel.id) await member.voice.disconnect('Added to call blacklist');
        await reply(interaction, 'Usuário adicionado à blacklist.');
      }
    }
  } catch (error) {
    logError(`Falha no seletor ${action}`, error);
    await reply(interaction, 'Não foi possível concluir a ação. Verifique ManageChannels e MoveMembers.');
  }
  return true;
}

async function onVoiceStateUpdate(oldState, newState) {
  const member = newState.member ?? oldState.member;
  const guild = newState.guild ?? oldState.guild;
  if (!member || !guild) return;

  if (oldState.channelId && oldState.channelId !== newState.channelId) {
    const active = db.getActiveCall(oldState.channelId);
    if (active?.owner_id === member.id) {
      const oldChannel = oldState.channel ?? await guild.channels.fetch(oldState.channelId).catch(() => null);
      if (oldChannel?.isVoiceBased()) await restoreCall(oldChannel, active);
      else db.removeActiveCall(oldState.channelId, guild.id);
    }
  }

  if (!newState.channelId || newState.channelId === oldState.channelId || db.getActiveCall(newState.channelId)) return;
  const config = db.getUserConfig(member.id);
  if (!config?.autoApply) return;

  const channel = newState.channel ?? await guild.channels.fetch(newState.channelId).catch(() => null);
  if (!channel?.isVoiceBased()) return;
  const claim = claimCall(channel, member);
  if (!claim.ok) return;
  try {
    await applyConfig(channel, config);
  } catch (error) {
    logError('Falha ao aplicar configuração automática ao entrar', error);
  }
}

function attachCallManagement(client) {
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (await handleButton(interaction)) return;
      if (await handleModal(interaction)) return;
      await handleUserSelect(interaction);
    } catch (error) {
      logError('Erro não tratado em interação', error);
      await reply(interaction, 'Não foi possível concluir a ação.');
    }
  });
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    onVoiceStateUpdate(oldState, newState).catch((error) => logError('Erro em voiceStateUpdate', error));
  });
}

module.exports = { attachCallManagement, onVoiceStateUpdate };
