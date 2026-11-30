'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const DATA_DIRECTORY = path.join(__dirname, '..', 'data');
const DATABASE_PATH = path.join(DATA_DIRECTORY, 'call-management.sqlite');
fs.mkdirSync(DATA_DIRECTORY, { recursive: true });

const db = new Database(DATABASE_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS active_calls (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    original_limit INTEGER NOT NULL,
    original_overwrites TEXT NOT NULL,
    is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS call_blacklist (
    channel_id TEXT NOT NULL REFERENCES active_calls(channel_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (channel_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS user_call_configs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_limit INTEGER NOT NULL DEFAULT 0 CHECK (user_limit BETWEEN 0 AND 99),
    is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
    blacklist_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS active_calls_owner ON active_calls(owner_id);
  CREATE INDEX IF NOT EXISTS call_blacklist_user ON call_blacklist(user_id);
`);

const statements = {
  getActiveCall: db.prepare('SELECT * FROM active_calls WHERE channel_id = ?'),
  getOwnerCall: db.prepare('SELECT * FROM active_calls WHERE owner_id = ?'),
  createActiveCall: db.prepare(`
    INSERT INTO active_calls (channel_id, guild_id, owner_id, original_limit, original_overwrites)
    VALUES (@channelId, @guildId, @ownerId, @originalLimit, @originalOverwrites)
  `),
  setOwner: db.prepare('UPDATE active_calls SET owner_id = ? WHERE channel_id = ?'),
  setPrivate: db.prepare('UPDATE active_calls SET is_private = ? WHERE channel_id = ?'),
  removeActiveCall: db.prepare('DELETE FROM active_calls WHERE channel_id = ?'),
  addBlacklistedUser: db.prepare('INSERT OR IGNORE INTO call_blacklist (channel_id, user_id) VALUES (?, ?)'),
  removeBlacklistedUser: db.prepare('DELETE FROM call_blacklist WHERE channel_id = ? AND user_id = ?'),
  isBlacklisted: db.prepare('SELECT 1 FROM call_blacklist WHERE channel_id = ? AND user_id = ?'),
  listBlacklist: db.prepare('SELECT user_id FROM call_blacklist WHERE channel_id = ? ORDER BY created_at ASC'),
  getUserConfig: db.prepare('SELECT * FROM user_call_configs WHERE guild_id = ? AND user_id = ?'),
  saveUserConfig: db.prepare(`
    INSERT INTO user_call_configs (guild_id, user_id, user_limit, is_private, blacklist_json, updated_at)
    VALUES (@guildId, @userId, @userLimit, @isPrivate, @blacklistJson, datetime('now'))
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      user_limit = excluded.user_limit,
      is_private = excluded.is_private,
      blacklist_json = excluded.blacklist_json,
      updated_at = datetime('now')
  `),
};

function logCallManagementError(stage, err) {
  console.error(`[call-management:${stage}]`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
  });
}

function getActiveCall(channelId) {
  return statements.getActiveCall.get(channelId) ?? null;
}

function getOwnerCall(ownerId) {
  return statements.getOwnerCall.get(ownerId) ?? null;
}

function claimCall({ channelId, guildId, ownerId, originalLimit, originalOverwrites }) {
  // Insert the original channel state exactly once; later callers cannot replace the snapshot.
  const result = statements.createActiveCall.run({
    channelId,
    guildId,
    ownerId,
    originalLimit,
    originalOverwrites: JSON.stringify(originalOverwrites),
  });
  return result.changes === 1;
}

function setCallOwner(channelId, ownerId) {
  return statements.setOwner.run(ownerId, channelId).changes === 1;
}

function setCallPrivacy(channelId, isPrivate) {
  return statements.setPrivate.run(isPrivate ? 1 : 0, channelId).changes === 1;
}

function removeActiveCall(channelId) {
  return statements.removeActiveCall.run(channelId).changes === 1;
}

function addToBlacklist(channelId, userId) {
  return statements.addBlacklistedUser.run(channelId, userId).changes > 0;
}

function removeFromBlacklist(channelId, userId) {
  return statements.removeBlacklistedUser.run(channelId, userId).changes > 0;
}

function isBlacklisted(channelId, userId) {
  return Boolean(statements.isBlacklisted.get(channelId, userId));
}

function listBlacklist(channelId) {
  return statements.listBlacklist.all(channelId).map((row) => row.user_id);
}

function saveUserCallConfig({ guildId, userId, userLimit, isPrivate, blacklist }) {
  statements.saveUserConfig.run({
    guildId,
    userId,
    userLimit,
    isPrivate: isPrivate ? 1 : 0,
    blacklistJson: JSON.stringify(blacklist),
  });
}

function getUserCallConfig(guildId, userId) {
  const row = statements.getUserConfig.get(guildId, userId);
  if (!row) return null;
  let blacklist = [];
  try {
    const parsed = JSON.parse(row.blacklist_json);
    if (Array.isArray(parsed)) blacklist = parsed.filter((id) => typeof id === 'string');
  } catch (err) {
    logCallManagementError('parse_user_config_blacklist', err);
  }
  return { ...row, is_private: Boolean(row.is_private), blacklist };
}

module.exports = {
  addToBlacklist,
  claimCall,
  db,
  getActiveCall,
  getOwnerCall,
  getUserCallConfig,
  isBlacklisted,
  listBlacklist,
  logCallManagementError,
  removeActiveCall,
  removeFromBlacklist,
  saveUserCallConfig,
  setCallOwner,
  setCallPrivacy,
};
