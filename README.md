# hoe-bot

Discord bot in JavaScript using discord.js v14 and SQLite.

## Instagram

Configure `instagram.uploadChannelId`, `instagram.approvalChannelId`, `instagram.feedChannelId`, and `instagram.managerRoleId` in `config.json` (or use the matching `INSTAGRAM_*` environment variables). The bot creates the SQLite database at `data/instagram.sqlite` and creates/reuses an Instagram Feed webhook in the feed channel. The webhook token is stored in this local database; keep the `data/` directory private and backed up.

The bot needs View Channel, Send Messages, Manage Messages, Manage Webhooks, and Embed Links permissions as applicable in the upload, approval, and feed channels. Enable the Message Content intent in the Discord Developer Portal.

A valid image or video attachment posted in the upload channel is submitted for staff approval. Approved posts are published using Components V2 and the submitter's display name/avatar. Likes, comments, and post records are persisted in SQLite.

Start with `npm start` after configuring `.env` and `config.json`.
