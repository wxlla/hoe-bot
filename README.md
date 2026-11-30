## Diagnóstico e inicialização

1. Na raiz do projeto, crie `.env` usando `.env.example` e preencha `DISCORD_TOKEN` real. Para publicar comandos slash, configure também `CLIENT_ID` e opcionalmente `GUILD_ID`.
2. Execute `npm install`, depois `npm run deploy` e `npm start`.
3. Para `h!ban` e outros prefixos, habilite **Message Content Intent** no Discord Developer Portal (Bot → Privileged Gateway Intents). Habilite também **Server Members Intent** para buscas de membros por nome.
4. Se a conexão falhar, o processo agora imprime os campos `message`, `code` e `rawError` para facilitar o diagnóstico.
