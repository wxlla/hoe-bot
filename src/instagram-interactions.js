'use strict';

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  WebhookClient,
  PermissionFlagsBits,
} = require('discord.js');
const {
  INSTAGRAM_APPROVAL_CHANNEL_ID,
  INSTAGRAM_EMOJIS,
  INSTAGRAM_FEED_CHANNEL_ID,
  INSTAGRAM_MANAGER_ROLE_ID,
  MessageFlags,
  buildInstagramPostCard,
  buildListCard,
  buildPostInfoCard,
  logInstagramError,
} = require('./instagram-ui');
const {
  addInstagramComment,
  deleteInstagramPost,
  getInstagramAccount,
  getInstagramComments,
  getInstagramCounts,
  getInstagramLikes,
  getInstagramPost,
  getInstagramPostWithAccount,
  getInstagramSetting,
  logInstagramDatabaseError,
  publishInstagramPost,
  rejectInstagramPost,
  setInstagramSetting,
  toggleInstagramLike,
  upsertInstagramAccount,
} = require('./instagram-db');

const ACTION_ERROR = 'Ocorreu um erro ao processar esta ação do Insta.';
const WEBHOOK_NAME = 'Instagram Feed';

function getPostId(customId) {
  const match = String(customId).match(/^insta:(?:approve|reject|like|comment|options|likes|comments|trash):(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Interaction.member pode ser GuildMember (roles.cache) ou o objeto bruto da API (roles: string[]).
function isStaff(member, interaction) {
  const roles = member?.roles;
  const hasManagerRole = roles?.cache?.has?.(INSTAGRAM_MANAGER_ROLE_ID) ||
    (Array.isArray(roles) && roles.includes(INSTAGRAM_MANAGER_ROLE_ID));
  const hasManageGuild = interaction?.memberPermissions?.has?.(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has?.(PermissionFlagsBits.ManageGuild);
  return Boolean(hasManagerRole || hasManageGuild);
}

function toAccount(post) {
  return {
    user_id: post.user_id,
    handle: post.handle,
    display_name: post.display_name,
    avatar_url: post.avatar_url,
  };
}

function webhookFor(post) {
  if (!post?.webhook_id || !post?.webhook_token) throw new Error('Webhook do post não está configurado.');
  return new WebhookClient({ id: post.webhook_id, token: post.webhook_token });
}

async function getOrCreateFeedWebhook(client, channel) {
  const savedId = getInstagramSetting('feed_webhook_id');
  const savedToken = getInstagramSetting('feed_webhook_token');
  if (savedId && savedToken) return new WebhookClient({ id: savedId, token: savedToken });

  const existing = await channel.fetchWebhooks();
  const owned = existing.find((hook) => hook.name === WEBHOOK_NAME && hook.owner?.id === client.user.id && hook.token);
  if (owned) {
    setInstagramSetting('feed_webhook_id', owned.id);
    setInstagramSetting('feed_webhook_token', owned.token);
    return new WebhookClient({ id: owned.id, token: owned.token });
  }

  const created = await channel.createWebhook({
    name: WEBHOOK_NAME,
    reason: 'Publicações aprovadas do Instagram do bot',
  });
  if (!created.token) throw new Error('Discord não retornou o token do webhook criado.');
  setInstagramSetting('feed_webhook_id', created.id);
  setInstagramSetting('feed_webhook_token', created.token);
  return new WebhookClient({ id: created.id, token: created.token });
}

async function refreshFeedPost(client, postId) {
  const post = getInstagramPostWithAccount(postId);
  if (!post || post.status !== 'published' || !post.message_id) throw new Error('Post publicado não encontrado.');
  const counts = getInstagramCounts(postId);
  const webhook = webhookFor(post);
  await webhook.editMessage(post.message_id, {
    components: [buildInstagramPostCard({
      guild: client.guilds.cache.get(post.guild_id) || null,
      account: toAccount(post),
      mediaUrl: post.media_url,
      caption: post.caption,
      likes: counts.likes,
      comments: counts.comments,
      postId,
    })],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

async function cleanupApprovalMessage(client, post) {
  if (!post?.approval_channel_id || !post?.approval_message_id) return;
  try {
    const channel = await client.channels.fetch(post.approval_channel_id);
    const message = await channel?.messages?.fetch(post.approval_message_id);
    await message?.delete();
  } catch (err) {
    logInstagramError('Falha ao limpar o cartão de aprovação.', err);
  }
}

async function publishApprovedPost(client, interaction, post) {
  const channel = await client.channels.fetch(INSTAGRAM_FEED_CHANNEL_ID);
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
    throw new Error('Canal do feed inválido ou não encontrado.');
  }
  const webhook = await getOrCreateFeedWebhook(client, channel);
  const account = getInstagramAccount(post.user_id);
  if (!account) throw new Error('Conta do autor não encontrada no SQLite.');
  const sent = await webhook.send({
    username: `@${account.handle}`.slice(0, 80),
    avatarURL: account.avatar_url || undefined,
    components: [buildInstagramPostCard({
      guild: interaction.guild,
      account,
      mediaUrl: post.media_url,
      caption: post.caption,
      likes: 0,
      comments: 0,
      postId: post.id,
    })],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  const saved = publishInstagramPost({
    postId: post.id,
    feedChannelId: channel.id,
    webhookId: webhook.id,
    webhookToken: webhook.token,
    messageId: sent.id,
  });
  if (!saved) {
    await webhook.deleteMessage(sent.id).catch((err) => logInstagramError('Falha ao remover publicação duplicada.', err));
    throw new Error('A pendência já foi processada por outra interação.');
  }
}

async function deletePostAndMessage(client, post) {
  if (post.status === 'published' && post.message_id && post.webhook_id && post.webhook_token) {
    await webhookFor(post).deleteMessage(post.message_id);
  }
  deleteInstagramPost(post.id);
  await cleanupApprovalMessage(client, post);
}

function sendComponentsV2(interaction, components) {
  return interaction.reply({
    components,
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

async function handleButton(client, interaction) {
  // Use um padrão estrito: impede IDs malformados ou colisões com outros componentes.
  const match = String(interaction.customId).match(/^insta:(approve|reject|like|comment|options|likes|comments|trash):(\d+)$/);
  if (!match) return false;
  const [, action] = match;
  const postId = getPostId(interaction.customId);
  if (!postId) {
    await interaction.reply({ content: ACTION_ERROR, ephemeral: true });
    return true;
  }

  const post = getInstagramPost(postId);
  if (!post) {
    await interaction.reply({ content: 'Este post não existe mais.', ephemeral: true });
    return true;
  }

  if (action === 'approve' || action === 'reject') {
    if (!isStaff(interaction.member, interaction)) {
      await interaction.reply({ content: 'Apenas a staff pode analisar publicações.', ephemeral: true });
      return true;
    }
    if (post.status !== 'pending') {
      await interaction.reply({ content: 'Esta pendência já foi processada.', ephemeral: true });
      return true;
    }

    // Confirma a interação imediatamente antes de acessar SQLite, canais ou Webhooks.
    await interaction.deferUpdate();
    if (action === 'approve') {
      await publishApprovedPost(client, interaction, post);
    } else {
      const removed = rejectInstagramPost(post.id);
      if (!removed) throw new Error(`Pendência ${post.id} já processada ou removida.`);
    }
    await cleanupApprovalMessage(client, post);
    await interaction.followUp({
      content: action === 'approve' ? 'Publicação aprovada e enviada ao feed.' : 'Publicação recusada e removida da fila.',
      ephemeral: true,
    });
    return true;
  }

  if (action === 'like') {
    if (post.status !== 'published') throw new Error('O post não está publicado.');
    const user = interaction.user;
    upsertInstagramAccount({
      userId: user.id,
      handle: user.username || user.id,
      displayName: user.globalName || user.username || user.id,
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
    });
    await interaction.deferUpdate();
    toggleInstagramLike(post.id, user.id);
    await refreshFeedPost(client, post.id);
    return true;
  }

  if (action === 'comment') {
    if (post.status !== 'published') throw new Error('O post não está publicado.');
    const modal = new ModalBuilder().setCustomId(`insta:comment-submit:${post.id}`).setTitle('Comentar no post');
    const input = new TextInputBuilder().setCustomId('comment').setLabel('Seu comentário')
      .setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    await interaction.showModal(modal);
    return true;
  }

  if (action === 'options') {
    if (post.status !== 'published') throw new Error('O post não está publicado.');
    const account = getInstagramAccount(post.user_id);
    const counts = getInstagramCounts(post.id);
    await sendComponentsV2(interaction, [buildPostInfoCard({ guild: interaction.guild, post, account, likes: counts.likes, comments: counts.comments })]);
    return true;
  }

  if (action === 'likes' || action === 'comments') {
    if (post.status !== 'published') throw new Error('O post não está publicado.');
    if (action === 'likes') {
      const rows = getInstagramLikes(post.id);
      const lines = rows.slice(0, 40).map((row) => `• <@${row.user_id}> (@${row.handle})`);
      if (rows.length > 40) lines.push(`…e mais ${rows.length - 40}.`);
      await sendComponentsV2(interaction, [buildListCard(`Curtidas (${rows.length})`, lines)]);
    } else {
      const rows = getInstagramComments(post.id);
      const lines = rows.slice(-30).map((row) => `**@${row.handle}**: ${String(row.body).slice(0, 800)}`);
      if (rows.length > 30) lines.unshift(`Mostrando os 30 comentários mais recentes de ${rows.length}.`);
      await sendComponentsV2(interaction, [buildListCard(`Comentários (${rows.length})`, lines)]);
    }
    return true;
  }

  if (action === 'trash') {
    const allowed = post.user_id === interaction.user.id || isStaff(interaction.member, interaction);
    if (!allowed) {
      await interaction.reply({ content: 'Somente o autor do post ou a staff pode excluí-lo.', ephemeral: true });
      return true;
    }
    await interaction.deferUpdate();
    await deletePostAndMessage(client, post);
    if (interaction.isFromMessage()) {
      await interaction.message.delete().catch((err) => logInstagramError('Falha ao fechar painel após excluir post.', err));
    }
    return true;
  }

  return false;
}

async function handleCommentModal(client, interaction) {
  const [, action, postIdText] = interaction.customId.split(':');
  if (action !== 'comment-submit') return false;
  const postId = Number(postIdText);
  const post = getInstagramPost(postId);
  if (!post || post.status !== 'published') {
    await interaction.reply({ content: 'Este post não existe mais.', ephemeral: true });
    return true;
  }

  const user = interaction.user;
  upsertInstagramAccount({
    userId: user.id,
    handle: user.username || user.id,
    displayName: user.globalName || user.username || user.id,
    avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
  });
  const body = interaction.fields.getTextInputValue('comment').trim();
  if (!body) {
    await interaction.reply({ content: 'O comentário não pode ficar vazio.', ephemeral: true });
    return true;
  }
  addInstagramComment(post.id, user.id, body);
  await refreshFeedPost(client, post.id);
  await interaction.reply({ content: 'Comentário publicado.', ephemeral: true });
  return true;
}

async function handleInstagramInteraction(client, interaction) {
  try {
    if (interaction.isButton() && interaction.customId.startsWith('insta:')) {
      return await handleButton(client, interaction);
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith('insta:')) {
      return await handleCommentModal(client, interaction);
    }
    return false;
  } catch (err) {
    logInstagramDatabaseError('Falha ao tratar interação do Instagram.', err);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: ACTION_ERROR, ephemeral: true });
      } else {
        await interaction.reply({ content: ACTION_ERROR, ephemeral: true });
      }
    } catch (replyErr) {
      logInstagramError('Falha ao responder erro de interação.', replyErr);
    }
    return true;
  }
}

module.exports = { handleInstagramInteraction, isStaff };
