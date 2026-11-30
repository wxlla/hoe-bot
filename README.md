# hoe-bot

Bot Discord em JavaScript com discord.js v14: comandos de moderação, lock/unlock, unban em massa e monitoramento de call.

## Comandos disponíveis

- `h!ban <menção/ID/nome/tag> [motivo]`
- `h!lock [motivo]` e `h!unlock [motivo]`
- `h!unban_all` (cargo Manager)
- Slash: `/ban`, `/lock` e `/unlock`

Para restaurar os handlers do bot depois de atualizar o código, reinicie o processo. Os comandos slash são publicados separadamente: configure `DISCORD_TOKEN`, `CLIENT_ID` e opcionalmente `GUILD_ID` no `.env`, depois execute `npm run deploy`. Para teste, `GUILD_ID` faz o registro no servidor indicado aparecer mais rápido. Convide o bot com os escopos `bot` e `applications.commands`.

Para prefixos, ative **Message Content Intent** no Discord Developer Portal e mantenha as intents privilegiadas necessárias habilitadas. O bot precisa das permissões adequadas para cada ação (por exemplo, Ban Members, Manage Channels, View Audit Log e permissões de leitura/envio nos canais).

Mantenha o token privado.
