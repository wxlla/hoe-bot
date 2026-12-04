'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {
  ContainerBuilder,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} = require('discord.js');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TICK_MS = 30_000;
const TIERS = [
  { key: 'ego', hours: 8, roleId: '1540876505071231038', channelId: '1578392656910876702' },
  { key: 'only', hours: 16, roleId: '1540876497890582528', channelId: '1578392631937867897' },
  { key: 'goat', hours: 24, roleId: '1540876491708039248', channelId: '1578392598354206720' },
  { key: '2nd', hours: 32, roleId: '1540876480777822208', channelId: '1578392697591308418' },
];

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'voice-rank-progression.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS weekly_voice_time (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    weekly_seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS active_voice_sessions (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    last_tick_ms INTEGER NOT NULL,
    remainder_ms INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS voice_week_cycle (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    cycle_end_ms INTEGER NOT NULL
  );
`);

const getCycle = db.prepare('SELECT cycle_end_ms FROM voice_week_cycle WHERE id = 1');
const setCycle = db.prepare(`
  INSERT INTO voice_week_cycle (id, cycle_end_ms) VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET cycle_end_ms = excluded.cycle_end_ms
`);
const getSessions = db.prepare('SELECT * FROM active_voice_sessions');
const getSession = db.prepare('SELECT * FROM active_voice_sessions WHERE guild_id = ? AND user_id = ?');
const saveSession = db.prepare(`
  INSERT INTO active_voice_sessions (guild_id, user_id, channel_id, last_tick_ms, remainder_ms)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(guild_id, user_id) DO UPDATE SET
    channel_id = excluded.channel_id,
    last_tick_ms = excluded.last_tick_ms,
    remainder_ms = excluded.remainder_ms
`);
const deleteSession = db.prepare('DELETE FROM active_voice_sessions WHERE guild_id = ? AND user_id = ?');
const addWeeklySeconds = db.prepare(`
  INSERT INTO weekly_voice_time (guild_id, user_id, weekly_seconds) VALUES (?, ?, ?)
  ON CONFLICT(guild_id, user_id) DO UPDATE SET weekly_seconds = weekly_seconds + excluded.weekly_seconds
`);
const getWeeklyMember = db.prepare('SELECT weekly_seconds FROM weekly_voice_time WHERE guild_id = ? AND user_id = ?');
const getWeeklyGuild = db.prepare('SELECT user_id, weekly_seconds FROM weekly_voice_time WHERE guild_id = ?');
const resetWeeklyGuild = db.prepare('UPDATE weekly_voice_time SET weekly_seconds = 0 WHERE guild_id = ?');

function logError(context, error) {
  console.error(`[voice-ranks] ${context}`, {
    message: error?.message,
    code: error?.code,
    rawError: error?.rawError,
    stack: error?.stack,
  });
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function escapeCode(value) {
  return String(value ?? 'Não identificado').replace(/`/g, '\\`');
}

function buildRankMessage(kind, member, role, seconds) {
  const isPromotion = kind === 'promotion';
  const title = isPromotion ? `Upamento - ${role.name}` : `Rebaixamento - ${role.name}`;
  const memberLabel = isPromotion ? 'Usuario(a)' : 'Usuário(a)';
  const roleLabel = isPromotion ? 'Cargo Adicionado' : 'Cargo Removido';
  const durationLabel = isPromotion ? 'Tempo em call' : 'Horas em call';
  return new ContainerBuilder()
    .setAccentColor(0x9b00ff)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${title}`))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${memberLabel}: ${member}\n\`${escapeCode(member.user.username)}\`\n${roleLabel}: ${role}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${durationLabel}:\n\`${formatDuration(seconds)}\``,
    ));
}

