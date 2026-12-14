# CTT-27 · pré-validação de migrations e build · 2026-12-13

## Escopo

Validação local das migrations `0001` a `0075`, com leitura de volta da tabela privada de membros de lista criada pela migration `0075`. Nenhum dado real foi usado.

## Banco descartável

- Imagem `postgres:16-alpine`, digest local `sha256:6a2e324ebe59af6031c4c1cd96c1d5072c2ebc36563d2196365e43b8297c062d`.
- Container `doctorsale-mig-audit-20261213`, modo de rede `none`, sem volumes persistentes e sem portas publicadas; diretório PostgreSQL em `tmpfs`.
- Papéis `doctorsale_migrator` e `doctorsale_app` criados com credenciais de QA efêmeras. O banco foi criado com `doctorsale_migrator` como dono; os SQL foram executados como migrator em transação individual, registrando cada versão.
- Resultado: **75 migrations aplicadas**, última `0075_smart_list_contact_members`.
- Leitura de volta: `lst_list_contacts` está com RLS; trigger `lst_list_contacts_guard_draft` existe; há quatro FKs; o runtime tem `SELECT`, `INSERT`, `DELETE` e não tem `UPDATE`.
- O container foi removido após a verificação; não restou volume, rede ou porta publicada. Este ensaio não executou `bootstrapAndMigrate()` nem substitui o upgrade real usado em release.

## Verificações de código

- Frontend: `tsc --noEmit` passou; build Vite passou em `/tmp/doctorsale-ctt27-web-build`.
- Sintaxe: esbuild transpôs todos os arquivos `backend/src/*.ts` e `backend/test/*.ts` para `/tmp/doctorsale-backend-syntax-audit`.
- TypeScript do backend: uma verificação suplementar passou usando TypeScript 5.9.3, Fastify 5.12.8, `@types/pg` 8.23.1 e `@types/node` já disponíveis em outro worktree, em modo somente leitura. Como `argon2` não estava disponível, uma declaração de assinatura temporária em `/tmp` foi usada; portanto, isto **não é** o typecheck oficial completo do backend com o lockfile deste worktree.
- `git diff --check` e parsing YAML do catálogo passaram.

## Limites e próximos bloqueios

CTT-27 continua parcial. A API e a suíte backend não foram executadas com PostgreSQL nem com a biblioteca real `argon2`; faltam testes de autorização, duplicidade/transação da importação, exportação e ações em lote em runtime. Não instalamos dependências, não publicamos código e não fizemos deploy. Servidor de produção e serviços existentes permaneceram intocados.
