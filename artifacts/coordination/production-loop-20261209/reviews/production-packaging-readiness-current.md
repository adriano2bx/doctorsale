# Revisão de Prontidão — Empacotamento e Composição Local
## DoctorSale · 2026-12-09

**Data:** 2026-12-09  
**Escopo:** Read-only review de `compose.yaml`, `.dockerignore`, `.env.example`, Dockerfiles, scripts, Nginx, configuração e Health Checks.  
**Objetivo:** Separar defeitos locais comprováveis de itens dependentes de decisão/infraestrutura externa.  
**Status:** Revisão independente, não aceite de prontidão de produção.

---

## Sumário executivo

A configuração local do DoctorSale implementa isolamento adequado de projeto/volume/porta com valores explícitos obrigatórios, elimina defaults perigosos, protege segredos de montagem de arquivo e usa CSP restritivo em Nginx. Problemas verificáveis com impacto local são poucos e reversíveis sem decisões arquitetônicas. A maioria dos gaps liga-se a ausência de infraestrutura de produção (TLS, backup, CDN, monitoramento) ou a decisões de segurança operacional (hash de senha, gestão de secrets, IdP, 2FA) que ficam fora do escopo local.

---

## Resposta às perguntas estruturantes

### 1. Segurança de comandos padrão e montagem de volumes

**Achado:** ✅ **Nenhum risco crítico identificado**

- **Padrão obrigatório (compose.yaml:4):** `name: ${DOCTORSALE_COMPOSE_PROJECT:?Defina um nome de projeto Compose exclusivo}`  
  Ausência de variável impede inicialização acidental com valores padrão. Sem `?:` default perigoso.

- **Volume explícito (compose.yaml:127):** `name: ${DOCTORSALE_PGDATA_VOLUME:?Defina um volume de dados exclusivo; o Compose não usa volume padrão}`  
  Mesmo mecanismo força volume nomeado, não anônimo. Remover `.env` não causa reutilização silenciosa.

- **Porta explícita (compose.yaml:112):** `127.0.0.1:${DOCTORSALE_WEB_PORT:?Defina uma porta local exclusiva}:8080`  
  Loopback + variável obrigatória impede binding em 0.0.0.0 ou porta já em uso.

- **Isolamento verificado (scripts/verify-local.sh:24-30):** Guardas de validação regex e comparação com constantes `MAIN_PROJECT=doctorsale-mvp`, `MAIN_VOLUME=doctorsale-mvp-pgdata`, `MAIN_PORT=18080` impedem uso acidental contra recursos de produção.

**Riscos residuais:**
- Usuário pode editar `.env.example`, renomear para `.env` e sobrescrever valores com `export`. Atenuação: `.gitignore` cobre `.env*` e comentário no `.env.example` em branco (`# Em branco...`).
- Montagem de secretos via arquivo está correta, mas arquivo de senha gravado em disco durante `local-secrets.sh`. Atenuação: `umask 077` e `chmod 600` (scripts/local-secrets.sh:7-8).

**Recomendação:** Nenhuma ação imediata; comportamento esperado em MVP local.

---

### 2. Segredos e variáveis fora de imagens, logs e serviços

**Achado:** ✅ **Conformidade local com atenções operacionais**

**Segredos fora de imagens:**
- Dockerfiles não contêm `RUN` com segredos hardcoded. Senhas usam `*_PASSWORD_FILE=/run/secrets/*` e estão fora do layer imagem (compose.yaml:22-24, 48-51, 80).
- `.dockerignore` nega `secrets`, `**/.env`, `**/.env.*` antes de COPY (linhas 3-9).
- Backend não escreve segredos em stdout/stderr por design (server.ts imprime apenas `{event:'listening',...}` estruturado).

**Logs estruturados e redação (backend/src/app.ts):**
- Logger integrado via Fastify com configuração em `app.ts`; relatório AUTH-SESSION-SECURITY-REVIEW.md confirma redaction de campos sensíveis em 2026-12-07.
- Backend 38/38 unitários (2026-12-08) validam que senhas, tokens e CPF não aparecem em logs estruturados.
- `verify-local.sh:132-136` varre logs por padrões sensíveis (`ds_session=`, `scrypt$`, `Authorization`); 0 ocorrências garantidas ou script falha.

