'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  WebhookClient,
  AttachmentBuilder,
  PermissionFlagsBits,
} = require('discord.js');
const {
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
const MEDIA_DIRECTORY = path.resolve(__dirname, '..', 'data', 'instagram-media');
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const CDN_HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net']);

function logStageError(stage, err, postId) {
  console.error(`[instagram:aprovar] etapa=${stage} post=${postId}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError,
  });
}

function getPostId(customId) {
  const match = String(customId).match(/^insta:(?:approve|reject|like|comment|options|likes|comments|trash):(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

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

  const permissions = channel.permissionsFor(client.user);
  if (!permissions?.has(PermissionFlagsBits.ManageWebhooks)) {
    throw new Error('Falta a permissão Gerenciar Webhooks no canal do feed.');
  }
  const created = await channel.createWebhook({ name: WEBHOOK_NAME, reason: 'Publicações aprovadas do Instagram do bot' });
  if (!created.token) throw new Error('Discord não retornou o token do webhook criado.');
  setInstagramSetting('feed_webhook_id', created.id);
  setInstagramSetting('feed_webhook_token', created.token);
  return new WebhookClient({ id: created.id, token: created.token });
}

function safeFilename(value) {
  const filename = path.basename(String(value || 'instagram-image.png')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return filename || 'instagram-image.png';
}

async function readPostImage(post) {
  if (post.media_path) {
    const resolved = path.resolve(post.media_path);
    if (!resolved.startsWith(`${MEDIA_DIRECTORY}${path.sep}`)) {
      throw new Error('O caminho da imagem salvo no post é inválido.');
    }
    const buffer = await fs.readFile(resolved);
    if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) throw new Error('Imagem local vazia ou maior que 20 MB.');
    return { buffer, filename: safeFilename(post.media_filename || path.basename(resolved)) };
  }

  // Compatibilidade com pendências antigas sem arquivo local: só aceita hosts CDN do Discord.
  const url = new URL(post.media_url);
  if (url.protocol !== 'https:' || !CDN_HOSTS.has(url.hostname)) {
    throw new Error('A pendência não tem imagem local e o URL de mídia não é um CDN seguro do Discord.');
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Download da imagem falhou (HTTP ${response.status}).`);
  const contentType = response.headers.get('content-type')?.split(';')[0].toLowerCase();
  const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };
  const extension = extensions[contentType];
  if (!extension) throw new Error(`Tipo de mídia não suportado: ${contentType || 'desconhecido'}.`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_MEDIA_BYTES) throw new Error('Imagem vazia ou maior que 20 MB.');
  return { buffer, filename: `instagram-${post.id}${extension}` };
}

