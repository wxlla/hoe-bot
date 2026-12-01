'use strict';

const { canUseCallPanel, sendCallPanel } = require('../call-management-ui');

async function executeCallCommand(message) {
  if (!/^h!call\s*$/i.test(message.content)) return false;

  // Permission failures are intentionally silent, per the command requirements.
  if (!canUseCallPanel(message.member, message.guild)) return true;

  try {
    await sendCallPanel(message);
  } catch (error) {
    console.error('[h!call] Falha ao enviar o painel Components V2:', {
      message: error?.message,
      code: error?.code,
      rawError: error?.rawError,
      stack: error?.stack,
    });
    await message.reply('Não foi possível enviar o painel de gerenciamento de call.').catch((replyError) => {
      console.error('[h!call] Falha ao informar erro no envio do painel:', {
        message: replyError?.message,
        code: replyError?.code,
        rawError: replyError?.rawError,
        stack: replyError?.stack,
      });
    });
  }

  return true;
}

module.exports = { executeCallCommand };
