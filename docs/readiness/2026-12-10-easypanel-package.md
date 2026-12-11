# Pacote EasyPanel de avaliação · 2026-12-10

## Atualização 2026-12-10 · hardening estático do pacote de release

Escopo: correção de bloqueios estáticos, sem instalar dependências, subir containers, conectar a banco, publicar, fazer deploy ou acessar o painel EasyPanel. Relatório e manifesto SHA-256: `artifacts/qa/release-package-hardening-20261210/`. Evidências anteriores foram preservadas.

- `backend/scripts/init-qa-db.js`: removidas a senha literal e a criação de papel sem senha. O script recusa antes de qualquer conexão sem todas as variáveis explícitas; exige confirmação `DROP:<banco>@<host>:<porta>`, aceita só nomes `doctorsale_qa_*` e reserva as portas 5432 e 18080. Nenhum script ou guia oficial o chama. Testes negativos: `scripts/test-release-guards.sh`.
- `scripts/verify-local.sh`: novo volume de arquivos de QA (`DOCTORSALE_QA_PRODUCT_FILES_VOLUME`), exportado ao Compose. Sem essa exportação, o Compose raiz falha em checkout limpo. O script recusa volume igual ao de banco, com prefixo `doctorsale-mvp` ou com caractere inválido, e valida o volume renderizado. Os guardas foram testados sem Docker real; **a execução completa não foi feita** nesta entrega. Limite: o nome do volume principal de arquivos não está registrado no repositório, então a proteção contra o principal usa prefixo e comparação com o volume de banco.
- `deploy/easypanel/validate-compose.sh`: passou a ler serviços, perfis e volumes renderizados (`docker compose config --services`, `--profiles` e `--volumes`), sem criar nada. Não prova a interpolação do EasyPanel.
- `deploy/easypanel/GUIA-EASYPANEL.md`: a interpolação `${…}` é descrita como lida do `.env` do diretório do arquivo Compose (`deploy/easypanel/`), não da raiz do Build Path. Repasse da aba Environment e destino da opção "Create .env file" ficam como não verificados. Backup não grava mais dentro do container. Restore deixou de usar `--no-owner --no-acl`, passou a ser procedimento não validado, com a ordem de papéis como ponto a validar. Rollback aponta para o mesmo ponto.
- `README.md`: lista completa das variáveis do ambiente local, de QA, do reset de banco e do pacote EasyPanel (somente nomes).

Continuam dependendo de EasyPanel real (não verificado): Git source e caminho do Compose; repasse da aba Environment à interpolação e destino de "Create .env file"; montagem de `secrets.environment`; roteamento de `web:8080` no domínio; backup e restore de volumes; execução do job `bootstrap-admin`; dono e permissões dos arquivos de `product_files` (UID do usuário `node` na imagem).

Fora do escopo desta entrega e pendente: `backend/scripts/setup-qa-db.js` contém `DROP DATABASE` fixo do banco `doctorsale` e não foi revisado aqui; `scripts/run-migrations-qa.js` e `backend/scripts/run-migrations-qa.js` também não foram revisados.

## Atualização 2026-12-10 · bootstrap da conta inicial de avaliação

Decisão do usuário: criar um caminho de **primeiro login somente para avaliação sintética**. Implementado em `backend/src/bootstrap-admin.ts` (job CLI one-shot), `backend/test/bootstrap-admin.test.ts`, serviço `bootstrap-admin` com `profiles: [bootstrap]` em `deploy/easypanel/compose.yaml`, `deploy/easypanel/.env.example` e `GUIA-EASYPANEL.md` (seção 9.1).

- Cria apenas: uma organização sintética `DoctorSale Avaliação Sintética` (saúde, `doctorsale-avaliacao`), os quatro perfis padrão e um usuário `Master` ligado ao perfil Master canônico. Não cria contatos, canais, filas ou conversas e não altera permissões existentes.
- Só cria em banco vazio. Com qualquer usuário presente, sai com código `0` sem alterar nada. Com organização sem usuário, falha com código `1`. Exige a confirmação literal `CREATE_INITIAL_MASTER`, senha de 24 a 200 caracteres (segredo `initial_admin_password`) e e-mail válido. Usa o papel `doctorsale_migrator`, bloqueio consultivo não bloqueante e uma transação.
- Limites de senha alinhados ao endpoint de login: teste focal r3 (13/13) criou a conta e validou `POST /api/auth/login` com a senha máxima de 200 caracteres; 201 foi recusada sem escrita. Ver `artifacts/qa/easypanel-package-20261210/bootstrap-report-20261210-r3.md`, manifesto `bootstrap-manifest-r3.sha256`.
- O bloqueio 1 abaixo foi **superado** por este caminho. O texto original permanece como registro.