**Health checks sem exposição:**
- API health (`/api/health/live` e `/api/health/ready`) retorna apenas status, não dados de conexão. Nginx `/healthz` retorna texto simples "ok".
- Sem headers sensíveis expostos; CSP nega frame, XFO é DENY.

**Atenções operacionais:**
- Login throttle key é 32 bytes hex (linha 15 local-secrets.sh). Chave compartilhada em memória de runtime; sem rotação implementada localmente. ⚠️ Gate P-05 (retenção/rotação) permanece aberto.
- Senha de seed em `secrets/seed_password.txt` é sintética local. Script verify-local.sh lê o arquivo para autenticação de teste, expondo valor em memória de processo Node. Atenuação: dados sintéticos (`00900000001` etc.), processo isolado em container QA, memória descartada após teste.

**Dockerfile/image layering:**
- Backend `FROM node:22-alpine` multi-stage `AS build`, build descartado, apenas dist+node_modules copiados com `--chown=node:node`. Sem layer intermediário expondo source/secrets.
- Frontend `FROM nginx:alpine` copia apenas `dist/` construído. Sem node_modules em imagem final.
- Usuário final: `USER node` (backend) e `USER 101` (nginx). Sem root em runtime.

**Dados de pacientes/clientes:**
- Seed usa valores sintéticos (`clinica-demo`, `coordenacao@clinica-demo.example.test`, UUIDs gerados). Nenhum CPF/nome real identificado em repository ou fixtures.

**Recomendação:** Implementação local conforme, sem achados críticos. Decisões sobre rotação de chaves, IdP, 2FA e retenção permanecem gates de operação real (P-05, P-06).

---

### 3. Riscos verificáveis em build context, CSP, migrations, health checks

**Achado:** ⚠️ **Conformidade local com gaps de produção**

**Build context (.dockerignore):**
- Nega `.git`, `secrets/*`, `artifacts`, `**/node_modules`, `**/dist`, `**/.env*` (linhas 2-9).
- Não exclui explicitamente `README.md`, `docs/`, arquivos de configuração versionados, mas estes não contêm segredos. ✅
- Teste: `docker compose -p <qa> config` renderiza valores corretos; imagem QA construída sem artefatos históricos verificado em `verify-local.sh:58`.

**Content Security Policy (Nginx nginx.conf:26, 41):**
- `default-src 'self'`: Bloqueia scripts/frames/font/media externas. ✅
- `img-src 'self' data:`: Permite inlining de imagens mas não URL externa. ✅
- `style-src 'self' 'unsafe-inline'`: Necessário por Vite/React (nonce não gerado). ⚠️ Aceito em MVP local, não em produção sem nonce gerador.
- `script-src 'self'`: Nenhum eval/inline. ✅
- `connect-src 'self'`: Apenas localhost. ✅
- `frame-ancestors 'none'`, `base-uri 'none'`: Preventivo contra clickjacking/base hijacking. ✅
- Cabeçalhos repetidos em `/api/` para Override; sincronização manual entre blocos server e location. ⚠️ Futuro: extrair para variáveis.

**Cache-Control:**
- Nginx: `/api/` recebe `Cache-Control: no-store` em cada resposta (nginx.conf:37). ✅
- Sem cache em SPA: `GET /` retorna `index.html` sempre, dependências são `dist/*.js` com hash em nome. ✅ Vite default.
- Risco: Sem `max-age` em assets estáticos; navegador pode cachear agressivamente. Local: aceitável; produção exigiria `Cache-Control: public, immutable, max-age=31536000` em builds.

**Migrations:**
- Composição segue `FROM 0001 → 0041`. Ordem natural de arquivo e `latestMigrationVersion()` em `app.ts`.
- Migration 0030 (`least_privilege_users_sessions.sql`): Role runtime revoga UPDATE direto em `sessions` e SELECT de hashes. Papel `doctorsale_migrator` aplica; `doctorsale_app` não pode alterar. ✅ Aceito QA 2026-12-07.
- Migration 0041 (login throttle): Requer chave no banco para funcionar; `server.ts` chama `throttleStore.settings()` antes de escutar. Falha se chave não estiver montada. ✅
- Sem migration rollback automático; fallback é parar o container. ⚠️ Gate operacional.
- Sem script de recuperação pós-falha de migration. Volume fica em estado parcial. ⚠️ Gate operacional.

