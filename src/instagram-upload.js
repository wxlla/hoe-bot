'use strict';

const { ChannelType, Events, MessageFlags } = require('discord.js');
const {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_UPLOAD_CHANNEL_ID,
  MessageFlags: ComponentFlags,
  buildApprovalCard,
  logInstagramError,
} = require('./instagram-ui');
const {
  createInstagramPendingPost,
  logInstagramDatabaseError,
  updateApprovalMessage,
  upsertInstagramAccount,
} = require('./instagram-db');

function getValidAttachment(message) {
  return message.attachments.find((attachment) =>
    attachment.contentType?.startsWith('image/') || attachment.contentType?.startsWith('video/'),
  ) ?? null;
}

async function attachInstagramUploadListener(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.guild || message.channelId !== INSTAGRAM_UPLOAD_CHANNEL_ID) return;

    try {
      const attachment = getValidAttachment(message);
      if (!attachment) {
        await message.reply('Envie uma imagem ou vídeo válido neste canal.').catch((err) => {
          logInstagramError('Não foi possível informar mídia inválida.', err);
        });
        return;
      }

      const account = upsertInstagramAccount({
        userId: message.author.id,
        handle: message.author.username || message.author.id,
        displayName: message.member?.displayName || message.author.globalName || message.author.username,
        avatarUrl: message.author.displayAvatarURL({ extension: 'png', size: 256 }),
      });
      const caption = message.content?.trim() || '';
      const postId = createInstagramPendingPost({
        userId: account.user_id,
        mediaUrl: attachment.url,
        caption,
        approvalChannelId: INSTAGRAM_APPROVAL_CHANNEL_ID,
      });

      const approvalChannel = await message.guild.channels.fetch(INSTAGRAM_APPROVAL_CHANNEL_ID);
      if (!approvalChannel || approvalChannel.type !== ChannelType.GuildText) {
        throw new Error('Canal de aprovação inválido ou não encontrado.');
      }

      const approvalMessage = await approvalChannel.send({
        components: [buildApprovalCard(postId, account, attachment.url, caption)],
        flags: ComponentFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
      updateApprovalMessage(postId, approvalChannel.id, approvalMessage.id);
    } catch (err) {
      logInstagramDatabaseError('Falha ao processar nova mídia do Instagram.', err);
      await message.reply('Não foi possível enviar esta mídia para aprovação.').catch((replyErr) => {
        logInstagramError('Falha ao avisar sobre erro de upload.', replyErr);
      });
    } finally {
      // A mensagem do usuário não permanece no canal de envio, inclusive em caso de erro.
      await message.delete().catch((err) => {
        logInstagramError('Não foi possível limpar a mensagem de envio.', err);
      });
    }
  });
}

module.exports = { attachInstagramUploadListener, getValidAttachment };
