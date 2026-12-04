'use strict';

const {
  AuditLogEvent,
  ContainerBuilder,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} = require('discord.js');

const CHANNEL_LOG_ID = '1566526826950434907';
const AUDIT_RETRIES = 4;
const AUDIT_RETRY_DELAY_MS = 750;

function logError(context, error) {
  console.error(`[channel-create-log] ${context}`, {
    message: error?.message,
    code: error?.code,
    rawError: error?.rawError,
    stack: error?.stack,
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function channelKind(channel) {
  return channel.isVoiceBased() ? 'Voz' : 'Texto';
}

async function findCreator(guild, channelId) {
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    console.error(`[channel-create-log] Sem permissão ViewAuditLog no servidor ${guild.id}; o criador ficará como não identificado.`);
    return null;
  }

  for (let attempt = 0; attempt < AUDIT_RETRIES; attempt += 1) {
    if (attempt > 0) await delay(AUDIT_RETRY_DELAY_MS);

    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.ChannelCreate, limit: 10 });
      const entry = logs.entries.find((candidate) => candidate.targetId === channelId);
      if (entry?.executor) return entry.executor;
    } catch (error) {
      logError('Falha ao buscar Audit Log de criação de canal.', error);
      return null;
    }
  }

  return null;
}

function buildLogMessage(guild, channel, creator) {
  const moderator = creator
    ? `Moderador(a): <@${creator.id}>\nID: \`${creator.id}\``
    : 'Moderador(a): Não identificado';

  return new ContainerBuilder()
    .setAccentColor(0x9b00ff)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## Canal Criado - ${guild.name}`),
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `Nome: ${channel} (#${channel.name})\nID: \`${channel.id}\`\nTipo: ${channelKind(channel)}`,
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(moderator));
}

async function sendChannelCreateLog(channel) {
  try {
    const guild = channel.guild;
    const logChannel = await guild.channels.fetch(CHANNEL_LOG_ID).catch((error) => {
      logError(`Não foi possível buscar o canal de logs ${CHANNEL_LOG_ID}.`, error);
      return null;
    });

    if (!logChannel?.isTextBased() || !logChannel.send) {
      console.error(`[channel-create-log] O canal de logs ${CHANNEL_LOG_ID} não existe ou não aceita mensagens no servidor ${guild.id}.`);
      return;
    }

    const botMember = guild.members.me;
    const permissions = logChannel.permissionsFor(botMember);
    if (!permissions?.has(PermissionFlagsBits.SendMessages)) {
      console.error(`[channel-create-log] Sem permissão SendMessages no canal de logs ${CHANNEL_LOG_ID}.`);
      return;
    }

    const creator = await findCreator(guild, channel.id);
    await logChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [buildLogMessage(guild, channel, creator)],
    });
  } catch (error) {
    logError(`Erro ao registrar a criação do canal ${channel?.id ?? 'desconhecido'}.`, error);
  }
}

function attachChannelCreateLogs(client) {
  client.on(Events.ChannelCreate, (channel) => {
    sendChannelCreateLog(channel).catch((error) => {
      logError('Erro não tratado no listener ChannelCreate.', error);
    });
  });
}

module.exports = { attachChannelCreateLogs, buildLogMessage, sendChannelCreateLog };