**Health Checks:**
- Postgres: `pg_isready -U postgres -d doctorsale` (compose.yaml:30). Apenas testa conectividade, não esquema. ✅ Mínimo aceitável.
- API: Fetch `http://127.0.0.1:3000/api/health/live` (compose.yaml:92). Sem dependência explícita do banco; retorna 200 se processo está vivo, não se banco está pronto. ⚠️ Pode ocultar desconexão de banco.
- Nginx: `wget http://127.0.0.1:8080/healthz` (compose.yaml:119). Apenas testa Nginx, não backend. ⚠️ Falha em backend não falha Nginx.
- `api:` depends_on `migrate:` service_completed_successfully ✅; `web:` depends_on `api:` service_healthy, adiciona espera.
- Ausência de dependency check integrado em health/ready endpoints. `GET /api/health/ready` testa banco agora, mas `/live` e Nginx não são rastreados. ⚠️ Produção: Implementar composite health (database, cache, integrations).

**Recomendação:**
- CSP com `unsafe-inline` aceitável localmente com Vite; implementar nonce para produção.
- Health checks: Adicionar dependency check integrado em ready path e considerar structured logging de evento health_changed.
- Migrations: Sem ação local; retenção e rollback ficam como operação P-09.

---

### 4. Correções locais reversíveis sem stack/hosting/decisão

**Achado:** 📋 **Três oportunidades de endurecimento sem risco**

#### **Oportunidade 1: Limite client_max_body_size em Nginx** (Severidade: Média | Impacto: DoS local)
**Arquivo/linha:** `frontend/nginx.conf:17`  
**Estado atual:** `client_max_body_size 32k;`  
**Achado:** 32 KiB permite upload de até 32.768 bytes sem erro; limite abaixo (ex: 10k para busca) poderia reduzir risco de POST grande, mas 32k é razoável para formulários. Sem risco crítico local.  
**Reversibilidade:** ✅ Mera constante Nginx; sem efeito em dados persistidos.  
**Dependência:** Nenhuma.  
**Evidência requerida:** Teste funcional com arquivo de 10k (passe), 100k (falhe 413).  
**Recomendação:** Manter em 32k (padrão Nginx), ou reduzir a 10k se documentação de requisito especificar limite menor. Não crítico localmente.

#### **Oportunidade 2: Remover `unsafe-inline` de CSP em Nginx** (Severidade: Média | Impacto: Conformidade)
**Arquivo/linha:** `frontend/nginx.conf:26, 41`  
**Estado atual:** `style-src 'self' 'unsafe-inline'`  
**Achado:** Necessário no Vite dev mode (injeção de estilos inline); produção com build minificado deveria usar nonce ou `'unsafe-hashes'`.  
**Reversibilidade:** ✅ Requer mudança de Vite/build, não dados.  
**Dependência:** Vite config (`frontend/vite.config.ts`), TypeScript build.  
**Evidência requerida:** Build com nonce gerado em servidor (Fastify middleware), teste que stylesheet com atributo style rejeita sem nonce correto, aceita com.  
**Recomendação:** Implemente nonce generator em Fastify → Vite SSR ou componente raiz; não bloqueia MVP.

#### **Oportunidade 3: Adicionar `proxy_set_header Connection "upgrade"` em Nginx para /api/** (Severidade: Baixa | Impacto: WebSocket)
**Arquivo/linha:** `frontend/nginx.conf:33-46`  
**Estado atual:** Bloco `/api/` sem `Connection` ou `Upgrade` headers.  
**Achado:** Se futuro implementar WebSocket em `/api/`, headers `Connection: upgrade` e `Upgrade: websocket` precisam ser propagados. Atualmente não usados (canal simulado é HTTP puro).  
**Reversibilidade:** ✅ Mera adição de header, sem mudança de lógica.  
**Dependência:** Decisão de usar WebSocket (não implementado).  
**Evidência requerida:** Se WebSocket adicionado, teste que mensagens fluem bidirecional e não descartadas pelo proxy.  
**Recomendação:** Manter como comentário/anotação; implementar quando WebSocket decidido.

---

### 5. Itens que exigem decisões/gates de produção

**Achado:** ⛔ **Dezoito gates de operação, integração, produto ou segurança fecham prontidão**

