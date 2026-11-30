const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  MessageFlags,
} = require('discord.js');

const INSTAGRAM_UPLOAD_CHANNEL_ID = 'COLOQUE_AQUI_CHANNEL_ENVIO_FOTOS';
const INSTAGRAM_APPROVAL_CHANNEL_ID = 'COLOQUE_AQUI_CHANNEL_APROVACAO_STAFF';
const INSTAGRAM_FEED_CHANNEL_ID = 'COLOQUE_AQUI_CHANNEL_FEED';
const INSTAGRAM_MANAGER_ROLE_ID = '1540876666929287318';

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
    stack: err?.stack,
  });
}

function resolveInstagramEmoji(guild, value, fallback = '•') {
  try {
    const input = String(value ?? '').trim();
    const match = input.match(/^<(a)?:([\w~]+):(\d{17,20})>$/);
    const id = match?.[3] ?? input.match(/^\d{17,20}$/)?.[0];

    if (!id) return input || fallback;

    const emoji = guild?.emojis?.cache?.get(id);
    if (emoji) {
      return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
    }

    return `<${match?.[1] ? 'a' : ''}:${match?.[2] ?? 'icon'}:${id}>`;
  } catch (err) {
    logInstagramError('Falha ao resolver emoji; usando fallback.', err);
    return fallback;
  }
}

function buildApprovalCard(post, account, mediaUrl, caption) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('# Aprovação — Instagram'),
      new TextDisplayBuilder().setContent(`**Conta:** @${account.handle}\n**Usuário:** <@${account.user_id}>`),
      new TextDisplayBuilder().setContent(caption ? `**Legenda:** ${caption}` : '**Legenda:** Sem legenda'),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mediaUrl)),
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`insta:approve:${post}`)
          .setLabel('Aprovar')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`insta:reject:${post}`)
          .setLabel('Recusar')
          .setStyle(ButtonStyle.Danger),
      ),
    );

  return container;
}

function buildInstagramPostCard({ guild, account, mediaUrl, caption, likes = 0, comments = 0, postId }) {
  const instagram = resolveInstagramEmoji(guild, INSTAGRAM_EMOJIS.instagram, '📷');
  const like = resolveInstagramEmoji(guild, INSTAGRAM_EMOJIS.like, '❤️');
  const comment = resolveInstagramEmoji(guild, INSTAGRAM_EMOJIS.comment, '💬');
  const options = resolveInstagramEmoji(guild, INSTAGRAM_EMOJIS.options, '•••');
  const trash = resolveInstagramEmoji(guild, INSTAGRAM_EMOJIS.trash, '🗑️');

  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('# Instagram'))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`│ ${instagram} **@${account.handle}**`),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mediaUrl)),
    );

  if (caption) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**@${account.handle}** ${caption}`),
    );
  }

  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`insta:like:${postId}`)
          .setStyle(ButtonStyle.Secondary)
          .setEmoji({ id: null, name: like.includes(':') ? like : like })
          .setLabel(`${likes}`),
        new ButtonBuilder()
          .setCustomId(`insta:comment:${postId}`)
          .setStyle(ButtonStyle.Secondary)
          .setEmoji({ id: null, name: comment.includes(':') ? comment : comment })
          .setLabel(`${comments}`),
        new ButtonBuilder()
          .setCustomId(`insta:options:${postId}`)
          .setStyle(ButtonStyle.Secondary)
          .setEmoji({ id: null, name: options.includes(':') ? options : options }),
        new ButtonBuilder()
          .setCustomId(`insta:trash:${postId}`)
          .setStyle(ButtonStyle.Danger)
          .setEmoji({ id: null, name: trash.includes(':') ? trash : trash }),
      ),
    );

  return container;
}

module.exports = {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_EMOJIS,
  INSTAGRAM_FEED_CHANNEL_ID,
  INSTAGRAM_MANAGER_ROLE_ID,
  INSTAGRAM_UPLOAD_CHANNEL_ID,
  buildApprovalCard,
  buildInstagramPostCard,
  logInstagramError,
  resolveInstagramEmoji,
  MessageFlags,
};