Evidências históricas: rodada 2 (`bootstrap-report-20261210-r2.md`, manifesto `bootstrap-manifest-r2.sha256`) corrigiu a leitura lazy de credenciais. A rodada 1 (`bootstrap-report-20261210.md`, manifesto `bootstrap-manifest.sha256`) foi preservada e está superada nesses pontos e no serviço Compose. O teste r3 de login HTTP usa `app.inject` e PostgreSQL descartável; não prova conexão TCP nem execução no EasyPanel.

Continuam abertos, sem alteração por este caminho: os bloqueios 2 a 5 e todos os limites de produção. Em particular, a interpolação das variáveis pelo EasyPanel (itens 4 e 5) ainda precisa ser confirmada no painel real, e nada disto foi implantado.

## Conclusão

O pacote em `deploy/easypanel/` está **pronto para validação sintática** e documentado para instalação de **avaliação com dados sintéticos**, quando as pendências abaixo forem resolvidas. **Não certifica prontidão para pacientes ou clientes reais, não cria serviço nem domínio no EasyPanel, e não configura integração externa.**

## Limites que impedem uso em produção real

Herdados do estado de prontidão de `docs/readiness/2026-12-09-production-gates-reconciliation/report.md`. Continuam abertos:

- Hosting, topologia e owner técnico de produção não decididos.
- GATE-02 (hash de senha de produção), GATE-04 (TLS real, trust proxy, HSTS, cookie `__Host-`, rate limiting de borda) não validados.
- Identidade: IdP, 2FA, convite, política/reset de senha, TTL e revogação de sessão.
- P-05/P-06: retenção, auditoria, privacidade de dados de saúde.
- Backup, restore, RPO/RTO e recuperação não validados em ambiente EasyPanel.
- Observabilidade, SLO e carga não avaliados.
- Módulos com escopo parcial ou gaps (Flows UI sem aceite; Dashboard depende de Flows; DSP/LST com revisão pendente). Rótulos de cada módulo permanecem como estão nas fontes.
- Segredos guardados nas variáveis do EasyPanel, sem cofre dedicado; rotação do superusuário `postgres` não automatizada.
- Imagens-base por tag (`postgres:16-alpine`, `node:22-alpine`, `nginx:alpine`), sem digest fixado.
- Canal simulado desabilitado; nenhum canal, IA, ERP, calendário, pagamento ou e-mail externo configurado.

## Follow-up de correções técnicas (mesma data)

Corrigido no pacote, sem alterar a lógica funcional, migrações, auth ou `compose.yaml` da raiz:

- Healthcheck do `db` passou a `pg_isready -h 127.0.0.1 -p 5432 ...` (TCP local explícito).
- `validate-compose.sh` não depende mais de `set -e`: cada checagem registra OK/FALHA e a saída do Compose é exibida quando um caso falha. Aceita caminho de Compose opcional para testes de falha forçada. A ausência de `PUBLIC_ORIGIN` precisa aparecer na mensagem do Compose.
- Guia: Build Path `/` e Compose File `deploy/easypanel/compose.yaml` declarados como configuração validada; contextos `../../backend` e `../../frontend` explicados como relativos ao arquivo. `.env.example` não é tratado como importado automaticamente; a opção "Create .env file" está documentada como ponto a confirmar no painel.

Continuam abertos: confirmar no painel real os dois campos do Git source, o repasse das variáveis à interpolação do Compose e o alcance do `web` (itens 4 e 5 abaixo). Os bloqueios 1 a 3 não mudaram.

Relatório e hashes: `artifacts/qa/easypanel-package-20261210/followup-20261210.md`.

## Bloqueios estruturais encontrados (não contornados)

1. **(Superado pela atualização acima: bootstrap de avaliação.)** **Sem dados sintéticos em produção.** `backend/src/seed.ts` recusa `NODE_ENV=production` e exige `DOCTORSALE_SEED=1`. Como o pacote fixa `NODE_ENV=production`, não há seed. Não há outro caminho de criação de usuário no código atual: o ambiente instalado não permite login para avaliação. Decisão necessária: um procedimento de seed sintético aprovado para avaliação, ou aceitar ambiente sem usuários. **Não alterei o seed nem criei rota funcional improvisada.**
2. **Código não versionado.** `backend/`, `frontend/` e `deploy/` estão como não rastreados no repositório local. O EasyPanel instala de commit Git; sem commit do coordenador, o Git source não encontra o código. **Nenhum commit foi feito.**
3. **Ignorado pelo Git.** O `.gitignore` da raiz ignora `artifacts/qa/*` exceto pastas listadas. O relatório desta tarefa em `artifacts/qa/easypanel-package-20261210/` ficaria fora do versionamento. Mudança de `.gitignore` está fora do escopo desta tarefa; exige decisão do coordenador.
4. **Segredos sem arquivo no repositório.** O código lê segredos de arquivo (`*_FILE`). O pacote os monta a partir de variáveis de ambiente do Compose (`secrets.environment`). Compose 2.26.1 aceita essa forma, mas **valor vazio não é recusado na renderização**; a falha é observável em runtime (guardas no `db` e `migrate`). Não verificado: se o EasyPanel repassa suas variáveis de serviço à interpolação do Compose.
5. **Roteamento do painel não verificado.** Assume-se que o EasyPanel consegue alcançar o `web` na rede `edge` e que o domínio aponta para `web:8080`. Isso depende da versão do EasyPanel e não foi testado.

