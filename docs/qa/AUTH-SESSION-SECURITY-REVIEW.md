# Revisão independente · autenticação e ciclo de sessão (MVP local DoctorSale)

> **Nota de versão:** achados abaixo foram produzidos em revisão estática de uma versão anterior do workspace. Consulte o adendo de 2026-12-08 antes de aplicar as conclusões ao código atual.

**Tipo:** revisão estática, somente leitura. Nenhum teste, migration, runtime, scan ativo ou conexão ao Compose principal foi executado. Nenhuma dependência foi instalada.
**Escopo:** login, logout, cookie, autenticação de requisições, expiração e revogação, limite de tentativas e grants SQL ligados a sessão.
**Limite desta revisão:** não aprova arquitetura nem algoritmo de produção. Os achados de produção estão separados na seção 4.
**Data da leitura:** 2026-12-07.

## 0. Legenda

- **Severidade:** Alta, Média, Baixa, Informativa. Refere-se ao risco no MVP local com dados sintéticos.
- **Tipo:** `DEF` = defeito local (código, teste, configuração ou grant que pode ser corrigido sem decisão de produção). `GATE` = depende de decisão ou gate de produção. `DEC` = decisão de produto pendente.
- **Status da fonte:** `Aprovado` = rótulo "Validado" no documento de produto. `Proposta` = ➕ ou sugestão. `Pendente` = "Em validação", "Sugestão ❓" ou decisão sem registro. Nenhum item abaixo promove proposta a requisito.

## 1. Documentos e código lidos

**Documentos de contexto:**
- `PROJECT_STATE.md`: linha 47 (criação de usuário e convite dependem de decisão de identidade e credencial inicial; PRM-R5 a R9 em aberto); linha 86 (migration 0030 e QA descartável declarado).
- `TRACKING.md`: linhas 119 e 162 (0030 e persistência declarados como validados em QA descartável).
- `docs/product/recursos-e-configuracoes.md`: CONV-01 (linhas 399–404, seção "Detalhamento validado": login com e-mail e senha, "2FA opcional", logout com destino das conversas, registro de login e logout); §11.3 PRM-R8 (linha 1667, "derrubar sessões") e PRM-R9; item 16 de Configurações (linha 1617, "2FA por perfil, política de senha, derrubar sessões").
- `docs/product/proposta-configuracoes-e-permissoes.md`: linha 29 (item 16 marcado ➕), linhas 128–129 (PRM-R8 e R9 marcados ➕).
- `docs/architecture/MVP-LOCAL-DECISIONS.md`: linha 17 (scrypt provisório, argon2id para produção), linha 18 (auditoria sem RLS), linha 37 (retenção, P-05), linhas 34–35 (cookie Secure condicionado a `NODE_ENV=production`; limite de login em memória por processo, com produção exigindo limite compartilhado).
- `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`: linha 47 (C-01 aprova GAP/escopo/visão; C-15 aprova permissão própria para dados sensíveis), linha 56 (produção pede P-05, P-06, hashing, hosting), linha 63 (P0 exige hash apropriado e limite compartilhado), linha 72 (P9), linha 81 (registro de verificação datado de 2026-12-08; o documento não informa fuso).

**Código e configuração:**
- `backend/src/app.ts`: `LoginLimiter` 56–69; `text()` 77; cookie 117–128; `Fastify({ logger: false ... })` 177; onRequest de origem e content-type 191–201; log mínimo 185–189; handler de erro 202–215; `loadPrincipal` 218; `requireAuth` 240; login 286–332; logout 337–354; `/api/me` e `me()` 356, 392–401.
- `backend/src/security.ts`: `verifyPassword` 20–35; `newSessionToken` 37; `hashToken` 41; `checkMutationOrigin` (final do arquivo).
- `backend/src/config.ts`: `cookieSecure` 45; `sessionTtlHours: 8` 46; `loadAppConfig` 31.
- `backend/src/server.ts`: `dummyHash` 9.
- `backend/src/audit.ts`: `sanitizeDetail` 22–30; `audit()` 32–39.
- `backend/src/db.ts`: `withTenant` 22–40.
- `backend/src/permissions.ts`: catálogo de 19 chaves (lido; sem relação direta com sessão).
- `backend/src/db-checks.ts`: 78–90 (verificações de grants de `users` e `sessions`).
- `backend/migrations/0001_schema.sql`: `audit_events` 202–211; `sessions` 190–198.
- `backend/migrations/0002_security.sql`: RLS e `app_current_org` (início); grant de `sessions` 61 (substituído por 0030); `auth_find_user` 73–83; `session_resolve` 85–95; `session_revoke` 97–102; grants de função 104–110.
- `backend/migrations/0030_least_privilege_users_sessions.sql`: `REVOKE ALL` em `sessions` 22; `GRANT INSERT` 23; `GRANT SELECT (user_id, revoked_at, expires_at)` 24; `users` 17–19.
- `frontend/nginx.conf`: bloco `/api/` 33–38; cabeçalhos 23–26.
- `frontend/src/App.tsx`: logout 43; login 239.
- `compose.yaml`: `NODE_ENV: development` 49 e 78; `PUBLIC_ORIGIN` 80.
- `scripts/verify-local.sh`: varredura de logs 110–123.

**Testes lidos:** `tests/e2e/security.test.mjs` (7 testes), `tests/e2e/helpers.mjs` (`call` 23–42; `login` 46–50), `backend/test/security.test.ts` (unitários de hash, token, origem, máscara, escape e auditoria), `tests/e2e/acesso-usuarios.test.mjs` (linha 35–42, 401/403 no servidor).

**Não lidos:** o conteúdo dos arquivos em `secrets/` (não são necessários para a análise e não foram abertos). Os scripts de geração de segredos (`scripts/local-secrets.sh`) não foram executados.

## 2. Resumo

No escopo local, não encontrei defeito de severidade alta. A base está correta em pontos importantes: token de 256 bits gerado por `randomBytes`, armazenado só como SHA-256 (`security.ts:37–43`); cookie `HttpOnly` e `SameSite=Strict` (`app.ts:126–128`); resolução de sessão que exige `revoked_at IS NULL`, `expires_at > now()` e usuário ativo (`0002`, linhas 85–95); verificação de senha com parâmetros fixos e rejeição de formatos fora do gerado (`security.ts:20–34`); login com hash fictício para conta inexistente (`app.ts:305`, `server.ts:9`); mensagem de falha idêntica para organização desconhecida e senha errada (teste em `security.test.mjs:19–26`); grants que impedem o runtime de ler `password_hash` e `token_hash` (0030, validados por `db-checks.ts:83–86`, conforme `PROJECT_STATE.md:86`, não re-executado).

