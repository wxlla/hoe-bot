const { Events, ChannelType, PermissionFlagsBits } = require('discord.js');
const {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_UPLOAD_CHANNEL_ID,
  buildApprovalCard,
  logInstagramError,
  MessageFlags,
} = require('./instagram-ui');
const {
  createInstagramPendingPost,
  updateApprovalMessage,
  upsertInstagramAccount,
  getInstagramPost,
  rejectInstagramPost,
  logInstagramDatabaseError,
} = require('./instagram-db');

function getValidAttachment(message) {
  return message.attachments.find((attachment) =>
    attachment.contentType?.startsWith('image/') ||
    attachment.contentType?.startsWith('video/') ||
    attachment.url,
  );
}

function isManager(member) {
  return Boolean(member?.roles?.cache?.has('1540876666929287318'));
}

async function attachInstagramUploadListener(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.guild) return;
    if (message.channelId !== INSTAGRAM_UPLOAD_CHANNEL_ID) return;

    try {
      const attachment = getValidAttachment(message);
      if (!attachment) {
        await message.reply('Envie uma imagem ou vídeo válido no canal de fotos.').catch((err) => {
          logInstagramError('Falha ao informar mídia inválida.', err);
        });
        return;
      }

      const account = upsertInstagramAccount({
        userId: message.author.id,
        handle: message.author.username,
        displayName: message.member?.displayName ?? message.author.username,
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
        flags: MessageFlags.IsComponentsV2,
      });

      updateApprovalMessage(postId, approvalChannel.id, approvalMessage.id);

      // Mantém o canal de envio limpo depois que a publicação foi processada.
      await message.delete().catch((err) => {
        logInstagramError('Não foi possível apagar a mensagem do canal de envio.', err);
      });
    } catch (err) {
      logInstagramDatabaseError('Falha ao processar nova mídia do Instagram.', err);
      await message.reply('Não foi possível enviar esta mídia para aprovação.').catch((replyErr) => {
        logInstagramError('Falha ao responder erro de upload do Instagram.', replyErr);
      });
    }
  });
}

module.exports = { attachInstagramUploadListener, getValidAttachment, isManager };