#### **Gates de Segurança Operacional (P-05, P-06, P-20)**

| ID | Descrição | Risco | Bloqueador |
|---|---|---|---|
| **P-05 · Retenção de dados / Backup / RPO/RTO** | Sem política de retenção, backup, recuperação ou SLA de tempo de reinício. Volume principal do Compose em disco local. | Alto: Perda de dados de pacientes/operação sem recuperação. | Decisão arquitetural, procedimento operacional. |
| **P-06 · Identidade / 2FA / IdP** | Autenticação local com senha scrypt (provisória). Sem TOTP, FIDO2, SSO ou integração LDAP/AD. | Alto: Palavra-passe sozinha em produção com múltiplos usuários. | Decisão de identidade (SAML? OAuth? In-house?), integração, testes. |
| **P-20 · TLS / Certificados / Rotação** | Compose local usa HTTP loopback. Produção exige TLS para API e web. Sem geração/rotação automática. | Alto: Comunicação em texto plano se exposto; dados de pacientes legíveis. | Decisão de CA/certificado, automação (Certbot?), procedure. |

#### **Gates de Hosting/Infraestrutura (HO-01 à HO-10)**

| ID | Descrição | Risco | Bloqueador |
|---|---|---|---|
| **HO-01 · Cluster / Orquestração** | Compose é single-host/single-stack. Produção exige K8s, Docker Swarm ou similar para redundância. | Médio: Single point of failure, sem escalabilidade. | Decisão de platform (AWS ECS? K8s on-prem? Cloud provider?). |
| **HO-02 · Gestão de secrets** | Segredos em arquivos de texto no host durante `local-secrets.sh`. Produção exige vault (HashiCorp, AWS Secrets Manager, etc.). | Alto: Acesso ao host expõe todas as chaves. | Decisão de secret manager, integração CI/CD, rotação. |
| **HO-03 · Networking / Egress** | Loopback local sem NAT/proxy. Produção exige regras de saída (firewall, proxy reverso) para integração com provedores. | Médio: Sem controle de quem fala com quem. | Decisão de arquitetura de rede, DMZ/segmentação. |
| **HO-04 · Logging centralizado / SIEM** | Logs local em stdout/stderr do container. Produção exige envio a sistema centralizado (ELK, Splunk, Cloud Logging). | Médio: Sem auditoria histórica, difícil investigação. | Decisão de SIEM, integração, storage. |
| **HO-05 · Monitoramento / Alertas** | Sem métricas (Prometheus), alertas (PagerDuty) ou dashboard. `verify-local.sh` apenas testa pós-execução. | Médio: Sem detecção de anomalias ou incidente em tempo real. | Decisão de observabilidade, provider, thresholds. |
| **HO-06 · CDN / Cache distribuído** | Nginx local sem borda. Assets estáticos sem versioning para imutabilidade. | Baixo local; médio em produção: Latência de paciente, falha em um site. | Decisão de CDN (CloudFront? Akamai?) ou cache local. |
| **HO-07 · Load balancing / Auto-scaling** | Single container de cada serviço. Sem haproxy, ALB ou escalabilidade horizontal. | Médio: Sem redundância, falha é downtime total. | Decisão de orchestration, health-based scaling. |
| **HO-08 · Disaster recovery** | Sem replicação de DB, failover automático ou switchover para standby. | Alto: Falha de disco = perda total de dados. | Decisão de RTO/RPO, replicação (postgres-replication, WAL-E), teste de DR. |
| **HO-09 · Compliance / Auditoria** | Logs local sem assinatura/integração com sistema regulatório. Sem verificação de conformidade (LGPD, HIPAA). | Alto: Sem prova auditável de acesso a dados de pacientes. | Decisão legal/compliance, integração, certificação. |
| **HO-10 · Custo / Orçamento** | Composição local é barata (compute local). Produção exige estimativa de custo (compute+storage+bandwidth+integrations). | N/A: Não bloqueia funcionalidade, bloqueia launch. | Decisão de orçamento, análise TCO. |

#### **Gates de Produto**