Os defeitos locais que encontrei são de limite de tentativas e de observabilidade:

1. **DEF-01 (Média)** o limiter em memória nunca apaga chaves de contas com falhas, então o `Map` cresce sem teto.
2. **DEF-02 (Média)** falhas de login com organização desconhecida gravam linhas de auditoria sem limite de volume.
3. **DEF-03 (Média)** os logs de requisição e de erro interno estão desligados por `logger: false`, então a varredura de logs passa sem evidência real.
4. **DEF-04 (Média)** a limitação por conta permite bloquear a entrada de outra pessoa com cinco tentativas, sem nenhum mecanismo de desbloqueio além do tempo.

Os demais pontos são lacunas de teste (seção 5) ou gates de produção (seção 4).

## 3. Achados por severidade

### DEF-01 · Média · DEF · Limiter sem limpeza de chaves

- **Referência:** `backend/src/app.ts:56–69` (`LoginLimiter`); `app.ts:294`, `307`, `311` (uso).
- **Cenário:** cada requisição de login com um par organização/e-mail ainda não visto e senha errada cria uma entrada `failures.set(key, [...])`. `recent()` filtra os timestamps só na leitura, e a chave só é removida em login bem-sucedido (`clear`). Chaves de contas inexistentes nunca são removidas. Enquanto o processo estiver vivo, o `Map` cresce a cada tentativa com identificador novo.
- **Limite atual:** cada tentativa passa por `verifyPassword` com scrypt (N=16384), e o trabalho é executado no threadpool do Node. Isso limita a taxa a dezenas de tentativas por segundo, não elimina o crescimento. A taxa é uma estimativa de raciocínio, não medida.
- **Teste existente:** `tests/e2e/security.test.mjs:63–68` cobre só o bloqueio após 5 falhas com um e-mail único. **Ausente:** crescimento de memória, poda de chaves expiradas, limite de chaves e teste unitário do limiter (a classe não é exportada, então `backend/test/` não consegue testá-la).
- **Risco prático:** consumo de memória sem teto no processo da API, com indisponibilidade após horas de ataque. Não reproduzido dinamicamente.
- **Correção recomendada:** podar chaves com todas as falhas fora da janela, durante `fail()` ou por intervalo; limitar o número total de chaves com descarte da mais antiga; exportar a classe para teste unitário com relógio controlado.
- **Tipo do ajuste:** DEF. A versão compartilhada entre instâncias é GATE (seção 4).

### DEF-02 · Média · DEF · Auditoria gravada sem limite para organização desconhecida

- **Referência:** `backend/src/app.ts:308` (`login_fail` com `orgId: found?.org_id ?? null`); `backend/src/audit.ts:32–39`; `backend/migrations/0001_schema.sql:202–211` (`organization_id` nullable, sem RLS); `0002_security.sql:63–66` (runtime só com INSERT).
- **Cenário:** requisições de login com slug que não existe, e e-mails variados, gravam uma linha por tentativa em `audit_events` com `organization_id` nulo. O limiter (`app.ts:294`) é por par organização/e-mail, então variar o e-mail escapa dele. A auditoria é gravada depois do limiter, mas o limiter não protege a gravação de linhas sem organização.
- **Teste existente:** nenhum. **Ausente:** teste de volume ou de falha com organização desconhecida que verifique o número de linhas gravadas.
- **Risco prático:** crescimento sem limite de uma tabela sem RLS e sem retenção definida (P-05, `MVP-LOCAL-DECISIONS.md:37`). Não há exposição de dados, porque o runtime não lê `audit_events`.
- **Correção recomendada:** para organização desconhecida, não gravar linha por tentativa; agregar em contador ou gravar só quando a organização existir. Definir retenção de auditoria como gate.
- **Tipo do ajuste:** DEF para a gravação sem organização. Retenção é GATE/DEC (P-05).

### DEF-03 · Média · DEF · Logs de requisição e de erro desligados

- **Referência:** `backend/src/app.ts:177` (`logger: false`); `app.ts:185–189` (comentário afirma "log mínimo" e chama `app.log.info`); `app.ts:202–215` (erro interno com `app.log.error`).
- **Verificação de código:** em `backend/node_modules/fastify/lib/logger-factory.js:87–88`, com `logger: false` o Fastify cria o logger nulo `abstract-logging`. Portanto `app.log.info` e `app.log.error` não emitem nada. Leitura estática; não houve execução.
- **Cenário:** uma falha 500 em login, sessão ou em qualquer rota não deixa rastro em log. Um incidente de autenticação só aparece em `audit_events`, e só para login e logout bem-sucedidos ou falhos, não para erros.
- **Consequência na varredura de logs:** `scripts/verify-local.sh:110–123` procura valores sensíveis em `docker compose logs`. Como a API não escreve linhas de requisição, a varredura passa com zero ocorrências por ausência de conteúdo, não por ausência de vazamento. O resultado "varredura de logs sem ocorrência" (`docs/architecture/PRODUCTION-READINESS-ROADMAP.md:81`) é evidência fraca para a API. Os únicos logs ativos são `console.log`/`console.error` de migração, seed, db-checks e agendadores (`contact-status-automation.ts:96`, `contact-activity-reminders.ts:56`, `migrate.ts:91–94`, `db-checks.ts:129–135`).
- **Teste existente:** a varredura do script, sem garantia. **Ausente:** teste que provoca erro interno e verifica que a linha de log existe e não contém cookie, corpo ou stack.
- **Risco prático:** falhas de autenticação e erros internos sem sinal operacional. A ausência de log também torna a varredura de segredos inútil para a API.
- **Correção recomendada:** logger com redação (remover `cookie`, `authorization`, corpo e query) e log de status por rota com identificador genérico; teste dirigido com erro forçado. Atualizar o comentário de `app.ts:185` para o comportamento real.

### DEF-04 · Média · DEF · Bloqueio por conta pode ser usado contra a vítima