## O que foi feito

- `deploy/easypanel/compose.yaml`: serviços `db`, `migrate`, `api`, `web`; sem `ports:`, sem `container_name`, sem `name:` em volumes ou no projeto; `NODE_ENV=production` e `SIMULATED_CHANNEL=0` fixos; `migrate` com `restart: "no"`; API só inicia após `migrate` concluir com sucesso; banco somente em rede interna.
- `deploy/easypanel/.env.example`: nomes de variáveis, valores vazios, sem segredos.
- `deploy/easypanel/validate-compose.sh`: validação sintática com valores aleatórios gerados em memória.
- `deploy/easypanel/GUIA-EASYPANEL.md`: passo a passo, variáveis, segredos, volumes, serviços, health checks, atualização, backup, restore, rollback e remoção.
- Exclusões deliberadas: o Compose de MVP local (`compose.yaml` raiz) e o harness conv12 legado (`docker-compose.conv12-test.yml`, mantido apenas no workspace e ignorado pelo Git) não são usados; credenciais QA, o mockup `docs/references/`, logs e backups de migração não entram em nenhum build context.

## Pendências para decisão do coordenador

- Decidir o caminho de dados sintéticos e de primeiro usuário para avaliação (bloqueio 1).
- Versionar `backend/`, `frontend/` e `deploy/easypanel/` (bloqueio 2).
- Decidir sobre a exceção do `.gitignore` para `artifacts/qa/` (bloqueio 3).
- Confirmar no EasyPanel real: Git source com caminho de Compose, repasse de variáveis à interpolação e rede do `web` (item 4 e 5).
- Nada disto foi executado: o pacote não foi instalado, buildado nem iniciado.

## Fechamento técnico · 2026-12-11

Escopo: auditoria de prontidão técnica do pacote em `deploy/easypanel/`, sem deploy, publicação, conexão externa, credencial ou dado real. Relatório: `artifacts/qa/easypanel-closeout-20261211/REPORT.md` (hashes, exits e evidências em `artifacts/qa/easypanel-closeout-20261211/evidence/`).

**Veredito:** configuração local reproduzível e validada localmente. **Não** é prontidão para EasyPanel real nem para produção: os pontos do EasyPanel abaixo continuam sem verificação no painel.

Validado localmente, sem conexão externa e sem credenciais reais (segredos sintéticos gerados em memória):

- `validate-compose.sh`: 28 verificações OK no arquivo corrigido.
- Contextos de build reais (`.dockerignore`): backend com 99 arquivos (58 migrações), frontend com 38; `scripts/`, `test/`, `artifacts/`, `dist/` e `frontend/backend` ficam fora.
- Build offline a partir desses contextos (`tsc` do backend, `tsc` e `vite build` do frontend, `package-lock` consistente com `package.json`).
- Binários compilados: `migrate` e `bootstrap-admin` saem com 1 e mensagem constante quando faltam confirmação, variáveis ou segredos; `server` recusa a partida sem `PUBLIC_ORIGIN`.
- Pilha de compose executada localmente com o `compose.yaml` real (`docker compose` 2.26.1, imagens emuladas, ver limite abaixo): `db` healthy, `migrate` exit 0 e idempotente, `bootstrap-admin` exit 0 (criado) e `skipped` na repetição, `api` e `web` healthy, login pelo `web` com senha do bootstrap (200) e com senha errada (401), `/api/health/ready` 200 com schema `0058`, 503 genérico com o banco pausado, persistência após recriar o `db` no mesmo volume, `bootstrap-admin` ausente no deploy normal, `api` sem resolução pela rede `edge`, sem portas publicadas e segredo vazio recusado pela guarda do `db`.

Defeitos corrigidos nesta entrega (dentro do escopo):

- `validate-compose.sh` aprovava com exit 0 quando `openssl` falhava (segredos sintéticos vazios). Agora recusa com exit 1.
- `validate-compose.sh` aprovava com os Dockerfiles de `backend/` e `frontend/` ausentes. Agora confere a existência deles.
- `compose.yaml`: `read_only: true` no anchor `x-hardening` fazia o `create` de `migrate`, `api` e `bootstrap-admin` falhar com "container rootfs is marked read-only" no Compose 2.26.1 / Docker 26.1.5 ao montar segredos em `/run/secrets`. Removido. `tmpfs /run` não resolveu. Decisão de endurecimento pendente (ver limites).
- `GUIA-EASYPANEL.md`: a lista de serviços omitia `bootstrap-admin`; `NODE_ENV` omitia o bootstrap; as regras de `PUBLIC_ORIGIN` não citavam minúsculas nem `:443` (a API recusa); a alegação "configuração validada" não distinguia o que o validador não prova (Build Path e Compose File do painel).

