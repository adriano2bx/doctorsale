# Manifesto de evidência · presença do agente

- Data: 2026-12-17, America/Sao_Paulo.
- Código: `847b6c334daf26283f76e9cbde7d63813872fc48` no branch `codex/prod-readiness-local`.
- Mudanças: `backend/src/app.ts`, `backend/test/access-routes.test.ts`.
- Validação local registrada: `git diff --check` sem erros antes do commit. Testes locais não executados nesta rodada.
- GitHub: PR #1 OPEN/DRAFT; push CI `50111094479` e PR CI `50111108567` concluídos com sucesso, 5/5 jobs cada.
- Limites: teste adicionado usa pool mockado; não comprova interleaving real PostgreSQL. Nenhum dado de cliente/paciente, segredo ou captura incluído.
- Operação: nenhum acesso ou alteração em produção/EasyPanel/servidor/banco/volumes/DNS; nenhum deploy.
