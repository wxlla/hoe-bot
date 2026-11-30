## Sistema `h!gerenciar` pronto

O painel Components V2 foi integrado ao bot. `h!gerenciar` aceita menção, ID ou usa o próprio autor. O painel usa cargos ordenados por hierarquia, paginação e validação pelo cargo Manager.

Os botões permitem:
- adicionar cargo quando permitido;
- mostrar motivo em cargos bloqueados;
- consultar se o alvo possui o cargo;
- navegar entre páginas.

Todos os fluxos registram `message`, `code` e `rawError` em `catch` sem derrubar o processo.