Limites e bloqueios que continuam abertos:

1. **Endurecimento reduzido:** `db`, `migrate`, `api` e `bootstrap-admin` rodam com rootfs gravável, porque o Compose 2.26.1 entrega segredos de `environment:` por cópia de arquivo, e o Docker 26.1.5 recusa cópia em rootfs `read_only`, mesmo com tmpfs em `/run` ou `/run/secrets`. Mantidos: usuário não root, `cap_drop: ALL`, `no-new-privileges`, `tmpfs /tmp`. `web` (sem segredos) passou a `read_only: true`, com tmpfs explícitos em `/tmp` e `/var/cache/nginx`, validado em `artifacts/qa/easypanel-rootfs-hardening-20261211/REPORT.md`. Aceitação ou solução alternativa para os demais serviços é decisão do coordenador.
2. **Imagens emuladas:** o build oficial (`npm ci`) exige rede e não foi executado. Os testes usaram imagens montadas com os mesmos `FROM`, `USER`, `chown` e `CMD` dos Dockerfiles, a partir de artefatos compilados offline.
3. **EasyPanel não verificado:** Git source, Build Path e Compose File, repasse das variáveis à interpolação, criação do `.env`, domínio apontando para `web:8080` e roteamento de borda continuam sem prova no painel.
4. **Código não versionado:** `backend/`, `frontend/` e `deploy/` seguem fora do Git; o Git source não os encontra até um commit.
5. **`.gitignore`:** `artifacts/qa/*` está ignorado (`git check-ignore` confirma para o `REPORT.md`). O relatório não entra no versionamento sem decisão do coordenador.
6. **Divergências de produto (não decididas aqui):** o bootstrap cria quatro perfis padrão, e o documento de produto lista nove. O Master inicial do produto é "indicado pelo cliente", e o de avaliação é sintético. Não há troca de senha pelo usuário, que o documento de produto prevê em "Usuários e Acesso".
7. **Risco não testado em `frontend/nginx.conf`:** o `proxy_pass http://api:3000` resolve `api` só na subida do nginx. Se o contêiner `api` for recriado com outro IP, o `web` pode manter o IP antigo até reiniciar. Fora do escopo editável; não reproduzido.
8. **Fora deste fechamento:** `backend/scripts/setup-qa-db.js` (com `DROP DATABASE` fixo), `scripts/run-migrations-qa.js` e `backend/scripts/run-migrations-qa.js` não foram revisados.

## Atualização da auditoria de empacotamento · 2026-12-11

A auditoria independente `task_01a9ad4f462b` verificou esses scripts e os classificou como órfãos/descontinuados, sem guarda destrutiva. Eles permanecem preservados no workspace e foram adicionados à exclusão explícita do Git; não entram no pacote. O harness `docker-compose.conv12-test.yml` também segue local, sem uso, e fora da allowlist porque aponta para um comando/migração incompatível com a implementação vigente. Não declarar esse harness funcional.

A política de evidências foi decidida: relatórios brutos `artifacts/qa/` ficam locais; resumos sanitizados versionados ficam em `docs/qa/` e `docs/readiness/`. Ver `docs/qa/EVIDENCIAS-LOCAIS.md`. Essa decisão resolve o gate de versionamento do relatório, sem tornar os links para arquivos brutos reproduzíveis em clones.

Os bloqueios operacionais do painel EasyPanel, domínio/TLS, segredos no painel, backup/restore, LGPD, integrações externas e dependências ainda não foram verificados. Este registro não declara prontidão de produção.

## Atualização: build e Compose a partir do GitHub · 2026-12-11

O código e o pacote foram versionados desde as notas históricas acima. Validação em clone limpo de `main` (commit `5f05a84fc9ee71346d3ba4f529ca8cc705aed3a5`): validador Compose 28/28; builds oficiais backend/frontend concluídos; smoke do compose EasyPanel local concluiu migrations, bootstrap sintético, healthchecks e login. Resultados detalhados em [`2026-12-11-easypanel-github-validation.md`](2026-12-11-easypanel-github-validation.md).

Isso supera o gate histórico de código não versionado e prova que os contextos/Dockerfiles compilam e que o Compose inicia em Docker local. Não valida EasyPanel real, roteamento/TLS, backups/restores, LGPD, integrações ou operação clínica/comercial. O pacote continua apenas para avaliação com dados sintéticos.