- **Referência:** `backend/src/app.ts:58–60` (bloqueio com 5 falhas em 15 minutos); `app.ts:294–296` (resposta 429 antes da verificação de senha).
- **Cenário:** quem conhece o e-mail de um usuário e a organização envia cinco senhas erradas. A partir daí, durante 15 minutos, o login legítimo recebe 429, e o ciclo pode ser repetido indefinidamente. O atacante não precisa da senha.
- **Teste existente:** `security.test.mjs:63–68` confirma o bloqueio, mas não verifica que o bloqueio não se estende sem novas falhas nem que a janela expira. **Ausente:** teste de desbloqueio após a janela e de sucesso antes do limite.
- **Risco prático:** negação de serviço direcionada a um usuário, de baixo custo.
- **Correção recomendada:** a escolha entre bloqueio, atraso progressivo, desafio (CAPTCHA) ou limite por origem é decisão de produto e de hosting, não correção local. Recomendação para o MVP: manter o bloqueio por conta, mas somá-lo a limite por origem (depende de proxy confiável, ver GATE-03) e documentar o efeito como aceito. Este ponto deve ficar como **DEC** até o coordenador decidir.
- **Tipo:** DEC, com DEF para a parte de teste.

### DEF-05 · Baixa · DEF · Sessões acumulam e não há varredura de expiradas

- **Referência:** `app.ts:314–330` (cada login insere nova sessão, sem revogar as anteriores do mesmo cookie ou do mesmo usuário); `app.ts:337–352` (logout revoga só a sessão do cookie atual); `backend/migrations/0001_schema.sql:190–198` (tabela sem coluna de inatividade e sem limpeza).
- **Cenário:** um usuário que faz login muitas vezes (ou um atacante com a senha) acumula sessões válidas até o TTL de 8 horas. Não há "encerrar todas as sessões". Linhas expiradas nunca são removidas.
- **Teste existente:** `security.test.mjs:56–61` cobre só a revogação da sessão atual. **Ausente:** teste de duas sessões do mesmo usuário (uma revogada não derruba a outra, o que é o comportamento atual e deveria estar documentado), e de limpeza.
- **Risco prático:** crescimento da tabela; superfície de sessões válidas maior que a necessária.
- **Correção recomendada:** job de remoção de sessões expiradas e revogadas há mais de N dias (N é decisão de retenção, P-05). "Encerrar todas as sessões" depende de PRM-R8, que é **Proposta** (➕ em `proposta-configuracoes-e-permissoes.md:128`).
- **Tipo:** DEF para a limpeza técnica; DEC para o botão "derrubar sessões".

### DEF-06 · Baixa · DEF · Cookie vencido não é removido após 401

- **Referência:** `app.ts:240–247` (`requireAuth` lança 401 sem cabeçalho `set-cookie`); `app.ts:337–341` (logout depende de `requireAuth`, então uma sessão já expirada recebe 401 e o cookie permanece).
- **Cenário:** sessão expirada por TTL ou revogada em outro lugar. O cookie continua no navegador até o próximo login.
- **Teste existente:** `security.test.mjs:51–53` testa 401 sem cookie, não com cookie vencido. **Ausente:** teste de 401 com cookie vencido e cookie removido em resposta.
- **Risco prático:** baixo. O cookie é inútil sem sessão válida, mas a interface pode ficar em estado inconsistente. Não verifiquei o tratamento desse 401 em `frontend/src/App.tsx` (NÃO VERIFICADO).
- **Correção recomendada:** em `requireAuth`, quando houver cookie e a sessão não resolver, incluir `Set-Cookie` com `Max-Age=0`. Ou tratar no handler de erro de 401.

### DEF-07 · Baixa · DEF · Senha é cortada nas bordas antes da verificação

- **Referência:** `app.ts:290` (`text(b, 'password', 1, 200)`, função em `app.ts:77`, aplica `trim()`); `backend/src/seed.ts:186–187` (`readSecretFile` também aplica trim no segredo do seed).
- **Cenário:** duas senhas que diferem só por espaços nas bordas são aceitas como a mesma. Como não há rota de criação ou troca de senha no runtime (a única criação é o seed), o efeito é limitado ao que o seed grava.
- **Teste existente:** nenhum. **Ausente:** teste de senha com espaços nas bordas.
- **Risco prático:** redução pequena do espaço de senhas. Não é explorável sem conhecer a senha.
- **Correção recomendada:** não aplicar trim à senha (apenas validar tamanho); manter o trim para e-mail e slug. Esta mudança afeta o hash já gravado pelo seed; exige recriação do seed local.
- **Tipo:** DEF, com cuidado de compatibilidade local.

### DEF-08 · Baixa · DEF · Runtime pode criar sessão para qualquer usuário do próprio tenant

- **Referência:** `backend/migrations/0030_least_privilege_users_sessions.sql:23` (`GRANT INSERT ON public.sessions TO doctorsale_app`); `backend/migrations/0002_security.sql:20–33` (política RLS de `sessions` com `WITH CHECK` apenas por organização); `backend/src/db-checks.ts:88` (`sessions_insert_allowed` esperado como verdadeiro).
- **Cenário:** se o processo da API for comprometido, o papel `doctorsale_app` pode inserir uma linha em `sessions` com `user_id` de qualquer usuário da própria organização e um `token_hash` escolhido pelo atacante, e assim obter uma sessão sem a senha. O banco não exige que a sessão venha de `auth_find_user`.
- **Teste existente:** `db-checks.ts:88` confirma que o INSERT é permitido, por desenho. **Ausente:** verificação de que a sessão só é criada por uma função que comprove a senha.
- **Risco prático:** defesa em profundidade. Depende de comprometimento do processo, que está fora do escopo local.
- **Correção recomendada:** mover a criação de sessão para função `SECURITY DEFINER` que recebe o `user_id` e o `token_hash` e confere que o usuário está ativo. Isso não impede o uso de um usuário já autenticado no processo, mas reduz o alcance. Decisão de arquitetura: **GATE** (IdP e hosting podem substituir o modelo).

### DEF-09 · Baixa · DEF · `auth_find_user` devolve hash de qualquer organização