async function refreshFeedPost(client, postId) {
  const post = getInstagramPostWithAccount(postId);
  if (!post || post.status !== 'published' || !post.message_id) throw new Error('Post publicado não encontrado.');
  const counts = getInstagramCounts(postId);
  await webhookFor(post).editMessage(post.message_id, {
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

async function publishApprovedPost(client, interaction, post, account) {
  let stage = 'etapa_1_db';
  try {
    // Account came from the joined pending-post lookup; recover from Discord if old data is incomplete.
    const discordUser = await client.users.fetch(post.user_id).catch((err) => {
      logInstagramError('Fallback de usuário do autor falhou.', err);
      return null;
    });
    const username = String(account?.handle || discordUser?.username || post.user_id).slice(0, 80);
    const avatarURL = account?.avatar_url || discordUser?.displayAvatarURL({ extension: 'png', size: 256 }) || undefined;
    const safeAccount = {
      user_id: post.user_id,
      handle: account?.handle || discordUser?.username || post.user_id,
      display_name: account?.display_name || discordUser?.globalName || discordUser?.username || post.user_id,
      avatar_url: avatarURL,
    };

    stage = 'etapa_2_preparar_midia';
    const media = await readPostImage(post);

    stage = 'etapa_3_obter_webhook';
    if (!INSTAGRAM_FEED_CHANNEL_ID || INSTAGRAM_FEED_CHANNEL_ID.startsWith('COLOQUE_AQUI')) {
      throw new Error('INSTAGRAM_FEED_CHANNEL_ID não foi configurado com um ID de canal válido.');
    }
    const channel = await client.channels.fetch(INSTAGRAM_FEED_CHANNEL_ID);
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
      throw new Error(`Canal de feed inválido ou inacessível: ${INSTAGRAM_FEED_CHANNEL_ID}.`);
    }
    const webhook = await getOrCreateFeedWebhook(client, channel);

    stage = 'etapa_4_enviar_feed';
    const sent = await webhook.send({
      username,
      avatarURL,
      files: [new AttachmentBuilder(media.buffer, { name: media.filename })],
      components: [buildInstagramPostCard({
        guild: interaction.guild,
        account: safeAccount,
        mediaUrl: `attachment://${media.filename}`,
        caption: post.caption,
        likes: 0,
        comments: 0,
        postId: post.id,
      })],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });

    stage = 'etapa_5_salvar_post';
    const saved = publishInstagramPost({
      postId: post.id,
      feedChannelId: channel.id,
      webhookId: webhook.id,
      webhookToken: webhook.token,
      messageId: sent.id,
    });
    if (!saved) {
      await webhook.deleteMessage(sent.id).catch((err) => logInstagramError('Falha ao remover envio não registrado.', err));
      throw new Error(`SQLite não atualizou o post ${post.id}; a pendência pode já ter sido processada.`);
    }

    return { webhook, sent };
  } catch (err) {
    logStageError(stage, err, post.id);
    err.instagramStage = stage;
    throw err;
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

async function replyApprovalFailure(interaction, stage, err) {
  const reason = `${err?.code ? `${err.code}: ` : ''}${err?.message || 'erro desconhecido'}`.slice(0, 350);
  const response = `Falha em ${stage}: ${reason}`;
  try {
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: response, ephemeral: true });
    else await interaction.reply({ content: response, ephemeral: true });
  } catch (replyErr) {
    logInstagramError('Falha ao exibir erro de aprovação ao staff.', replyErr);
  }
}

async function handleApprovalButton(client, interaction, action, postId) {
  let stage = 'buscar_pendencia';
  let pending = null;
  try {
    if (!isStaff(interaction.member, interaction)) {
      await interaction.reply({ content: 'Apenas a staff pode analisar publicações.', ephemeral: true });
      return true;
    }

    // Confirma a interação primeiro para não expirar enquanto buscamos SQLite/webhook.
    if (!interaction.deferred && !interaction.replied) {
      stage = 'defer_interacao';
      await interaction.deferUpdate();
    }

    stage = 'buscar_pendencia';
    pending = getInstagramPostWithAccount(postId);
    if (!pending || pending.status !== 'pending') {
      await interaction.followUp({ content: 'Esta pendência não existe mais ou já foi processada.', ephemeral: true });
      return true;
    }

    if (action === 'reject') {
      stage = 'remover_pendencia';
      const removed = rejectInstagramPost(postId);
      if (!removed) throw new Error('SQLite não removeu a pendência (já processada?).');
      stage = 'limpar_aprovacao';
      await interaction.message.delete();
      await interaction.followUp({ content: 'Publicação recusada e removida da fila.', ephemeral: true });
      return true;
    }

    await publishApprovedPost(client, interaction, pending, toAccount(pending));

    // A aprovação só é removida depois do webhook enviar e do SQLite registrar a mensagem.
    stage = 'etapa_4_apagar_aprovacao';
    try {
      await interaction.message.delete();
    } catch (err) {
      logStageError(stage, err, postId);
      await cleanupApprovalMessage(client, pending);
    }
    await interaction.followUp({ content: 'Publicação aprovada e enviada ao feed.', ephemeral: true });
    return true;
  } catch (err) {
    const failedStage = err?.instagramStage || stage;
    logStageError(failedStage, err, postId);
    await replyApprovalFailure(interaction, failedStage, err);
    return true;
  }
}

async function handleButton(client, interaction) {
  const match = String(interaction.customId).match(/^insta:(approve|reject|like|comment|options|likes|comments|trash):(\d+)$/);
  if (!match) return false;
  const [, action] = match;
  const postId = getPostId(interaction.customId);
  if (!postId) {
    await interaction.reply({ content: ACTION_ERROR, ephemeral: true });
    return true;
  }

  if (action === 'approve' || action === 'reject') {
    return handleApprovalButton(client, interaction, action, postId);
  }

  const post = getInstagramPost(postId);
  if (!post) {
    await interaction.reply({ content: 'Este post não existe mais.', ephemeral: true });
    return true;
  }

  if (action === 'like') {
    if (post.status !== 'published') throw new Error('O post não está publicado.');
    const user = interaction.user;
    upsertInstagramAccount({ userId: user.id, handle: user.username || user.id,
      displayName: user.globalName || user.username || user.id,
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }) });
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
    if (interaction.isFromMessage()) await interaction.message.delete().catch((err) => logInstagramError('Falha ao fechar painel após excluir post.', err));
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
  upsertInstagramAccount({ userId: user.id, handle: user.username || user.id,
    displayName: user.globalName || user.username || user.id,
    avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }) });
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
    if (interaction.isButton() && interaction.customId.startsWith('insta:')) return await handleButton(client, interaction);
    if (interaction.isModalSubmit() && interaction.customId.startsWith('insta:')) return await handleCommentModal(client, interaction);
    return false;
  } catch (err) {
    logInstagramDatabaseError('Falha ao tratar interação do Instagram.', err);
    try {
      if (interaction.deferred || interaction.replied) await interaction.followUp({ content: ACTION_ERROR, ephemeral: true });
      else await interaction.reply({ content: ACTION_ERROR, ephemeral: true });
    } catch (replyErr) {
      logInstagramError('Falha ao responder erro de interação.', replyErr);
    }
    return true;
  }
}

module.exports = { handleInstagramInteraction, isStaff };
