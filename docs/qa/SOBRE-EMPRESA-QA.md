# QA · Configurações › Sobre a Empresa (fatia local)

Escopo: REC §9 item 1; PROP §2 item 1 ✔ (nome, unidades de negócio, departamentos); ORG-TIPO; C-07. Dados sintéticos apenas (organização `clinica-qa`). Contrato: `docs/contracts/MVP-LOCAL-HTTP.md`, seção "Sobre a Empresa".

## Entregue

- Migração `backend/migrations/0005_sobre_a_empresa.sql` (aditiva): permissões `org.view` e `org.manage` (só Master por padrão), tabelas `org_business_units` e `org_departments` com RLS, grant de `UPDATE` somente em `organizations.name`.
- API `backend/src/company.ts`, registrada em `backend/src/app.ts`: `GET/PATCH /api/company`; `GET/POST` e `PUT /:id` para `units` e `departments`.
- Tela `frontend/src/SobreEmpresa.tsx`, aberta pela seção Sobre a Empresa de Configurações (`frontend/src/App.tsx`). Usuários e Acesso continua na mesma área.
- Testes: `backend/test/company.test.ts` (unitário) e `tests/e2e/sobre-empresa.test.mjs` (E2E).

## Evidência executada (ambiente descartável)

Ambiente: Postgres `postgres:16-alpine` sem volume, rotulado `com.doctorsale.test=true`, em `127.0.0.1:55433`; API de teste em `127.0.0.1:18182`; seed sintético. Nenhum comando de migração ou seed foi executado no stack do Compose.

| Verificação | Resultado |
|---|---|
| `backend`: typecheck e testes unitários | aprovado (14/14, incluindo 5 de Sobre a Empresa) |
| `frontend`: typecheck; build feito em pasta temporária (`frontend/dist` não alterado) | aprovado |
| Migração 0001–0005 em banco novo e seed | aprovado |
| `tests/e2e/sobre-empresa.test.mjs` | 8/8 (7 subtestes): sem sessão e sem permissão (401/403); leitura pelo Master; validação do nome e recusa de `orgType` (409); nome persistido após nova sessão; unidades criar/duplicar/editar/inativar/reativar; departamentos; escopo entre organizações (404); perfil só com `org.view` recebe 403 na escrita |
| Suíte E2E sem os testes de reinício, em banco descartável | 53/54. Falha única: "a interface é servida na mesma origem com CSP", que depende do proxy web da porta 18080 e não da API. Mesma condição já registrada em `ACESSO-USUARIOS-QA.md` |
| `acesso-usuarios` (regressão de Usuários e Acesso) | 18/18 |
| Navegador (Chromium, scratch: build local + proxy para a API de teste) em 1440 px e 760 px | aprovado: nome carregado do servidor; tipo mostrado como Saúde, sem seletor; sucesso só após resposta; nome do topo atualizado sem novo login; unidade criada e listada; duplicidade mostra a mensagem do servidor; após recarga, nome e unidade persistem |

Os dois erros de console da execução de navegador são esperados: 401 na verificação inicial de sessão antes do login e 409 na duplicidade proposital.

Capturas (fora do repositório, em pasta de scratch): `sobre-1440-antes.png`, `sobre-1440-depois.png`, `sobre-760-antes.png`.

## Decisões e divergências (sem default silencioso)

- **Unidade de negócio (divergência de fonte):** `recursos-e-configuracoes.md` (decisão de 2026-11-26) diz "fora da primeira versão"; `proposta-configuracoes-e-permissoes.md` marca unidades de negócio como ✔. A fatia seguiu a proposta, conforme o brief. Confirmar antes de usar unidade em filas, contatos, conversas ou relatórios.
- **Sem exclusão:** o brief pede criar, listar, editar e inativar. C-07 permite excluir só o que nunca foi usado. Como nenhum registro referencia unidade ou departamento, não há bloqueio "em uso" para testar; inativar é a única remoção. Quando houver vínculo (usuário, fila ou agenda), a regra de bloqueio precisa ser implementada antes de expor exclusão.
- **Permissão:** `org.view` e `org.manage` foram criadas para esta tela. Só o Master as recebe. A matriz de quem edita a empresa é decisão do cliente (PRM-R6).
- **Tipo da organização:** exibido como definido na ativação e não editável. A API recusa `orgType`, e o runtime não tem `UPDATE` nessa coluna.
- **Fora desta fatia, sem implementação** (proposta ou sugestão): CNPJ, logotipo, fuso horário, idioma, calendário de feriados e escopo por unidade. A referência visual mostra esses campos, mas eles não são requisitos aprovados.

