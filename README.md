# hoe-bot

Bot Discord em JavaScript com discord.js v14, monitoramento de call e comando de banimento `h!ban` e `/ban`.

## Banimento

- `h!ban <menção/ID/nome/tag> [motivo]`
- `/ban usuario:<usuário> motivo:<opcional>`
- Motivo padrão: `Não informado`.
- Verifica a permissão `BanMembers`, a hierarquia do bot e a do moderador.
- Tenta avisar o usuário por DM usando um container Components V2 antes de banir. Se a DM estiver fechada, o banimento continua.
- A confirmação é enviada no canal do comando.

Para usar a pesquisa por nome no prefixo, ative **Server Members Intent** e **Message Content Intent** no Discord Developer Portal. O prefixo usa `h!`. Para usuários que não estão no servidor, use o ID.

## Registrar o comando de barra

Configure `DISCORD_TOKEN`, `CLIENT_ID` e opcionalmente `GUILD_ID` no `.env`, depois rode:

```bash
npm install
npm run deploy
npm start
```

Convide o bot com os escopos `bot` e `applications.commands`, e conceda a ele `Ban Members`. O bot também precisa estar acima do alvo na hierarquia de cargos. Nunca compartilhe o token.

O bot mantém o listener de call existente. Os eventos de call continuam sendo registrados no console até a etapa de envio dos cards Components V2 ser concluída.
