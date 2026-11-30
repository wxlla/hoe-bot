const { Events, MessageFlags } = require('discord.js');
const {
  buildCancelledCard,
  buildConfirmationCard,
  buildEmptyCard,
  buildResultCard,
  logUnbanAllError,
} = require('./unban-all-ui');

const BANNED_FETCH_LIMIT = 1000;

function isManager(member, config) {
  const managerRoleId = config?.unbanAll?.managerRoleId ?? '1540876666929287318';
  return Boolean(member?.roles?.cache?.has(managerRoleId));
}

async function denyNonManager(interaction) {
  const denied = 'Apenas membros com o cargo **Manager** podem usar esta ação.';
  if (interaction.replied || interaction.deferred) {
    await interaction.editReply({ content: denied, components: [] }).catch(() => {});
  } else {
    await interaction.reply({ content: denied, ephemeral: true }).catch(() => {});
  }
}

async function attachUnbanAllListener(client, config) {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.guild) return;
    if (!/^h!unban_all(?:\s*$)/i.test(message.content)) return;

    if (!isManager(message.member, config)) {
      await message.reply('Apenas membros com o cargo **Manager** podem usar `h!unban_all`.').catch((err) => {
        logUnbanAllError('Falha ao negar acesso no comando de prefixo.', err);
      });
      return;
    }

    try {
      const bans = await message.guild.bans.fetch({ limit: BANNED_FETCH_LIMIT });
      const count = bans.size;

      if (count === 0) {
        await message.channel.send({
          components: [buildEmptyCard({ guild: message.guild, config })],
          flags: MessageFlags.IsComponentsV2,
        });
        return;
      }

      await message.channel.send({
        components: [buildConfirmationCard({ guild: message.guild, count, config })],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (err) {
      logUnbanAllError('Falha ao buscar a lista de banidos.', err);
      await message.reply('Não foi possível consultar a lista de banidos.').catch(() => {});
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isButton()) return;
    if (!['unban_all:confirm', 'unban_all:cancel'].includes(interaction.customId)) return;

    if (!interaction.inGuild() || !isManager(interaction.member, config)) {
      await denyNonManager(interaction);
      return;
    }

    try {
      if (interaction.customId === 'unban_all:cancel') {
        await interaction.update({
          components: [buildCancelledCard({ guild: interaction.guild, config })],
          flags: MessageFlags.IsComponentsV2,
        });
        return;
      }

      await interaction.deferUpdate();
      const bans = await interaction.guild.bans.fetch({ limit: BANNED_FETCH_LIMIT });

      if (bans.size === 0) {
        await interaction.editReply({
          components: [buildEmptyCard({ guild: interaction.guild, config })],
          flags: MessageFlags.IsComponentsV2,
        });
        return;
      }

      let successCount = 0;
      for (const [userId] of bans) {
        try {
          await interaction.guild.members.unban(userId, 'Comando h!unban_all por Manager');
          successCount += 1;
        } catch (err) {
          logUnbanAllError(`Falha ao desbanir o usuário ${userId}.`, err);
        }
      }

      await interaction.editReply({
        components: [buildResultCard({ guild: interaction.guild, count: successCount, config })],
        flags: MessageFlags.IsComponentsV2,
      });
    } catch (err) {
      logUnbanAllError('Falha na execução do desbanimento em massa.', err);

      if (interaction.deferred) {
        await interaction.editReply({
          content: 'Não foi possível concluir o desbanimento em massa.',
          components: [],
        }).catch(() => {});
      } else {
        await interaction.reply({
          content: 'Não foi possível concluir o desbanimento em massa.',
          ephemeral: true,
        }).catch(() => {});
      }
    }
  });
}

module.exports = { attachUnbanAllListener, isManager };