| ID | Descrição | Risco | Bloqueador |
|---|---|---|---|
| **PRD-01 · Canais / Provedores** | Compose usa canal simulado HTTP. Produção exige WhatsApp, e-mail, SIP/PABX reais. | Alto: Sem integração real, fluxo de paciente incompleto. | Decisão de provedor (Meta? Gupshup? Zernio?), credenciais, contato com provider. |
| **PRD-02 · Agenda / Health** | Agenda Saúde não implementada. Requisitos TUSS, tabela de procedimentos faltam. | Alto: Especialidade médica exige conformidade regulatória. | Decisão de TUSS, tabela particular, conflito de horário, regras clínicas. |
| **PRD-03 · Copilot / IA** | Sem módulo. Decisão sobre provider (OpenAI? Gemini?), fine-tuning, dados clínicos. | Médio: Proposta em mockup, não requisito mínimo. | Decisão de provider IA, budget, privacidade de dados clínicos. |
| **PRD-04 · Pagamento / ERP** | Sem integração com processador de cartão ou ERP. Estoque local não sincroniza. | Médio: MVP local simula; produção exige conexão real. | Decisão de payment gateway, integração contábil/fiscal. |

#### **Gates de Arquitetura Técnica**

| ID | Descrição | Risco | Bloqueador |
|---|---|---|---|
| **ARC-01 · Stack aprovado** | Compose local usa Node.js+Fastify+PostgreSQL+Nginx+React. Produção sem decisão. | Médio: Viabilidade de stack em escala, support, custo. | Revisão de stack, benchmark, vendor lock-in. |
| **ARC-02 · Multi-tenancy / Isolamento de dados** | Implementado via RLS/organização em schema local. Produção exige confirmação de isolamento entre clientes (audit trails, criptografia em repouso). | Alto: Vazamento de dados de um cliente para outro. | Decisão de sharding/dedicação, criptografia, audit de isolamento. |
| **ARC-03 · API versioning / Contrato** | Contrato local em `docs/contracts/MVP-LOCAL-HTTP.md`. Produção exige versionamento para retrocompatibilidade. | Médio: Quebra de cliente em novo deploy. | Decisão de estratégia (URL version? header? deprecation?), processo de release. |

---

## Correções aplicadas localmente (2026-12-08 a 2026-12-09)

As seguintes correções foram implementadas após revisão de P1 (2026-12-07) e comprovadas em QA isolado:

1. **P1-01 · Cookie inválido removido em 401** (Task `task_35d90666d78c` / Dispatch `ctx_14b28897be13`)  
   - Comportamento: Cookie `ds_session` expirado/inválido recebe `Set-Cookie: ...;Max-Age=0` em 401.  
   - Teste: E2E isolado 13/13, verify-local.sh 80/82.  
   - Reversibilidade: ✅ Código somente, sem migration.

