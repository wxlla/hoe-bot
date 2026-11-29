# hoe-bot

Base personalizável para o bot do seu servidor Discord. Recursos são implementados conforme você os solicita.

## Recurso atual: monitoramento de call (Parte 1)

- Escuta mudanças reais de canal por `voiceStateUpdate` (entrar, sair ou trocar de call).
- Consulta Audit Log para distinguir saída espontânea de desconexão manual e movimentação por moderador.
- Trata erros da API/permissão `ViewAuditLog` com log completo sem derrubar o bot.
- Esta etapa ainda registra os eventos no console. Os cards Components V2 e o envio para o canal configurado serão adicionados na Parte 2.

## Configuração

1. Crie uma aplicação e um bot no [Discord Developer Portal](https://discord.com/developers/applications).
2. Copie `.env.example` para `.env` e preencha `DISCORD_TOKEN`.
3. Convide o bot para o servidor e conceda a permissão `View Audit Log`, além das permissões necessárias para as próximas etapas.
4. Instale e inicie:

   ```bash
   npm install
   npm start
   ```

Nunca compartilhe ou publique seu token. A intenção `GuildVoiceStates` já está habilitada no cliente.
