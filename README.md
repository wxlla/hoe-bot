# hoe-bot

Base personalizável para o bot do seu servidor Discord. **Ainda não há comandos ou funcionalidades de servidor implementados** — você vai me dizer quais quer criar.

## Base pronta

- Inicialização com `discord.js` e Node.js 20+.
- Configuração do nome do servidor, cor de destaque e emojis em `config.json`.
- Utilitários para montar mensagens com **Components V2** e interpretar emojis Unicode ou personalizados.
- Estrutura pronta para adicionar os comandos e recursos que você especificar depois.

## Configuração

1. Crie uma aplicação e um bot no [Discord Developer Portal](https://discord.com/developers/applications).
2. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN`.
3. Ajuste `config.json` e instale/inicie o bot:

   ```bash
   npm install
   npm start
   ```

Convide o bot para o servidor com os escopos e permissões que as funcionalidades futuras precisarem. Nunca compartilhe ou publique seu token.

## Emojis personalizados

Você pode guardar emojis em `config.json` como Unicode ou usar a forma textual de emoji personalizado, por exemplo `<:nome:123456789012345678>` ou `<a:nome:123456789012345678>` para animado. O utilitário em `src/components.js` converte esses formatos para os dados aceitos pelo discord.js.

## Próximos passos

Quando quiser, envie cada comando ou recurso que deseja, incluindo o nome, o que deve fazer, quem pode usar e como deve aparecer. Vou implementar somente o que você pedir.

> Se o comando `/ticket` da versão anterior já tiver sido registrado no Discord, esta atualização do código não o remove automaticamente do servidor. Ele deve ser removido da aplicação no Discord Developer Portal antes de uso.