async function sendTierLog(guild, member, tier, kind, seconds) {
  try {
    const channel = await guild.channels.fetch(tier.channelId);
    if (!channel?.isTextBased() || typeof channel.send !== 'function') {
      console.error(`[voice-ranks] Canal de log inválido ou não textual: ${tier.channelId} (guild ${guild.id}).`);
      return;
    }
    if (!channel.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.SendMessages)) {
      console.error(`[voice-ranks] Sem permissão SendMessages no canal ${tier.channelId} (guild ${guild.id}).`);
      return;
    }
    const role = guild.roles.cache.get(tier.roleId) ?? await guild.roles.fetch(tier.roleId);
    if (!role) {
      console.error(`[voice-ranks] Cargo ${tier.roleId} não encontrado no servidor ${guild.id}.`);
      return;
    }
    await channel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [buildRankMessage(kind, member, role, seconds)],
    });
  } catch (error) {
    logError(`Falha ao enviar ${kind === 'promotion' ? 'upamento' : 'rebaixamento'} para ${member?.id}.`, error);
  }
}

function tierForSeconds(seconds) {
  let selected = -1;
  for (let index = 0; index < TIERS.length; index += 1) {
    if (seconds >= TIERS[index].hours * 3600) selected = index;
  }
  return selected;
}

function currentHighestTier(member) {
  let highest = -1;
  for (let index = 0; index < TIERS.length; index += 1) {
    if (member.roles.cache.has(TIERS[index].roleId)) highest = index;
  }
  return highest;
}

async function updateMemberTier(guild, member, desiredIndex, seconds, { weekly = false } = {}) {
  const botMember = guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    console.error(`[voice-ranks] Sem permissão ManageRoles no servidor ${guild.id}; cargos de ${member.id} não foram alterados.`);
    return;
  }

  const existing = TIERS
    .map((tier, index) => ({ tier, index, role: guild.roles.cache.get(tier.roleId) }))
    .filter(({ role }) => role && member.roles.cache.has(role.id));
  const currentIndex = existing.reduce((highest, item) => Math.max(highest, item.index), -1);
  const targetTier = desiredIndex >= 0 ? TIERS[desiredIndex] : null;
  const targetRole = targetTier
    ? (guild.roles.cache.get(targetTier.roleId) ?? await guild.roles.fetch(targetTier.roleId).catch(() => null))
    : null;
  if (targetTier && !targetRole) {
    console.error(`[voice-ranks] Cargo ${targetTier.roleId} não encontrado no servidor ${guild.id}.`);
    return;
  }

  const removeItems = existing.filter(({ tier }) => tier.roleId !== targetTier?.roleId);
  const isDemotion = weekly && desiredIndex < currentIndex;
  for (const { tier, role, index } of removeItems) {
    if (role.position >= botMember.roles.highest.position) {
      console.error(`[voice-ranks] Hierarquia impede remover cargo ${role.id} no servidor ${guild.id}.`);
      continue;
    }
    try {
      await member.roles.remove(role, 'Weekly voice rank progression');
      if (isDemotion && index > desiredIndex) {
        await sendTierLog(guild, member, tier, 'demotion', seconds);
      }
    } catch (error) {
      logError(`Falha ao remover cargo ${role.id} de ${member.id}.`, error);
    }
  }

  const shouldAdd = targetRole && !member.roles.cache.has(targetRole.id);
  if (shouldAdd) {
    if (targetRole.position >= botMember.roles.highest.position) {
      console.error(`[voice-ranks] Hierarquia impede adicionar cargo ${targetRole.id} no servidor ${guild.id}.`);
      return;
    }
    try {
      await member.roles.add(targetRole, 'Weekly voice rank progression');
      if (!isDemotion) await sendTierLog(guild, member, targetTier, 'promotion', seconds);
    } catch (error) {
      logError(`Falha ao adicionar cargo ${targetRole.id} a ${member.id}.`, error);
    }
  }
}

function accrueSession(session, untilMs) {
  const elapsedMs = Math.max(0, untilMs - session.last_tick_ms) + session.remainder_ms;
  const seconds = Math.floor(elapsedMs / 1000);
  const remainder = elapsedMs % 1000;
  if (seconds > 0) addWeeklySeconds.run(session.guild_id, session.user_id, seconds);
  saveSession.run(session.guild_id, session.user_id, session.channel_id, untilMs, remainder);
}

