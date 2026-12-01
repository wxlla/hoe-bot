'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'call-management.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS active_calls (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    original_user_limit INTEGER NOT NULL,
    original_overwrites TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS active_calls_guild_idx ON active_calls(guild_id);

  CREATE TABLE IF NOT EXISTS user_call_configs (
    user_id TEXT PRIMARY KEY,
    custom_name TEXT,
    user_limit INTEGER NOT NULL DEFAULT 0,
    is_private INTEGER NOT NULL DEFAULT 0,
    allowed_users TEXT NOT NULL DEFAULT '[]',
    blacklist TEXT NOT NULL DEFAULT '[]',
    auto_apply INTEGER NOT NULL DEFAULT 1
  );
`);

const statements = {
  getActive: db.prepare('SELECT * FROM active_calls WHERE channel_id = ?'),
  insertActive: db.prepare(`
    INSERT OR IGNORE INTO active_calls
      (channel_id, guild_id, owner_id, original_name, original_user_limit, original_overwrites)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  updateOwner: db.prepare('UPDATE active_calls SET owner_id = ? WHERE channel_id = ? AND guild_id = ?'),
  deleteActive: db.prepare('DELETE FROM active_calls WHERE channel_id = ? AND guild_id = ?'),
  getConfig: db.prepare('SELECT * FROM user_call_configs WHERE user_id = ?'),
  upsertConfig: db.prepare(`
    INSERT INTO user_call_configs
      (user_id, custom_name, user_limit, is_private, allowed_users, blacklist, auto_apply)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      custom_name = excluded.custom_name,
      user_limit = excluded.user_limit,
      is_private = excluded.is_private,
      allowed_users = excluded.allowed_users,
      blacklist = excluded.blacklist,
      auto_apply = excluded.auto_apply
  `),
};

function parseJson(value, fallback = []) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function getActiveCall(channelId) {
  return statements.getActive.get(channelId) ?? null;
}

function getActiveCalls() {
  return db.prepare('SELECT * FROM active_calls').all();
}

function createActiveCallIfAbsent({ channelId, guildId, ownerId, originalName, originalUserLimit, originalOverwrites }) {
  statements.insertActive.run(
    channelId,
    guildId,
    ownerId,
    originalName,
    originalUserLimit,
    JSON.stringify(originalOverwrites),
  );
  return getActiveCall(channelId);
}

function setActiveOwner(channelId, guildId, ownerId) {
  return statements.updateOwner.run(ownerId, channelId, guildId).changes > 0;
}

function removeActiveCall(channelId, guildId) {
  statements.deleteActive.run(channelId, guildId);
}

function getUserConfig(userId) {
  const row = statements.getConfig.get(userId);
  if (!row) return null;
  return {
    userId: row.user_id,
    customName: row.custom_name,
    userLimit: row.user_limit,
    isPrivate: Boolean(row.is_private),
    allowedUsers: parseJson(row.allowed_users),
    blacklist: parseJson(row.blacklist),
    autoApply: Boolean(row.auto_apply),
  };
}

function saveUserConfig(config) {
  statements.upsertConfig.run(
    config.userId,
    config.customName ?? null,
    config.userLimit ?? 0,
    config.isPrivate ? 1 : 0,
    JSON.stringify(config.allowedUsers ?? []),
    JSON.stringify(config.blacklist ?? []),
    config.autoApply === false ? 0 : 1,
  );
  return getUserConfig(config.userId);
}

module.exports = {
  createActiveCallIfAbsent,
  getActiveCall,
  getActiveCalls,
  getUserConfig,
  removeActiveCall,
  saveUserConfig,
  setActiveOwner,
};