## Incidente de ambiente (registrado)

Durante a preparação, encerrei por PID um processo `node dist/server.js` que eu acreditava ser da API de teste. Ele era a API do stack (`doctorsale-mvp-api-1`). O Docker reiniciou o container pela política `restart: unless-stopped`. Estado depois do evento: container saudável; `RestartCount` 5; último início 13:49 local; `doctorsale-mvp-web-1` e `doctorsale-mvp-db-1` sem reinício; `GET` de `/api/health/ready` em 18080 retornou 200. Banco e volume não foram alterados. Efeito real: interrupção de poucos segundos da API do stack. Não houve alteração de dados do stack. Os demais `kill`/`pkill` desta sessão foram feitos sobre PIDs de processos de teste, mas o `pkill -f` inicial casou a própria linha de comando; não houve nova ocorrência depois de passar a usar PIDs anotados.

**Consequências para o stack:**
- O stack continua na imagem anterior à 0005 e o banco continua em `0004_usuarios_acesso`. A migração 0005 só entra quando o serviço `migrate` rodar, o que exige decisão do coordenador.
- `scripts/verify-local.sh` não inclui `tests/e2e/sobre-empresa.test.mjs`. O script está fora do escopo desta Task; a inclusão fica para o coordenador.

## Pendências

- Aplicar 0005 no stack e rebuildar a API e o web: decisão do coordenador; nenhuma operação executada aqui.
- Exclusão e bloqueio "em uso": aguardam vínculos aprovados (usuário, fila ou agenda com unidade ou departamento).
- Decisão de produto sobre unidade de negócio (divergência acima).
- Campos ➕ (CNPJ, logotipo, fuso, idioma, feriados) e escopo por unidade: não implementados, aguardam aprovação.
- Teste de tela em viewport móvel e revisão visual independente: não feitos.

## Revisão independente do coordenador · 2026-12-04

- Migrações `0001_schema` a `0005_sobre_a_empresa` e seed sintético passaram em um Postgres 16 rotulado para teste, com dados em `tmpfs`, sem volume; API servida em porta local isolada. O container e a API de teste foram removidos ao final.
- E2E selecionados em ordem serial: `acesso-usuarios`, `last-master-concurrency`, `scope-loss` e `sobre-empresa`: **28/28**. A regressão concorrente confirmou uma atualização e uma resposta `409 last_master`, mantendo um Master ativo.
- Backend: typecheck e testes unitários **14/14**; frontend: typecheck e build em diretório temporário aprovados. A validação adicional do nome foi alinhada a `char_length` do PostgreSQL para contar code points e evitar divergência com unidades UTF-16 do JavaScript.
- `scripts/verify-local.sh` agora inclui os E2E de Usuários e Acesso, Sobre a Empresa e a regressão de Master, além das suítes que já executava. O script completo não foi executado porque reinicia serviços e para o banco do Compose.
- A navegação de Configurações foi aproximada da estrutura interna do mockup: grupos e seções em coluna lateral, itens sem tela desabilitados e estados visíveis. Typecheck/build passaram; falta capturar e revisar a tela após essa alteração visual.
- Verificação somente leitura do Compose principal após o incidente relatado pelo worker: API saudável, `RestartCount=5`; web e banco sem reinício atribuído; o banco contém apenas as migrações `0001_schema`, `0002_security` e `0003_supervisao_role`. A migração 0005 **não** foi aplicada ao runtime. O worker relata que não alterou dados do stack.
- A divergência sobre unidade de negócio permanece sem decisão. Nenhuma migração, rebuild, reinício ou outra operação foi feita pelo coordenador no Compose principal.
