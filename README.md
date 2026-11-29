# hoe-bot

Bot Discord em JavaScript com discord.js v14, monitoramento de call e comandos de moderação.

## Lock/Unlock — Parte 1

Criada a base compartilhada em `src/lock.js`: validação de staff/cargo configurável, checagem de `ManageChannels` do bot, aplicação de overwrite para bloquear/desbloquear mensagens e cartão Components V2 com emojis personalizados. A integração dos prefixos `h!lock`/`h!unlock` e slash `/lock`/`/unlock` será adicionada na Parte 2.

Configure `lockStaffRoleId` em `config.json` com o ID do cargo da staff. Se deixar vazio, membros com `ManageChannels` ou `Administrator` podem usar. Os erros de lock registram `message`, `code` e `rawError` no console.

## Banimento

- `h!ban <menção/ID/nome/tag> [motivo]`
- `/ban usuario:<usuário> motivo:<opcional>`
- Motivo padrão: `Não informado`.

Para registrar comandos de barra, configure as variáveis do `.env` e execute `npm run deploy`. Nunca compartilhe o token do bot.
