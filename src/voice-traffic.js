const { AuditLogEvent, Events } = require('discord.js');

const AUDIT_LOOKBACK_MS = 8_000;
const AUDIT_FUTURE_TOLERANCE_MS = 2_000;
const AUDIT_RETRIES = 3;
const AUDIT_RETRY_DELAY_MS = 400;
const consumedAuditEntries = new Map();

/**
 * Instala o listener de mudanças de call e entrega eventos normalizados a onEvent.
 * Somente saída e movimentação consultam Audit Log; entradas espontâneas não precisam.
 */
function attachVoiceTrafficListener(client, onEvent) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const occurredAt = Date.now();
    const oldChannel = oldState.channel;
    const newChannel = newState.channel;

    // Ignora alterações de mute/deaf/stream que não mudam o canal.
    if (oldChannel?.id === newChannel?.id) return;

    let type;
    if (!oldChannel && newChannel) type = 'join';
    else if (oldChannel && !newChannel) type = 'leave';
    else if (oldChannel && newChannel) type = 'move';
    else return;

    const member = newState.member ?? oldState.member;
    if (!member || !newState.guild) return;

    let auditEntry = null;
    if (type === 'leave' || type === 'move') {
      const action = type === 'leave' ? AuditLogEvent.MemberDisconnect : AuditLogEvent.MemberMove;
      try {
        auditEntry = await findMatchingAuditEntry({
          guild: newState.guild,
          action,
          memberId: member.id,
          destinationChannelId: newChannel?.id ?? null,
          occurredAt,
        });
      } catch (error) {
        // Inclui stack e detalhes do Discord.js; erro de permissão/API não derruba o bot.
        console.error(
          `[voice-traffic] Falha ao consultar Audit Log para ${member.user.tag} (${member.id}) ` +
            `no evento ${type}. Verifique a permissão ViewAuditLog.`,
          error,
        );
      }
    }

    const event = {
      type: auditEntry ? (type === 'leave' ? 'disconnect' : 'moderator_move') : type,
      member,
      oldChannel,
      newChannel,
      executor: auditEntry?.executor ?? null,
      auditEntry,
      occurredAt,
    };

    try {
      await onEvent(event);
    } catch (error) {
      console.error('[voice-traffic] Falha ao processar evento de voz:', error);
    }
  });
}

async function findMatchingAuditEntry({ guild, action, memberId, destinationChannelId, occurredAt }) {
  for (let attempt = 0; attempt < AUDIT_RETRIES; attempt += 1) {
    if (attempt > 0) await delay(AUDIT_RETRY_DELAY_MS);

    const logs = await guild.fetchAuditLogs({ type: action, limit: 8 });
    const entries = [...logs.entries.values()];

    for (const entry of entries) {
      if (consumedAuditEntries.has(entry.id)) continue;
      if (entry.targetId !== memberId) continue;

      const age = occurredAt - entry.createdTimestamp;
      if (age < -AUDIT_FUTURE_TOLERANCE_MS || age > AUDIT_LOOKBACK_MS) continue;

      // Para movimentação, quando o Audit Log informa o destino, ele deve coincidir.
      const auditDestinationId = entry.extra?.channel?.id;
      if (
        action === AuditLogEvent.MemberMove &&
        auditDestinationId &&
        destinationChannelId &&
        auditDestinationId !== destinationChannelId
      ) {
        continue;
      }

      consumedAuditEntries.set(entry.id, Date.now());
      pruneConsumedEntries();
      return entry;
    }
  }

  return null;
}

function pruneConsumedEntries() {
  const cutoff = Date.now() - AUDIT_LOOKBACK_MS * 2;
  for (const [id, consumedAt] of consumedAuditEntries) {
    if (consumedAt < cutoff) consumedAuditEntries.delete(id);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { attachVoiceTrafficListener };