- **Referência:** `backend/migrations/0002_security.sql:73–83` (função `SECURITY DEFINER` que lê `users` sem RLS e devolve `password_hash`); `0002_security.sql:108` (EXECUTE para `doctorsale_app`).
- **Cenário:** o runtime, com qualquer slug e e-mail, recebe o hash da conta. Um atacante com acesso ao papel de runtime obtém hashes de todas as organizações que conhece, sem contornar a RLS de forma explícita (a função a contorna por ser de dono).
- **Teste existente:** `db-checks.ts:83` confirma que a coluna não é lida diretamente, mas não testa o uso da função. **Ausente:** teste de que a função não devolve hash para slug inválido ou inexistente (ela devolve zero linhas, o que é correto).
- **Risco prático:** reduzido pela separação de papéis. Relevante para produção e para a escolha de IdP.
- **Correção recomendada:** função que devolva apenas o resultado da verificação, ou que devolva o hash só para o usuário solicitado (já é o caso). O ajuste estrutural depende da decisão de identidade (GATE-01).
- **Tipo:** GATE.

### DEF-10 · Informativa · DEF · Ausência de cabeçalhos de cache e HSTS no proxy

- **Referência:** `frontend/nginx.conf:23–26` (apenas `nosniff`, `X-Frame-Options`, `Referrer-Policy`, CSP); `frontend/nginx.conf:33–38` (bloco `/api/` sem `Cache-Control` e sem limite de requisição).
- **Cenário:** respostas de `/api/auth/login` e `/api/me` (que contêm nome, perfil e permissões) não recebem `Cache-Control: no-store`. Nenhum `limit_req` protege `/api/auth/login`.
- **Teste existente:** `security.test.mjs:12–17` verifica a CSP da interface, não os cabeçalhos das respostas da API. **Ausente:** teste dos cabeçalhos de `/api/*`.
- **Risco prático:** cache intermediário e navegador (baixo, ambiente local). Sem `limit_req`, o custo de scrypt fica sem barreira no proxy (ver GATE-03).
- **Correção recomendada:** `add_header Cache-Control "no-store" always;` no bloco `/api/`, e teste dirigido. HSTS só em HTTPS (GATE-04).

### DEF-11 · Informativa · DEF · Cookie aceita a primeira ocorrência de `ds_session`

- **Referência:** `backend/src/app.ts:117–124` (`readCookie` retorna o primeiro par com o nome).
- **Cenário:** se um cookie `ds_session` for definido por outro caminho (por exemplo, um subdomínio que controle o mesmo domínio pai, sem prefixo `__Host-`), o navegador envia dois cookies com o mesmo nome e a API usa o primeiro. Não há teste.
- **Teste existente:** nenhum. **Ausente:** teste com dois cookies de mesmo nome.
- **Risco prático:** baixo no MVP local, onde há um único host. Relevante em hosting real.
- **Correção recomendada:** em produção, usar `__Host-ds_session` (exige `Secure`, `Path=/`, sem `Domain`); tratar duplicatas como sessão inválida. Adoção depende de hosting (GATE-04).

### GATE-01 · Identidade, convite, 2FA e credencial inicial · Crítico para produção, não é defeito local

- **Referência:** `docs/architecture/MVP-LOCAL-DECISIONS.md:34` (IdP e 2FA ficam para produção, P-06); `PROJECT_STATE.md:47` (criação e convite dependem de decisão de identidade e credencial inicial); `recursos-e-configuracoes.md:401–402` (CONV-01 aprovado cita "2FA opcional"); `proposta-configuracoes-e-permissoes.md:29` (item 16 ➕, 2FA e política de senha); `recursos-e-configuracoes.md:1307` (CONV-01 2FA em pendências).
- **Status:** o login por e-mail e senha está em "Detalhamento validado" (CONV-01). O alcance do 2FA, a credencial inicial e o convite estão **Pendentes**. Esta revisão não trata 2FA como requisito.
- **Impacto:** a sessão atual autentica só com senha. Não há segundo fator, recuperação de conta nem redefinição de senha no runtime.

### GATE-02 · Algoritmo de hash de senha · implementação no candidato; produção não homologada

- **Decisão técnica:** Argon2id para novas credenciais e migração de hashes scrypt legados após login válido está registrada em `docs/architecture/MVP-LOCAL-DECISIONS.md:17`.
- **Implementação candidata:** `backend/src/security.ts` gera e verifica Argon2id com parâmetros limitados; `needsPasswordRehash()` reconhece scrypt. A migration `0059_master_password_reset.sql` atualiza a senha no mesmo lock transacional usado para criar sessão, preservando a sessão normal e evitando autenticação concorrente após reset. `backend/test/security.test.ts` cobre hash/verificação e formatos; `backend/test/bootstrap-admin.test.ts` cobre migração no login.
- **Evidência CI:** o código candidato `495278e` passou os workflows push/PR `49445049364` e `49445053797`, cinco jobs cada, incluindo regressão backend PostgreSQL 16.
- **Estado efetivo de produção:** a última readiness pública somente leitura informou schema `0058`; isso antecede a migration `0059`. A branch candidata contém a migration, mas não foi implantada. Portanto Argon2id foi escolhido e implementado no candidato; não há prova de aplicação da migration, rehash de contas existentes ou algoritmo atualmente usado no domínio. O gate de produção só fecha após release autorizada e evidência do runtime.

### GATE-03 · Limite de tentativas compartilhado entre instâncias e por origem · Gate de produção

- **Referência:** `MVP-LOCAL-DECISIONS.md:35` (limite em memória por processo; produção exige limite compartilhado); roadmap P0 (linha 63).
- **Observação:** com duas instâncias da API, o limite por conta pode ser multiplicado pelo número de instâncias, e a contagem não existe no banco. A correção local (DEF-01 e DEF-02) não resolve isto.

### GATE-04 · Hosting, cookie Secure e cabeçalhos de transporte · Gate de produção

- **Referência:** `config.ts:45` (`cookieSecure` só com `NODE_ENV=production`); `compose.yaml:49` e `78` (`NODE_ENV: development` no Compose local); `frontend/nginx.conf` (sem HSTS, sem `limit_req`); `MVP-LOCAL-DECISIONS.md:34`.
- **Observação:** o Compose local serve HTTP em `127.0.0.1`, o que é correto para o MVP local. Em produção, o cookie só é protegido se `NODE_ENV=production` estiver definido e o proxy tratar TLS. Não há validação de que `PUBLIC_ORIGIN` seja `https`. `trustProxy: false` (`app.ts:177`) é adequado para acesso direto e precisará de revisão se houver proxy na frente.
- **Achado de configuração:** `config.ts` não rejeita `NODE_ENV=production` com `PUBLIC_ORIGIN` em `http://`. Isto é um defeito de configuração, mas a regra de produção depende do hosting (GATE). Recomendação: falhar ao iniciar em produção sem `https://`, quando o hosting for definido.

