'use strict';

const config = require('../config.json');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

// Configure these IDs in config.json or override them with environment variables.
const INSTAGRAM_UPLOAD_CHANNEL_ID = process.env.INSTAGRAM_UPLOAD_CHANNEL_ID || config.instagram?.uploadChannelId || '';
const INSTAGRAM_APPROVAL_CHANNEL_ID = process.env.INSTAGRAM_APPROVAL_CHANNEL_ID || config.instagram?.approvalChannelId || '';
const INSTAGRAM_FEED_CHANNEL_ID = process.env.INSTAGRAM_FEED_CHANNEL_ID || config.instagram?.feedChannelId || '';
const INSTAGRAM_MANAGER_ROLE_ID = process.env.INSTAGRAM_MANAGER_ROLE_ID || config.instagram?.managerRoleId || '';
const INSTAGRAM_EMOJIS = {
  instagram: '1576343024516997190',
  like: '1576342684665123006',
  comment: '1576342563542278284',
  options: '1576344700661665822',
  trash: '1576344722576904373',
};

function logInstagramError(context, err) {
  console.error(`[instagram] ${context}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
  });
}

function emojiParts(guild, value, fallback) {
  const input = String(value ?? '').trim();
  const match = input.match(/^<(a?):([\w~]+):(\d{17,20})>$/);
  const id = match?.[3] || input.match(/^\d{17,20}$/)?.[0];
  if (!id) return { text: input || fallback, button: { name: input || fallback } };

  const cached = guild?.emojis?.cache?.get(id);
  if (!cached) return { text: fallback, button: { name: fallback } };

  const text = `<${cached.animated ? 'a' : ''}:${cached.name}:${cached.id}>`;
  return { text, button: { id: cached.id, name: cached.name, animated: cached.animated } };
}

function safeText(value, maxLength = 1800) {
  return String(value ?? '').slice(0, maxLength);
}

function buildApprovalCard(postId, account, mediaUrl, caption) {
  return new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('# Aprovação — Instagram'),
      new TextDisplayBuilder().setContent(`**Conta:** @${account.handle}\n**Usuário:** <@${account.user_id}>`),
      new TextDisplayBuilder().setContent(caption ? `**Legenda:** ${safeText(caption)}` : '**Legenda:** Sem legenda'),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mediaUrl)),
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`insta:approve:${postId}`).setLabel('Aprovar').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`insta:reject:${postId}`).setLabel('Recusar').setStyle(ButtonStyle.Danger),
      ),
    );
}

function buildInstagramPostCard({ guild, account, mediaUrl, caption, likes = 0, comments = 0, postId }) {
  const emoji = Object.fromEntries(
    Object.entries(INSTAGRAM_EMOJIS).map(([key, value]) => [key, emojiParts(guild, value, {
      instagram: '📷', like: '❤️', comment: '💬', options: '•••', trash: '🗑️',
    }[key])]),
  );

  const container = new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('# Instagram'))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`│ ${emoji.instagram.text} **@${account.handle || account.display_name}**`),
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mediaUrl)),
    );

  if (caption) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**@${account.handle || account.display_name}** ${safeText(caption)}`),
    );
  }

  return container
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`insta:like:${postId}`).setStyle(ButtonStyle.Secondary)
          .setEmoji(emoji.like.button).setLabel(String(likes)),
        new ButtonBuilder().setCustomId(`insta:comment:${postId}`).setStyle(ButtonStyle.Secondary)
          .setEmoji(emoji.comment.button).setLabel(String(comments)),
        new ButtonBuilder().setCustomId(`insta:options:${postId}`).setStyle(ButtonStyle.Secondary)
          .setEmoji(emoji.options.button),
        new ButtonBuilder().setCustomId(`insta:trash:${postId}`).setStyle(ButtonStyle.Danger)
          .setEmoji(emoji.trash.button),
      ),
    );
}

function buildPostInfoCard({ guild, post, account, likes, comments }) {
  const likeEmoji = emojiParts(guild, INSTAGRAM_EMOJIS.like, '❤️').text;
  const commentEmoji = emojiParts(guild, INSTAGRAM_EMOJIS.comment, '💬').text;
  const trashEmoji = emojiParts(guild, INSTAGRAM_EMOJIS.trash, '🗑️').button;

  return new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('# Informações do Post — hoe-bot'),
      new TextDisplayBuilder().setContent(
        `**Usuário:** <@${post.user_id}> (@${account.handle})\n${likeEmoji} **Curtidas:** ${likes}\n${commentEmoji} **Comentários:** ${comments}`,
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`insta:likes:${post.id}`).setLabel(`Ver Curtidas (${likes})`).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`insta:comments:${post.id}`).setLabel(`Ver Comentários (${comments})`).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`insta:trash:${post.id}`).setEmoji(trashEmoji).setLabel('Excluir').setStyle(ButtonStyle.Danger),
      ),
    );
}

function buildListCard(title, lines) {
  const body = lines.length ? lines.join('\n').slice(0, 3700) : 'Ainda não há registros.';
  return new ContainerBuilder()
    .setAccentColor(0x2b2d31)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${title}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
}

module.exports = {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_EMOJIS,
  INSTAGRAM_FEED_CHANNEL_ID,
  INSTAGRAM_MANAGER_ROLE_ID,
  INSTAGRAM_UPLOAD_CHANNEL_ID,
  MessageFlags,
  buildApprovalCard,
  buildInstagramPostCard,
  buildListCard,
  buildPostInfoCard,
  emojiParts,
  logInstagramError,
};
