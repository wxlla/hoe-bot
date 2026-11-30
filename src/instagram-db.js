const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const DATA_DIRECTORY = path.join(__dirname, '..', 'data');
const DATABASE_PATH = path.join(DATA_DIRECTORY, 'instagram.sqlite');

function logInstagramDatabaseError(context, err) {
  console.error(`[instagram:sqlite] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
    stack: err?.stack,
  });
}

fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
const db = new Database(DATABASE_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS instagram_accounts (
    user_id TEXT PRIMARY KEY,
    handle TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS instagram_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES instagram_accounts(user_id),
    media_url TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('pending', 'published', 'rejected', 'deleted')),
    approval_channel_id TEXT,
    approval_message_id TEXT,
    feed_channel_id TEXT,
    webhook_id TEXT,
    message_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    published_at TEXT
  );

  CREATE TABLE IF NOT EXISTS instagram_likes (
    post_id INTEGER NOT NULL REFERENCES instagram_posts(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES instagram_accounts(user_id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (post_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS instagram_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES instagram_posts(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES instagram_accounts(user_id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS instagram_posts_status_created
    ON instagram_posts(status, created_at);
  CREATE INDEX IF NOT EXISTS instagram_likes_post
    ON instagram_likes(post_id);
  CREATE INDEX IF NOT EXISTS instagram_comments_post
    ON instagram_comments(post_id, created_at);
`);

const statements = {
  upsertAccount: db.prepare(`
    INSERT INTO instagram_accounts (user_id, handle, display_name, avatar_url)
    VALUES (@userId, @handle, @displayName, @avatarUrl)
    ON CONFLICT(user_id) DO UPDATE SET
      handle = excluded.handle,
      display_name = excluded.display_name,
      avatar_url = excluded.avatar_url,
      updated_at = datetime('now')
  `),
  createPost: db.prepare(`
    INSERT INTO instagram_posts (user_id, media_url, caption, status, approval_channel_id)
    VALUES (@userId, @mediaUrl, @caption, 'pending', @approvalChannelId)
  `),
  setApprovalMessage: db.prepare(`
    UPDATE instagram_posts
    SET approval_message_id = @messageId, approval_channel_id = @channelId
    WHERE id = @postId AND status = 'pending'
  `),
  getPost: db.prepare('SELECT * FROM instagram_posts WHERE id = ?'),
  getPostByMessage: db.prepare('SELECT * FROM instagram_posts WHERE message_id = ?'),
  setPublished: db.prepare(`
    UPDATE instagram_posts
    SET status = 'published', feed_channel_id = @feedChannelId,
        webhook_id = @webhookId, message_id = @messageId,
        published_at = datetime('now'), approval_message_id = NULL
    WHERE id = @postId AND status = 'pending'
  `),
  setRejected: db.prepare(`
    UPDATE instagram_posts SET status = 'rejected', approval_message_id = NULL
    WHERE id = ? AND status = 'pending'
  `),
  deletePost: db.prepare('DELETE FROM instagram_posts WHERE id = ?'),
  getAccount: db.prepare('SELECT * FROM instagram_accounts WHERE user_id = ?'),
  addLike: db.prepare('INSERT OR IGNORE INTO instagram_likes (post_id, user_id) VALUES (?, ?)'),
  removeLike: db.prepare('DELETE FROM instagram_likes WHERE post_id = ? AND user_id = ?'),
  hasLike: db.prepare('SELECT 1 FROM instagram_likes WHERE post_id = ? AND user_id = ?'),
  likeCount: db.prepare('SELECT COUNT(*) AS count FROM instagram_likes WHERE post_id = ?'),
  commentCount: db.prepare('SELECT COUNT(*) AS count FROM instagram_comments WHERE post_id = ?'),
  addComment: db.prepare('INSERT INTO instagram_comments (post_id, user_id, body) VALUES (?, ?, ?)'),
  listLikes: db.prepare(`
    SELECT a.user_id, a.handle, a.display_name, a.avatar_url
    FROM instagram_likes l
    JOIN instagram_accounts a ON a.user_id = l.user_id
    WHERE l.post_id = ? ORDER BY l.created_at ASC
  `),
  listComments: db.prepare(`
    SELECT c.id, c.body, c.created_at, a.user_id, a.handle, a.display_name, a.avatar_url
    FROM instagram_comments c
    JOIN instagram_accounts a ON a.user_id = c.user_id
    WHERE c.post_id = ? ORDER BY c.created_at ASC, c.id ASC
  `),
};

const upsertAccount = db.transaction((account) => statements.upsertAccount.run(account));
const createPendingPost = db.transaction((post) => Number(statements.createPost.run(post).lastInsertRowid));
const setPublished = db.transaction((post) => statements.setPublished.run(post));
const toggleLike = db.transaction((postId, userId) => {
  if (statements.hasLike.get(postId, userId)) statements.removeLike.run(postId, userId);
  else statements.addLike.run(postId, userId);
  return statements.likeCount.get(postId).count;
});

function upsertInstagramAccount(account) {
  upsertAccount(account);
  return statements.getAccount.get(account.userId);
}

function createInstagramPendingPost(post) {
  return createPendingPost(post);
}

function updateApprovalMessage(postId, channelId, messageId) {
  return statements.setApprovalMessage.run({ postId, channelId, messageId }).changes > 0;
}

function getInstagramPost(postId) {
  return statements.getPost.get(postId) ?? null;
}

function getInstagramPostByMessage(messageId) {
  return statements.getPostByMessage.get(messageId) ?? null;
}

function publishInstagramPost(post) {
  return setPublished(post).changes > 0;
}

function rejectInstagramPost(postId) {
  return statements.setRejected.run(postId).changes > 0;
}

function deleteInstagramPost(postId) {
  return statements.deletePost.run(postId).changes > 0;
}

function toggleInstagramLike(postId, userId) {
  return {
    liked: !Boolean(statements.hasLike.get(postId, userId)),
    total: toggleLike(postId, userId),
  };
}

function addInstagramComment(postId, userId, body) {
  return Number(statements.addComment.run(postId, userId, body).lastInsertRowid);
}

function getInstagramCounts(postId) {
  return {
    likes: statements.likeCount.get(postId).count,
    comments: statements.commentCount.get(postId).count,
  };
}

module.exports = {
  addInstagramComment,
  createInstagramPendingPost,
  db,
  deleteInstagramPost,
  getInstagramCounts,
  getInstagramPost,
  getInstagramPostByMessage,
  logInstagramDatabaseError,
  publishInstagramPost,
  rejectInstagramPost,
  statements,
  toggleInstagramLike,
  updateApprovalMessage,
  upsertInstagramAccount,
};
