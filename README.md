# hoe-bot

Bot Discord em JavaScript com discord.js v14.

## Comandos de moderação

### Banimento

- `h!ban <menção/ID/nome/tag> [motivo]`
- `/ban usuario:<usuário> motivo:<opcional>`
- Motivo padrão: `Não informado`.

### Lock / Unlock

- `h!lock [motivo]`
- `h!unlock [motivo]`
- `/lock motivo:<opcional>`
- `/unlock motivo:<opcional>`

Somente membros com cargo configurado em `lockStaffRoleId`, `ManageChannels` ou `Administrator` podem usar Lock/Unlock. O bot também precisa de `ManageChannels` no canal. As ações exibem um container Components V2 com títulos, separador e linhas de Autor e Motivo.

Configure `lockStaffRoleId` em `config.json`; deixe vazio para aceitar apenas permissões de moderação.

## Registro e execução

```bash
npm install
npm run deploy
npm start
```

Configure `DISCORD_TOKEN`, `CLIENT_ID` e opcionalmente `GUILD_ID` no `.env`. Ative os intents `Guild Messages` e `Message Content` para o prefixo. Nunca compartilhe o token.
