# Diretrizes do Projeto — Vampir NooMercy / Kontrabandz Bot

## Arquitetura e Organização
- **Handlers finos:** `src/handlers/*` apenas validam entrada/permissão, chamam `src/services/*` e respondem à interação. Regra de negócio não fica em handler.
- **Fonte única para permissões e canais:** Sempre usar `isStaffMember` de `src/utils/permissions.js` e IDs de `src/config/channels.js` / `data/config.json`. Nunca fazer hardcode de IDs de usuário, cargo ou canal em serviços/handlers.
- **Segurança em toda ação Staff:** Botões, modais, select menus e slash commands administrativos devem validar `isStaffMember(interaction.member)` no backend.

## Banco de Dados e Persistência
- **PostgreSQL é a fonte da verdade:** `data/*.json` é apenas backup local. Toda alteração crítica de estado (DKP, membros, leilões, presenças) deve garantir gravação no Postgres.
- **Histórico de DKP:** Nunca assumir que apenas `history[0]` será salvo ao enfileirar múltiplas operações.

## Painel Web (`webServer.js` + `public/`)
- **Sem exposição aberta:** O painel web não pode ser exposto em túnel/VPS sem autenticação configurada via `.env` e CORS restrito.
- **Rate limit do Discord:** Toda operação em lote no Discord (criação/deleção de threads, envio de DMs) deve ser sequencial com delay entre requisições.

## Padrões de Código e Deploy
- **CommonJS (Node.js):** Manter estilo consistente, funções pequenas e logs explícitos em erros críticos (evitar `.catch(() => {})` em operações de escrita/API importantes).
- **Segredos:** Nunca commitar `.env`, tokens do Discord ou credenciais do Postgres.
- **Slash Commands:** Sempre que alterar `src/commands/slashCommands.js`, rodar `npm run register-commands` para sincronizar com o servidor.