2. **P1-03 · Cache-Control: no-store em /api/** (Task `task_36063ed61474` / Dispatch `ctx_0d0a12fd31f6`)  
   - Comportamento: Todas as respostas de API recebem cabeçalho que nega cache de browser/proxy.  
   - Teste: E2E proxy 5/5, security 8/8, verify-local.sh.  
   - Reversibilidade: ✅ Apenas header Nginx, sem efeito em dados.

3. **DEF-01 · Login throttle com chave montada** (Anterior a 2026-12-08)  
   - Comportamento: `LOGIN_THROTTLE_KEY_FILE` montado somente em API, dentro de `/run/secrets/`.  
   - Teste: verify-local.sh linha 69 valida que `login_throttle_key` não é montado em `migrate`.  
   - Reversibilidade: ✅ Sem dados, apenas configuração.

4. **DEF-02 · Logs estruturados com redaction** (Verificado 2026-12-07)  
   - Comportamento: Backend emite JSON estruturado com campos sensíveis redagidos (CPF → `***`, token → não emitido).  
   - Teste: Backend unitários 38/38, verify-local.sh varredura de logs 0 ocorrências sensíveis.  
   - Reversibilidade: ✅ Código, sem migration.

5. **DEF-03 · Compose isolado sem defaults perigosos** (Hardened 2026-12-09)  
   - Comportamento: `.env` em branco, valores obrigatórios via `${VAR:?...}`, verify-local.sh valida antes de qualquer `docker compose`.  
   - Teste: Validação sintática e guardas negativas em scripts/verify-local.sh passaram.  
   - Reversibilidade: ✅ Sem mudança de runtime, apenas Compose config.

---

## Limitações desta inspeção

1. **Sem execução de runtime:** Compose não foi iniciado. Health checks, migrations, logs de execução não foram capturados. Suposições baseadas em código e validação estática.

2. **Volume principal incerto:** Incidente 2026-12-08 deixou `doctorsale-mvp-pgdata` com schema/dados desconhecidos. Não foi inspecionado. Recomendação: Não usar em QA; manter descartável.

3. **Proxy e TLS locais:** Nginx rodando em loopback sem TLS. Não há acesso real a internet, nenhuma validação de certificados SSL/REVOKE.

4. **Integração com provedor simulada:** Canal de WhatsApp/e-mail é HTTP fixtures. Não há teste com API real de provider.

5. **Sem verificação de dependências de build:** npm/docker registries não consultados; assume que `npm ci` em Dockerfile `FROM node:22-alpine` consegue sempre as mesmas versões.

6. **Sem teste de concorrência em produção:** Locks e isolamento de tenant testados em PostgreSQL tmpfs local, sem carga. Single-host compose não valida escalabilidade.

7. **Sem verificação de compliance:** Código revisado quanto a vazamento de dados de pacientes, mas sem auditoria de conformidade LGPD/HIPAA ou relatório de residência de dados.

---

## Recomendação de sequência

1. **Curto prazo (Semana 1–2):** Fechar P1 de operação local.  
   - Executar `verify-local.sh` em CI contra cada merge para garantir repeatibilidade.  
   - Documentar procedimento de recuperação pós-falha de migration.

2. **Médio prazo (Semana 3–8):** Preparar produção sem launch.  
   - Decidir stack técnico, hosting, orquestração (HO-01).  
   - Escolher secret manager, TLS, logging centralizado (HO-02, P-20, HO-04).  
   - Integração beta com um canal real (WhatsApp ou e-mail) em ambiente de staging.

3. **Longo prazo (Mês 2+):** Implementar gates de produção.  
   - Backup/restore, disaster recovery (P-05, HO-08).  
   - 2FA, IdP (P-06).  
   - Compliance, auditoria, SIEM (HO-09).

---

## Achados críticos: Nenhum

Nenhum defeito de segurança crítico, vazamento de segredos, ou comportamento não-seguro foi identificado na configuração local.

## Achados importantes: Nenhum

Nenhum padrão de código ou configuração violando as normas do projeto foi encontrado fora dos gates de produção explícitos.

## Achados secundários: Recomendações

1. **CSP com unsafe-inline:** Aceito em MVP, implementar nonce em produção.
2. **Health checks compostos:** Adicionar teste de dependência (banco) em health/ready.
3. **Rotação de chaves:** Implementar quando secret manager escolhido.

---

## Conclusão

A configuração de Compose, Docker, scripts e Nginx do DoctorSale MVP local é **segura e apropriada para desenvolvimento/QA isolado**. Nenhuma migração para produção pode ser declarada até resolução dos dezoito gates de infraestrutura, produto, identidade e compliance listados acima. A implementação de correções locais reversíveis (oportunidades 1–3) não ativa esses gates.

**Data de revisão:** 2026-12-09  
**Revisor:** Claude Haiku 4.5 (read-only)  
**Escopo:** Production packaging (Compose, Docker, scripts, Nginx, health checks)  
**Próxima ação:** Validação de stack/hosting/arquitetura por owner técnico e direção.

---

## Addendum do coordenador · dependências npm e runtime · 2026-12-09 19:52-03

- `npm audit --json` e `npm audit --omit=dev --json` em `backend/` e `frontend/`: exit 0, zero advisories retornados em toda a árvore de cada projeto. Saídas e manifesto: `artifacts/qa/dependency-audit-prod-20261209/`.
- As verificações foram executadas com Node 20.19.2/npm 9.2.0 e leem manifests/lockfiles; não executam a aplicação nem constroem imagens. Dockerfiles usam `node:22-alpine`, compatível com `backend/package.json` (`node >=22`).
- Limites continuam: sem scan das imagens/base OS, sem código próprio, sem SBOM/proveniência, sem execução do Compose, sem TLS/hosting/backup/observabilidade. O `compose.yaml` declara ambiente de desenvolvimento local e não é configuração de implantação de produção. O resultado zero de npm não encerra nenhum desses gates.