### GATE-05 · Política de senha e troca ou redefinição · Pendente

- **Referência:** `recursos-e-configuracoes.md:1617` (item 16: "política de senha"); `proposta-configuracoes-e-permissoes.md:187` (➕ "redefinir senha e 2FA"). Não existe rota de troca ou redefinição de senha no código.
- **Status:** **Proposta** ➕ e **Pendente**. A criação de senha existe só no seed (`seed.ts:186–187`, mínimo de 16 caracteres para o segredo do seed; o login aceita senha de 1 a 200 caracteres).
- **Impacto:** no MVP local não há como trocar senha; em produção, a política precisa de decisão antes de implementar.

### GATE-06 · Derrubar sessões (PRM-R8) e mudança de permissão sem novo login · Proposta

- **Referência:** `recursos-e-configuracoes.md:1667` (PRM-R8 sem rótulo de status na tabela); `proposta-configuracoes-e-permissoes.md:128` (➕); `PROJECT_STATE.md:47` (PRM-R5 a R9 em aberto).
- **Observação técnico-positiva:** a permissão é recalculada a cada requisição (`app.ts:218–238`, `requireAuth` em `240–255`). Assim, a mudança de perfil vale na próxima chamada, sem novo login. Isso atende ao conteúdo de PRM-R8 no ponto de permissão, mas não há botão nem rota para encerrar sessões de outro usuário.
- **Status:** o botão continua **Proposta**.

### GATE-07 · Política de sessão: TTL fixo de 8 horas, sem inatividade · Pendente

- **Referência:** `config.ts:46` (`sessionTtlHours: 8`); `security.ts`; `app.ts:314–321`.
- **Observação:** não há inatividade, o TTL é absoluto. Não há decisão registrada sobre o tempo de sessão de atendentes. Esta revisão não aprova 8 horas.

## 4. Separação: defeito local, gate e decisão

| Item | Tipo | Status da fonte | Pode ser corrigido sem decisão? |
|---|---|---|---|
| DEF-01 limiter sem poda | DEF | técnico | Sim |
| DEF-02 auditoria sem limite para organização desconhecida | DEF (+ DEC de retenção) | técnico; retenção pendente (P-05) | Sim, parcialmente |
| DEF-03 logs desligados | DEF | técnico | Sim |
| DEF-04 bloqueio por conta | DEC (+ DEF de teste) | decisão de produto não registrada | Não: decisão |
| DEF-05 sessões acumuladas | DEF (+ DEC de "derrubar sessões") | botão: Proposta | Limpeza: sim. Botão: não |
| DEF-06 cookie vencido | DEF | técnico | Sim |
| DEF-07 trim da senha | DEF | técnico | Sim, com recriação do seed local |
| DEF-08 INSERT em sessões | GATE (arquitetura) | defesa em profundidade | Não |
| DEF-09 `auth_find_user` com hash | GATE (identidade) | pendente (P-06) | Não |
| DEF-10 cabeçalhos e limite no proxy | DEF (cabeçalhos) + GATE (HSTS) | técnico + hosting | Cabeçalho: sim |
| DEF-11 cookie duplicado | GATE (hosting) | técnico futuro | Parcialmente |
| GATE-01 identidade, 2FA, convite | GATE / Pendente | CONV-01 aprovado no login; 2FA e convite pendentes | Não |
| GATE-02 hash | Código candidato implementado; runtime produção não verificado | decisão técnica registrada; deploy pendente | Não no hosting |
| GATE-03 limite compartilhado | GATE | decisão de produção pendente | Não |
| GATE-04 hosting e Secure | Código candidato inclui HSTS; hosting/runtime pendente | TLS válido observado, HSTS ausente no domínio | Não no hosting |
| GATE-05 política e redefinição de senha | Pendente / Proposta | ➕ e pendente | Não |
| GATE-06 derrubar sessões | Proposta | ➕ | Não |
| GATE-07 TTL e inatividade | Pendente | sem decisão | Não |

## 5. Testes atuais versus achados

| Achado | Teste existente | Lacuna |
|---|---|---|
| Login inválido genérico | `security.test.mjs:19–26` (cobre) | Sem teste de tempo equivalente |
| Cookie HttpOnly, SameSite, Path | `security.test.mjs:28–37` (cobre) | Não cobre `Secure` em produção nem `Max-Age` |
| Origem e content-type | `security.test.mjs:39–49` (cobre) | Sem teste de login sem origem |
| 401 sem sessão | `security.test.mjs:51–54` (cobre) | Sem teste de cookie vencido (DEF-06) |
| Logout revoga no servidor | `security.test.mjs:56–61` (cobre) | Sem teste de outra sessão do mesmo usuário (DEF-05) |
| Bloqueio após 5 falhas | `security.test.mjs:63–68` (cobre) | Sem desbloqueio, sem poda, sem memória (DEF-01, DEF-04) |
| Expiração de sessão | Nenhum | Ausente (`expires_at` nunca testado) |
| Desativação de usuário invalida sessão | `acesso-usuarios.test.mjs:96–99` cobre auto-inativação; não verifica 401 posterior | Ausente: sessão de usuário inativado deve dar 401 |
| Revogação após mudança de perfil | Nenhum explícito | Ausente (o código recalcula, mas não há teste) |
| Hash de senha | `backend/test/security.test.ts:11–25` (cobre) | Sem teste de tempo fictício |
| Token em SHA-256 | `security.test.ts:27–32` (cobre) | Sem teste de token com formato inválido na requisição |
| Auditoria sem campos sensíveis | `security.test.ts:53–58` (cobre) | Sem teste de organização desconhecida (DEF-02) |
| Logs de erro sem segredo | Nenhum | Ausente (DEF-03) |
| Grants de `password_hash` e `token_hash` | `db-checks.ts:83–86` (cobre, 31/31 segundo PROJECT_STATE, não re-executado) | Sem teste de `auth_find_user` (DEF-09) |
| Cabeçalhos de cache em `/api` | Nenhum | Ausente (DEF-10) |

**Observação sobre `helpers.mjs`:** `tests/e2e/helpers.mjs:5–7` lê `secrets/seed_password.txt` no import. Os testes dependem do arquivo de segredo local. Não há defeito, mas a suíte não roda sem o segredo gerado.