async function getGuildMember(guild, userId) {
  return guild.members.cache.get(userId) ?? guild.members.fetch(userId).catch(() => null);
}

async function evaluateWeek(guild) {
  const members = getWeeklyGuild.all(guild.id);
  for (const entry of members) {
    try {
      const member = await getGuildMember(guild, entry.user_id);
      if (!member) continue;
      await updateMemberTier(guild, member, tierForSeconds(entry.weekly_seconds), entry.weekly_seconds, { weekly: true });
    } catch (error) {
      logError(`Falha ao avaliar membro ${entry.user_id} no servidor ${guild.id}.`, error);
    }
  }
  resetWeeklyGuild.run(guild.id);
}

let tickPromise = null;
async function processTick(client, now = Date.now()) {
  if (tickPromise) return tickPromise;
  tickPromise = (async () => {
    let cycle = getCycle.get();
    if (!cycle) {
      setCycle.run(now + WEEK_MS);
      cycle = getCycle.get();
    }

    let cycleEnd = cycle.cycle_end_ms;
    while (now >= cycleEnd) {
      const sessions = getSessions.all();
      for (const session of sessions) accrueSession(session, cycleEnd);
      for (const guild of client.guilds.cache.values()) await evaluateWeek(guild);
      cycleEnd += WEEK_MS;
      setCycle.run(cycleEnd);
    }

    for (const session of getSessions.all()) accrueSession(session, now);

    for (const guild of client.guilds.cache.values()) {
      const weeklyRows = getWeeklyGuild.all(guild.id);
      for (const row of weeklyRows) {
        const desired = tierForSeconds(row.weekly_seconds);
        if (desired < 0) continue;
        try {
          const member = await getGuildMember(guild, row.user_id);
          if (!member) continue;
          const current = currentHighestTier(member);
          if (desired > current || current === -1) {
            await updateMemberTier(guild, member, desired, row.weekly_seconds);
          } else if (desired === current) {
            await updateMemberTier(guild, member, desired, row.weekly_seconds);
          }
        } catch (error) {
          logError(`Falha ao verificar progresso de ${row.user_id} no servidor ${guild.id}.`, error);
        }
      }
    }
  })().catch((error) => {
    logError('Falha ao atualizar sessões semanais.', error);
  }).finally(() => {
    tickPromise = null;
  });
  return tickPromise;
}

async function handleVoiceStateUpdate(client, oldState, newState) {
  if (oldState.channelId === newState.channelId) return;
  const now = Date.now();
  await processTick(client, now);
  const guildId = newState.guild.id;
  const userId = newState.id;

  if (oldState.channelId) deleteSession.run(guildId, userId);
  if (newState.channelId) {
    saveSession.run(guildId, userId, newState.channelId, now, 0);
  }
}

async function resumeActiveSessions(client) {
  const now = Date.now();
  // Não contabiliza o período em que o processo esteve desligado.
  db.prepare('UPDATE active_voice_sessions SET last_tick_ms = ?').run(now);
  await processTick(client, now);
  db.prepare('DELETE FROM active_voice_sessions').run();

  for (const guild of client.guilds.cache.values()) {
    for (const state of guild.voiceStates.cache.values()) {
      if (!state.channelId || state.member?.user?.bot) continue;
      saveSession.run(guild.id, state.id, state.channelId, now, 0);
    }
  }
}

function attachVoiceRankProgression(client) {
  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    handleVoiceStateUpdate(client, oldState, newState).catch((error) => {
      logError('Falha ao processar mudança de canal de voz.', error);
    });
  });

  client.once(Events.ClientReady, (readyClient) => {
    resumeActiveSessions(readyClient).catch((error) => logError('Falha ao restaurar sessões de voz.', error));
    const timer = setInterval(() => {
      processTick(readyClient).catch((error) => logError('Falha no ciclo periódico.', error));
    }, TICK_MS);
    timer.unref?.();
  });
}

module.exports = {
  TIERS,
  attachVoiceRankProgression,
  buildRankMessage,
  formatDuration,
};
