'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { ChannelType, Events, AttachmentBuilder } = require('discord.js');
const {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_UPLOAD_CHANNEL_ID,
  MessageFlags,
  buildApprovalCard,
  logInstagramError,
} = require('./instagram-ui');
const {
  createInstagramPendingPost,
  logInstagramDatabaseError,
  rejectInstagramPost,
  updateApprovalMessage,
  updateInstagramPostMedia,
  upsertInstagramAccount,
} = require('./instagram-db');

const MEDIA_DIRECTORY = path.join(__dirname, '..', 'data', 'instagram-media');
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
]);

function getValidAttachment(message) {
  return message.attachments.find((attachment) =>
    ALLOWED_IMAGE_TYPES.has(attachment.contentType) &&
    /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\//i.test(attachment.url),
  ) ?? null;
}

async function downloadImage(attachment) {
  if (attachment.size > MAX_MEDIA_BYTES) throw new Error('A imagem excede o limite de 20 MB.');
  const response = await fetch(attachment.url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Download da imagem falhou (HTTP ${response.status}).`);
  const contentType = response.headers.get('content-type')?.split(';')[0]?.toLowerCase();
  const extension = ALLOWED_IMAGE_TYPES.get(contentType);
  if (!extension) throw new Error(`Tipo de imagem não suportado: ${contentType || 'desconhecido'}.`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) throw new Error('A imagem está vazia ou excede 20 MB.');

  await fs.mkdir(MEDIA_DIRECTORY, { recursive: true });
  const filename = `instagram-${Date.now()}-${crypto.randomUUID()}${extension}`;
  const mediaPath = path.join(MEDIA_DIRECTORY, filename);
  await fs.writeFile(mediaPath, buffer, { flag: 'wx' });
  return { buffer, filename, mediaPath };
}

async function attachInstagramUploadListener(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.guild || message.channelId !== INSTAGRAM_UPLOAD_CHANNEL_ID) return;

    let pendingPostId = null;
    try {
      const attachment = getValidAttachment(message);
      if (!attachment) {
        await message.reply('Envie uma imagem JPG, PNG, GIF ou WebP válida neste canal.').catch((err) => {
          logInstagramError('Não foi possível informar mídia inválida.', err);
        });
        return;
      }

      const media = await downloadImage(attachment);
      const account = upsertInstagramAccount({
        userId: message.author.id,
        handle: message.author.username || message.author.id,
        displayName: message.member?.displayName || message.author.globalName || message.author.username || message.author.id,
        avatarUrl: message.author.displayAvatarURL({ extension: 'png', size: 256 }),
      });
      const caption = message.content?.trim() || '';
      pendingPostId = createInstagramPendingPost({
        userId: account.user_id,
        mediaUrl: attachment.url,
        caption,
        approvalChannelId: INSTAGRAM_APPROVAL_CHANNEL_ID,
      });
      updateInstagramPostMedia(pendingPostId, media.mediaPath, media.filename);

      const approvalChannel = await message.guild.channels.fetch(INSTAGRAM_APPROVAL_CHANNEL_ID);
      if (!approvalChannel || approvalChannel.type !== ChannelType.GuildText) {
        throw new Error('Canal de aprovação inválido ou não encontrado.');
      }

      const approvalMessage = await approvalChannel.send({
        components: [buildApprovalCard(pendingPostId, account, `attachment://${media.filename}`, caption)],
        files: [new AttachmentBuilder(media.buffer, { name: media.filename })],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
      updateApprovalMessage(pendingPostId, approvalChannel.id, approvalMessage.id);
    } catch (err) {
      logInstagramDatabaseError('upload_midia_aprovacao', err);
      if (pendingPostId) {
        try {
          rejectInstagramPost(pendingPostId);
        } catch (cleanupErr) {
          logInstagramDatabaseError('limpar_pendencia_upload', cleanupErr);
        }
      }
      await message.reply('Não foi possível enviar esta imagem para aprovação.').catch((replyErr) => {
        logInstagramError('Falha ao avisar sobre erro de upload.', replyErr);
      });
    } finally {
      await message.delete().catch((err) => {
        logInstagramError('Não foi possível limpar a mensagem de envio.', err);
      });
    }
  });
}

module.exports = { attachInstagramUploadListener, downloadImage, getValidAttachment };