## 6. Como as falhas aparecem nos logs

| Evento | Onde aparece | Observação |
|---|---|---|
| Login bem-sucedido | `audit_events` (`action = 'login_ok'`) | Sem IP e sem cabeçalhos; o detalhe fica vazio |
| Login com senha errada | `audit_events` (`login_fail`, com `actor_user_id`) | O ator é gravado, o que confirma para quem tem leitura do banco que a conta existe |
| Login com organização desconhecida | `audit_events` (`login_fail`, `organization_id` nulo) | Ver DEF-02 |
| Limite atingido (429) | Nenhum registro | Sem auditoria e sem log |
| Erro interno (500) | Nenhum | Ver DEF-03 |
| Requisição comum | Nenhum | Ver DEF-03 |
| Logout | `audit_events` (`logout`) | Só depois da revogação |

A auditoria de login falho grava o identificador do usuário quando a conta existe. Isso significa que quem consultar `audit_events` com acesso ao banco distingue conta existente de inexistente. A coluna não é lida pelo runtime (0002), então o risco é restrito a operadores do banco.

## 7. Recomendações de execução

Ordem sugerida, sem assumir decisões de produção:

1. **DEF-03** primeiro, porque sem logs nenhum outro achado é observável. Corrigir `logger` e adicionar teste de erro forçado.
2. **DEF-01** e **DEF-02**, com testes unitários do limiter (exportar a classe) e de auditoria sem organização.
3. **DEF-06** e **DEF-10** (cabeçalhos e cookie vencido), com testes e2e.
4. **DEF-05** limpeza técnica de sessões, sem botão.
5. **Testes de expiração, inativação e revogação por mudança de perfil**, que são lacunas de verificação, não de código.
6. **DEF-07** trim da senha, depois de confirmar que o seed local pode ser recriado.

Itens que não devem entrar nessa ordem sem decisão: DEF-04 (bloqueio), DEF-08 e DEF-09 (arquitetura), GATE-01 a GATE-07.

## 8. O que esta revisão não prova

- Nenhum dos achados foi reproduzido dinamicamente. Os números de crescimento e as taxas são estimativas de leitura.
- Não verifiquei o tratamento de 401 no frontend (`App.tsx`) (NÃO VERIFICADO).
- Não verifiquei o comportamento do Fastify com `logger: false` em tempo de execução. A conclusão é pela leitura de `logger-factory.js:82–91`.
- Não verifiquei se o registro de varredura de logs de `docs/architecture/PRODUCTION-READINESS-ROADMAP.md:81` foi executado com este código ou com versão anterior. A revisão do coordenador confirmou que o relógio UTC já marcava 2026-12-08 enquanto o contexto local ainda indicava 2026-12-07 (America/Sao_Paulo); como o roadmap não declara fuso, não há evidência de que a data esteja errada. A validade da execução ainda depende de conferir o código/revisão efetivamente usados.
- Não li `docs/architecture/MVP-LOCAL-PLAN.md`, que é a proposta histórica (não aplicável à revisão).

## Adendo do coordenador · 2026-12-08 · DEF-03 supersedido no workspace atual

- O achado DEF-03 apontava `Fastify({ logger: false })` em `backend/src/app.ts:177` e implementação ausente de logs mínimos. Essa referência corresponde a snapshot anterior, não ao arquivo atual.
- O workspace atual configura Fastify com logger `info`, serializers e redaction em `backend/src/app.ts:185–206`; logging automático de requisição é desativado para evitar URLs/query, e a aplicação escreve um evento parametrizado por requisição. `backend/test/auth-hardening.test.ts` (casos DEF-03) verifica método/rota/status e ausência de canários.
- Na validação coordenada de 2026-12-08, backend `npm test` passou **38/38**. Assim, DEF-03 está corrigido no código atual do workspace; a análise estática histórica não deve ser usada para afirmar que o logger está desligado.
- Limite: essa evidência unitária não comprova que a versão esteja no Compose principal nem substitui QA-15 no alvo estável (console, rede e logs). Também não conclui política operacional de retenção, acesso ou coleta centralizada.

## 9. Verificação de integridade

O único arquivo escrito por esta revisão é `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`. O mockup `docs/references/DoctorSale_v2.6.1.html` não foi alterado; o SHA-256 verificado durante a revisão é `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`, igual ao registrado em `docs/references/SHA256SUMS`.

## Adendo do coordenador · 2026-12-08 · DEF-06 corrigido (P1-01)

- **Mudança:** `backend/src/app.ts` (`requireAuth`, handler de erro): quando um cookie `ds_session` com valor é apresentado e a autenticação falha com 401 (token não resolve, sessão expirada ou revogada, usuário inativo ou organização ausente), a resposta 401 inclui `Set-Cookie` de expiração com os atributos atuais (`Path=/; HttpOnly; SameSite=Strict; Max-Age=0`, mais `Secure` quando configurado). Sem cookie ou com valor vazio, não há `Set-Cookie`. Login, logout e status das respostas não mudaram.
- **Unitários:** `backend/test/auth-hardening.test.ts` (3 casos P1-01: cookie que não resolve, sem cookie, cookie vazio). Resultado: `npm test` do backend 41/41; `npm run typecheck` sem erro.
- **E2E:** `tests/e2e/auth-invalid-cookie.test.mjs` (5 casos: malformado, revogado, expirado, sem cookie, fluxo normal de login e logout). Expiração do caso 3 feita por `UPDATE` em uma única linha de `public.sessions` (identificada pelo hash do token de teste) no banco do projeto de QA.
- **Comando e destino:** somente o projeto Compose `doctorsale-verify` (porta 18280, volume `doctorsale-verify-pgdata`). Foi recriado apenas o serviço `api` com `docker compose -p doctorsale-verify up -d --build --no-deps --wait api`, com as variáveis de QA de `scripts/verify-local.sh`. Não houve `down`, remoção de volume, nem contato com `doctorsale-mvp` (porta 18080). Comando de teste: `BASE_URL=http://127.0.0.1:18280 DOCTORSALE_QA_PROJECT=doctorsale-verify node --test --test-concurrency=1 tests/e2e/auth-invalid-cookie.test.mjs tests/e2e/security.test.mjs`. Resultado: 13/13 ok.
- **Dados:** somente usuários sintéticos do seed do roteiro (organização `clinica-demo`) e segredo de seed local; nenhum dado real.
- **Limites:** a execução do caso "antes da correção" contra a imagem antiga não foi capturada, porque o `api` de QA já havia sido recriado com o código novo quando o teste rodou. A cobertura de 401 no frontend (`App.tsx`) não foi verificada. Não foi executada a suíte completa de `verify-local.sh`. Não houve deploy, publicação, migration nem commit.

