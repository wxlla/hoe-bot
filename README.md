# hoe-bot

Bot inicial personalizável para Discord, com painel de suporte construído usando **Components V2** e suporte a emojis personalizados.

## O que já está pronto

- Comando `/ticket painel` para publicar o painel de suporte.
- Painel e mensagem inicial do ticket feitos com Components V2.
- Botão para abrir um canal privado por ticket; evita tickets duplicados do mesmo membro.
- Botão para fechar o ticket, que arquiva o canal removendo o acesso do autor (não apaga mensagens).
- Nome, cor, cargo de suporte, categoria e emojis configuráveis em `config.json`.

## Configuração

1. Instale Node.js 20 ou superior.
2. Crie uma aplicação e um bot no [Discord Developer Portal](https://discord.com/developers/applications).
3. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN` e `CLIENT_ID`. Durante o desenvolvimento, informe também o `GUILD_ID` para registrar o comando imediatamente no seu servidor.
4. Edite `config.json`. `supportRoleId` e `ticketCategoryId` são opcionais; para preenchê-los, ative o Modo Desenvolvedor do Discord e copie os IDs correspondentes.
5. Convide o bot com os escopos `bot` e `applications.commands`. Ele precisa poder ver o servidor, enviar mensagens e gerenciar canais. Dê ao cargo do bot a permissão **Gerenciar canais**.
6. Execute:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

7. No servidor, use `/ticket painel` (é necessário ter **Gerenciar servidor**).

Sem `GUILD_ID`, o comando é registrado globalmente e pode levar algum tempo para aparecer. Mantenha `.env` privado e nunca publique o token do bot.

## Emojis personalizados

Em `config.json`, informe o emoji padrão em Unicode ou cole a forma textual do emoji personalizado, por exemplo `:nome:123456789012345678` ou `<:nome:123456789012345678>`. Para emojis animados, use `<a:nome:123456789012345678>`. O bot precisa conseguir usar o emoji no servidor onde o painel será publicado.

## Personalização

Altere `serverName`, `ticketDescription`, `accentColor`, `ticketOpenEmoji` e `ticketCloseEmoji` em `config.json`. O código fica em `src/`; os comandos de barra ficam em `src/commands/`.
