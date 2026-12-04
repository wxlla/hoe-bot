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

const ROLE_LOG_CHANNEL_ID = '1566526876686483506';
const AUDIT_RETRIES = 4;
const AUDIT_RETRY_DELAY_MS = 750;
const AUDIT_MAX_AGE_MS = 15_000;

function logError(context, error) {
  console.error(`[role-add-log] ${context}`, {
    message: error?.message,
    code: error?.code,
    rawError: error?.rawError,
    stack: error?.stack,
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getAddedRoles(oldMember, newMember) {
  return [...newMember.roles.cache.values()].filter((role) => !oldMember.roles.cache.has(role.id));
}

function getAddedRoleIds(entry) {
  const change = entry.changes?.find((item) => item.key === '$add');
  return Array.isArray(change?.new) ? change.new.map((role) => role.id).filter(Boolean) : [];
}

async function findExecutor(guild, memberId, roleIds, occurredAt) {
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    console.error(`[role-add-log] Sem permissão ViewAuditLog no servidor ${guild.id}; moderador não identificado.`);
    return null;
  }

  const roleIdSet = new Set(roleIds);
  for (let attempt = 0; attempt < AUDIT_RETRIES; attempt += 1) {
    if (attempt > 0) await delay(AUDIT_RETRY_DELAY_MS);
    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 10 });
      const match = logs.entries.find((entry) => {
        if (entry.targetId !== memberId || !entry.executor) return false;
        const age = occurredAt - entry.createdTimestamp;
        if (age < -2_000 || age > AUDIT_MAX_AGE_MS) return false;
        return getAddedRoleIds(entry).some((id) => roleIdSet.has(id));
      });
      if (match?.executor) return match.executor;
    } catch (error) {
      logError('Falha ao buscar Audit Log de cargos.', error);
      return null;
    }
  }
  return null;
}

function inlineCode(value) {
  return String(value ?? 'Não identificado').replace(/`/g, '\\`');
}

function buildRoleAddedLog(guild, member, roles, executor) {
  const rolesText = roles.map((role) => `${role}`).join('\n');
  const executorText = executor
    ? `<@${executor.id}>\n\`${inlineCode(executor.tag ?? executor.username)}\``
    : 'Não identificado';

  return new ContainerBuilder()
    .setAccentColor(0x9b00ff)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Cargo Setado - ${guild.name}`))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `Usuario(a): ${member}\n\`${inlineCode(member.user.username)}\`\nCargo(s) Adicionado(s):\n${rolesText}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`Moderador(a):\n${executorText}`));
}

async function sendRoleAddedLog(oldMember, newMember) {
  try {
    const roles = getAddedRoles(oldMember, newMember);
    if (!roles.length) return;

    const guild = newMember.guild;
    const logChannel = await guild.channels.fetch(ROLE_LOG_CHANNEL_ID).catch((error) => {
      logError(`Falha ao buscar canal de logs ${ROLE_LOG_CHANNEL_ID}.`, error);
      return null;
    });
    if (!logChannel?.isTextBased() || typeof logChannel.send !== 'function') {
      console.error(`[role-add-log] Canal de logs ${ROLE_LOG_CHANNEL_ID} inválido ou não textual no servidor ${guild.id}.`);
      return;
    }
    if (!logChannel.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.SendMessages)) {
      console.error(`[role-add-log] Sem permissão SendMessages no canal ${ROLE_LOG_CHANNEL_ID}.`);
      return;
    }

    const executor = await findExecutor(guild, newMember.id, roles.map((role) => role.id), Date.now());
    await logChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [buildRoleAddedLog(guild, newMember, roles, executor)],
    });
  } catch (error) {
    logError(`Erro ao registrar cargos adicionados ao membro ${newMember?.id ?? 'desconhecido'}.`, error);
  }
}

function attachRoleAddedLogs(client) {
  client.on(Events.GuildMemberUpdate, (oldMember, newMember) => {
    sendRoleAddedLog(oldMember, newMember).catch((error) => {
      logError('Erro não tratado em GuildMemberUpdate.', error);
    });
  });
}

module.exports = { attachRoleAddedLogs, buildRoleAddedLog, sendRoleAddedLog };