## Adendo do coordenador · 2026-12-08 · DEF-10 parcial: `Cache-Control: no-store` na API (P1-03, parte implementável)

- **Mudança:** `frontend/nginx.conf`, bloco `location /api/`: `add_header Cache-Control "no-store" always;`. Como em Nginx um `add_header` dentro de `location` deixa de herdar os do `server`, os quatro cabeçalhos existentes (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`) foram repetidos no mesmo bloco, com os mesmos valores. Nenhum cabeçalho foi removido; a interface estática (`location /`) não foi alterada.
- **Teste:** `tests/e2e/proxy-security-headers.test.mjs` (5 casos): login 200, `/api/me` 200 com sessão, `/api/me` 401 sem sessão, `/api/conversations` 401, login 401 inválido. Cada caso exige `no-store` e os cabeçalhos existentes; o login também confere `HttpOnly` e `SameSite=Strict` no cookie; a interface confirma que não recebeu `no-store`.
- **Linha de base:** antes da mudança, o mesmo teste deu 1/5 (falhou nos quatro casos de API por `Cache-Control` ausente; a interface passou). Os cabeçalhos de login e 401 foram lidos por `curl`, sem `Cache-Control`.
- **Comando e destino:** QA isolado, projeto Compose `doctorsale-p103`, porta `18380`, volume novo `doctorsale-p103-pgdata`, imagens `doctorsale-p103-{api,web}:local`. Subida com `docker compose -p doctorsale-p103 up -d --build --wait`; depois, somente `docker compose -p doctorsale-p103 up -d --build --wait web` para reconstruir o proxy. Não houve `down`, remoção de volume, nem contato com `doctorsale-mvp` (porta 18080) nem com `doctorsale-verify` (porta 18280), que já estavam em uso por outra verificação.
- **Testes:** `BASE_URL=http://127.0.0.1:18380 SECRETS_DIR=<repo>/secrets/ node --test --test-concurrency=1 tests/e2e/proxy-security-headers.test.mjs`: 5/5 ok (após a mudança). `tests/e2e/security.test.mjs` no mesmo destino: 8/8 ok. `npm run build` em `frontend/` (tsc + vite): sucesso.
- **Dados:** somente usuários sintéticos do seed do roteiro (organização `clinica-demo`) e segredo de seed local; nenhum dado real, nenhum segredo copiado para o repositório.
- **Não feito, por decisão:** nenhum `limit_req` ou limiar de tráfego (política pendente); nenhum HSTS (exige HTTPS, GATE-04); nenhuma mudança de hosting/origem; nenhuma alteração em Compose principal, dependências, deploy ou commit.
- **Limites:** o teste cobre o proxy de QA, não o alvo de produção nem o hosting real. Não foi verificado cache de intermediários reais. A cobertura de `Cache-Control` para a interface estática fica fora deste ajuste. O item de limite de requisição de DEF-10 e GATE-03 continua aberto. O QA `doctorsale-p103` segue de pé para inspeção; a remoção (`docker compose -p doctorsale-p103 down`, sem `-v`) é ação manual separada.

## Adendo técnico · 2026-12-08 · P1-02: senha sem trim no login

- **Mudança:** `backend/src/app.ts`: o login passou a ler `password` pelo helper `secretText`, que valida presença, tipo e limites (1 a 200 caracteres) sobre o valor original, sem `.trim()`. O helper `text()` permanece para os demais campos. Login, logout, cookie, seed, schema e política de senha não mudaram.
- **Unitários:** `backend/test/auth-hardening.test.ts`, casos P1-02 (3 casos): senha com espaços autentica só com o valor exato e a variante aparada retorna 401 com `login_fail` auditado; senha sem espaços mantém o comportamento; senha vazia e não textual continuam 400. Resultado: `npm run typecheck` sem erro; `npm test` do backend 44/44.
- **E2E:** não executado nesta fatia. Não houve subida de stack.
- **Limites:** a cobertura de sucesso é verificada pelo ramo de verificação de senha (o teste não conclui a sessão, pois o pool é falso). Política de senha, tamanho mínimo e tratamento de senhas compostas apenas de espaços continuam pendentes de decisão.

## Errata de status · autenticação atual · 2026-12-14

As conclusões nas seções históricas acima descrevem uma versão anterior e não devem ser usadas como lista de defeitos atuais sem esta reconciliação:

- **DEF-01/02:** substituídos pelo `LoginThrottleStore` com estado PostgreSQL compartilhado (migration 0041), HMAC do par organização/e-mail, reservas com lease, limite de chaves, slots de verificação e sweep. Falhas só são auditadas quando a conta é conhecida; slug/usuário inexistente não cria linha sem organização. A suíte `backend/test/login-throttle.test.ts` passou 8/8 em PostgreSQL 16, conforme `docs/qa/LOGIN-THROTTLE-POSTGRES-QA-20261214.md`.
- **DEF-03:** supersedido pelo logger redigido e registro mínimo de método, rota e status; a query string, cookies, corpo e stack não são logados. O adendo de 2026-12-08 e `backend/src/app.ts` descrevem a implementação atual.
- **DEF-06/07/10 (cabeçalho):** corrigidos conforme adendos de 2026-12-08: cookie inválido/expirado é limpo, senha não sofre trim e `/api/` envia `Cache-Control: no-store` preservando os cabeçalhos de segurança.
- **DEF-11:** corrigido no commit `520465b`: cookies `ds_session` duplicados são recusados antes da consulta de sessão e recebem `Set-Cookie` de expiração. `backend/test/auth-hardening.test.ts` cobre que a sessão não é resolvida; CI push 49336640854 e PR 49336669677 passaram com backend 965/965. Relatório: `docs/qa/AUTH-DUPLICATE-COOKIE-QA-20261214.md`.

Pontos ainda abertos após a leitura atual:

- Bloqueio por conta após falhas continua sendo uma decisão de produto com risco de negação de serviço direcionada; limite compartilhado e slot local não decidem a política de desbloqueio, limite por origem ou proxy confiável.
- Não há evidência aqui de processo operacional/alertas/retention para o sweep do throttle em ambiente hospedado; falha de armazenamento é fail-closed.
- Política de retenção de sessões/auditoria, expiração/inatividade escolhida, recuperação e troca de credencial, segundo fator e convite permanecem sujeitos às decisões e requisitos anotados nos documentos de produto. Não converter propostas em requisitos.
- Prefixo `__Host-`, `Secure`, TLS/proxy e confiança em cabeçalhos dependem de validação no hosting real. Cookies duplicados já são recusados pelo backend. Nenhum alvo de produção foi verificado nesta revisão.

Esta errata é leitura de código e evidências locais já registradas; não executou testes adicionais e não certifica a produção. O primeiro cliente continua NÃO LIBERADO até fechar os gates globais, privacidade, hosting, provedores, aceite e go-live.

## Reconciliação com o código atual · 2026-12-14

Esta seção atualiza os achados históricos acima sem apagar a linha de base de 2026-12-07/08:

- **DEF-10, cache de respostas `/api/`: corrigido localmente.** `frontend/nginx.conf` aplica `Cache-Control: no-store` a toda resposta `/api/`, inclusive erros, e preserva os cabeçalhos de segurança nos blocos de proxy. `tests/e2e/proxy-security-headers.test.mjs` verifica login, `/api/me`, 401 e a interface fora do escopo. O adendo P1-03 registra execução QA 5/5 e os limites de hosting; a interface estática segue com sua própria política de cache.
- **DEF-10, limite no proxy por origem: continua gated.** O login agora limita tentativas compartilhando estado no PostgreSQL (migration 0041), usando digest HMAC e reserva/lease antes da consulta de conta. `login-throttle.ts` também limita verificações concorrentes por processo e falha fechado se o armazenamento não estiver disponível. `backend/test/login-throttle.test.ts` cobre as funções com PostgreSQL; regressão oficial do commit `6acb497` passou 985/985 no run `49400895097`. Não há `limit_req` no Nginx: sem validar o endereço real do cliente através do proxy externo, uma regra local pode agrupar todos os usuários no IP do proxy. O limite por origem e a confiança de proxy continuam decisão/homologação do hosting; não declarar ausência de limitação por conta.
- **GATE-03 revisado:** a parte de limite compartilhado por conta foi implementada no estado atual, mas limite por origem, dimensionamento/capacidade e comportamento operacional ainda precisam homologação no hosting. A referência de 2026-12-07 à memória por processo é histórica.
- **GATE-04 continua aberto:** o Nginx interno não emite HSTS porque TLS termina fora dele. Ainda falta verificar o domínio HTTPS, o cookie Secure no caminho efetivo, cabeçalhos TLS e a confiança de proxy no EasyPanel/Cloudflare, sem tocar no servidor de produção.
- **GATE-01/GATE-05 continuam abertos:** não há MFA, recuperação/troca de senha ou processo validado de convite/credencial inicial. O relatório não converte a proposta de 2FA/política de senha em requisito aprovado.

## Atualização de HSTS · 2026-12-15

A leitura somente `GET`/`HEAD` do domínio público em 2026-12-14 confirmou HTTPS/TLS válido, mas não encontrou `Strict-Transport-Security` na página nem no endpoint de readiness. O candidato local agora emite `Strict-Transport-Security: max-age=31536000` em todas as respostas do Nginx web, incluindo os quatro `location` com `add_header` próprio. A regressão `tests/e2e/proxy-security-headers.test.mjs` exige HSTS nos caminhos de API e na interface. O smoke runtime `tests/e2e/nginx-proxy-header-smoke.test.mjs` passou 3/3 na CI, com container efêmero; runs push `49445049364` e PR `49445053797` passaram 5/5 jobs cada no commit `495278e`. Nenhum container local foi iniciado.

O cabeçalho ainda não está publicado no domínio. TLS e o caminho EasyPanel/Cloudflare precisam de homologação ponta a ponta; **GATE-04 continua aberto**. Nenhuma alteração remota foi feita. Parecer focal: `docs/qa/HSTS-HEADER-QA-20261215.md`.

A CI citada valida o commit de código `6acb497` (run `49400895097`) e o HEAD documental `db283f1` (run `49402153751`), ambos 5/5 jobs com backend 985/985; isso não é homologação do proxy/hosting de produção. A revisão semântica global das 247 rotas e a liberação do primeiro cliente permanecem pendentes.


## Errata · decisão e implementação de Argon2id · 2026-12-15

A seção histórica GATE-02 foi reconciliada: a decisão de usar Argon2id para novas credenciais e rehash transparente de scrypt no próximo login está registrada em `MVP-LOCAL-DECISIONS.md`; o candidato implementa isso em `security.ts` e `0059_master_password_reset.sql`. Testes de segurança e bootstrap cobrem a migração, e CI do código `495278e` passou em push/PR. A aplicação ativa não foi atualizada: o endpoint público ainda reportou schema `0058`, anterior à migration `0059`. Não inferir o estado do hash no servidor nem liberar login/uso de cliente com base na branch. GATE-02 local está resolvido no candidato; validação de runtime depende de release autorizada. Nenhum deploy ou acesso autenticado foi feito.

## Atualização GATE-03 · capacidade e saturação global · 2026-12-16

Revisão do login confirmou novo bloqueador de disponibilidade: migration `0041` limita o estado compartilhado a 10.000 combinações HMAC de slug/e-mail. O endpoint reserva uma chave antes de verificar se organização/conta existem; ao saturar, `login_throttle_reserve` responde `saturated` e o login fail-closed responde 503 a todos até a limpeza recuperar capacidade. O limite de quatro verificações por processo não mitiga a criação de chaves únicas; não há limite confiável por origem identificado no Nginx. A chave de identidade de origem não pode vir de cabeçalho não confiável.

Parecer `docs/qa/LOGIN-THROTTLE-CAPACITY-REVIEW-20261216.md`. GATE-03 só pode fechar com regra de origem validada no edge/proxy, confirmação de que o origin não é contornável, monitoramento/alerta e calibração de capacidade. Nenhum teste de carga, alteração remota ou servidor foi executado/modificado. Este risco reforça (não substitui) a decisão pendente de mitigação para bloqueio direcionado por conta (DEF-04).
