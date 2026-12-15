# LST-09 · QA da página mínima de oferta pública · 2026-12-14

## Escopo

Fatia local de leitura de oferta publicada por link manual. Sem contato de cliente, envio de mensagem, contratação, chat, PDF, provedor ou alteração em servidor/EasyPanel. Somente conteúdo sintético foi usado nos testes.

## Implementação observada

- Migration `0091_lst_public_links.sql`: tabela tenant-scoped, hash SHA-256 único, índice de link ativo e função SQL estreita que só retorna snapshot quando a lista está publicada e dentro da validade.
- Emissão autenticada com `lst.publish`, token de 256 bits retornado uma vez; nova emissão revoga a anterior; token bruto não persiste.
- A página `/oferta` envia o bearer a uma rota anônima same-origin. O token vem do fragmento e é removido do histórico antes da chamada. Respostas não são cacheadas, não incluem dados de tenant/contatos e não ficam indexáveis.
- Lista encerrada, vencida ou token revogado/inválido não expõe a oferta. A interface permite copiar o link manualmente; nenhum envio externo é disparado.

## Evidência

- CI oficial do PR #1, commit `efff84625d55e0fac4234f0365cd8fa2193c50fa`, run `49428915872`: 5/5 jobs passaram (backend Node 22/PostgreSQL 16, frontend Node 22, secret scan, Compose static guards e imagens OCI/SBOM). Backend: 989 testes, 989 passaram, 0 falhas. Frontend: 18 testes, 18 passaram, 0 falhas.
- CI push para o mesmo commit, run `49428907395`: 5/5 jobs passaram; backend Node 22/PostgreSQL 16, frontend Node 22, secret scan, Compose static guards e imagens OCI/SBOM.
- Validação local anterior desta fatia: aplicação da migration em PostgreSQL descartável, build frontend em Docker Node 22 e Chrome E2E sintético 2/2 (`tests/e2e/lst-public-offer-ui.test.mjs`).
- `git diff --check` passou antes do commit. Read-back de Git confirma branch e cabeça do PR no SHA `efff84625d55e0fac4234f0365cd8fa2193c50fa`.

## Limites e decisão

LST-09 permanece **PARCIAL**: PDF, identidade visual e dados comerciais aprovados, pedido do cliente, chat, métricas, revisão independente e aceite de produto não foram entregues. O link público contém informação de oferta divulgada pelo usuário; implantação com dados reais exige configuração e revisão de privacidade no ambiente escolhido. Os checks locais não provam DNS/TLS/proxy/hosting. Primeiro cliente continua **NÃO LIBERADO**; revisão semântica global de autorização está incompleta. Nenhuma mudança foi feita em produção, EasyPanel ou no servidor.

## Reconciliação

- GitHub/PR: commit lido de volta; PR #1 permanece OPEN/DRAFT, sem merge.
- Orca: **UNRECONCILED**. A sessão tem `ORCA_CLI_BIN_DIR` configurado, mas não contém `orca-dev`; não usei o executável alternativo `orca`, pois o fluxo Orca prescrito para este ambiente não está disponível.
- Jira: N/A por decisão da direção.
- `PROJECT_STATE.md` e `TRACKING.md`: atualizados; catálogo do portfólio requer atualização do SHA e registro da divergência Orca.
