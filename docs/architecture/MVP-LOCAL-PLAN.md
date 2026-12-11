# DoctorSale — Plano local de MVP (proposta técnica)

**Status deste documento:** **PROPOSTA — não aprovada.** Nenhum item abaixo é requisito aprovado, stack aprovada ou decisão tomada. Itens de produto mantêm os status da fonte; itens técnicos são propostas deste plano.
**Data:** 2026-12-04 · **Tarefa:** task_e494b9349029 · **Escopo:** somente este arquivo. Nenhum código, dependência, runtime, contêiner ou serviço externo foi criado, instalado ou executado.

---

## 0. Legenda de status

| Rótulo | Significado | Origem |
|---|---|---|
| **Validado** | Status da tabela do inventário | `docs/product/recursos-e-configuracoes.md` |
| **Aplicado (vX)** | Aplicado no mockup, sem validação formal de tabela | idem |
| **Em validação (mockup)** / **Pendente** | Em aberto na fonte | idem |
| **Aprovado** / **Decidido** | Decisão registrada na proposta de configurações | `docs/product/proposta-configuracoes-e-permissoes.md` (§5, C-xx) |
| **➕ / ✔** | Sugestão do autor da proposta / item pedido pela direção | proposta de configurações (legenda própria) |
| **Proposta técnica (este plano)** | Sugestão de arquitetura, não aprovada | este documento |

---

## 1. Premissas e fontes

- **Fontes lidas:** `AGENTS.md`, `PROJECT_STATE.md`, `TRACKING.md`, `README.md`, `docs/contracts/HANDOFF-EXTERNO.md`, `docs/product/recursos-e-configuracoes.md` (1712 linhas; seções 1, 2, 2A, 3, 7, 9, 10, 11 e tabelas de status), `docs/product/proposta-configuracoes-e-permissoes.md`, `docs/references/manifest.json` (lista de arquivos, não alterado), além de `PROJECT_DIRECTORY_STANDARD.md` e `OPERATING_SCOPE.md` do portfólio. O mockup `docs/references/DoctorSale_v2.6.1.html` foi inspecionado apenas por leitura (referências externas), sem edição.
- **Recorte do MVP = Saúde.** A organização de Saúde é a que tem o fluxo de clínica. Porém, a Saúde está **em ponto de retomada** (inventário §7.3): MK-21, Copilot Saúde, Agenda de Serviços Saúde (modelo Health "a definir"), tabelas TUSS/particulares e Dashboards Saúde estão **pendentes**. Por isso o MVP usa só itens Validados/Aplicados de Saúde que **não dependem** desses pontos. O que depende deles fica fora (seção 3).
- **Stack, arquitetura, APIs e modelo de dados não estão aprovados** (`PROJECT_STATE.md`). A seção 4 é proposta.
- **Não há escopo de MVP aprovado.** Este plano propõe um recorte; a direção precisa aprová-lo (gate M0, seção 12).

---

## 2. Jornada do MVP (fatia vertical)

**Atores:** Master (bootstrap, ORG-TIPO/PRM-R6) e Agente de atendimento (CONV-01).
**Caso de uso:** um agente de uma clínica de Saúde atende um contato que chega em uma fila de entrada, identifica ou cadastra o contato, registra uma requisição Saúde, consulta o histórico e encerra o atendimento com motivo.

| # | Passo da jornada | Requisitos (ID) | Status na fonte | Cobertura no MVP |
|---|---|---|---|---|
| 1 | Master cria a organização de tipo Saúde e o agente (dados sintéticos) | ORG-TIPO (conceito registrado); CONV-01 | Conceito registrado; **Validado** | Total (seed) |
| 2 | Agente loga e fica Disponível | CONV-01 | **Validado** | **Parcial**: sem ramal SIP e sem 2FA opcional (ver nota A) |
| 3 | Contato chega em fila de entrada não distribuída (simulado) | CONV-04 (fila não distribuída) | **Validado** | Parcial: entrada **simulada** por adaptador; sem distribuição automática (CONV-08 fora) |
| 4 | Agente aceita pelo botão ✓; conversa vai a Minhas Conversas | CONV-04 | **Validado** | Total |
| 5 | Um só protocolo aberto por contato | CONV-05 (regra) | **Validado** | Total (invariante de banco e teste) |
| 6 | Busca contato por nome, CPF, celular ou e-mail, ou cadastra | CTT-03, CTT-06 | **Validado** | Total; busca só retorna o que o usuário pode ver (PRM-R4) |
| 7 | Card do contato: informações gerais, qualificação e dados de saúde; editar e salvar | CTT-08, CTT-09, CTT-10, CTT-26 | **Validado** (CTT-10: ver nota C) | Parcial: campos mínimos (nota C) |
| 8 | Requisição Saúde: copiar dados do contato, paciente, convênio e procedimentos; Editar e Salvar | CONV-35, CONV-44 | CONV-35 **Validado**; CONV-44 **Aplicado (v2.1.0)** | Parcial (nota B) |
| 9 | Consulta a timeline e índice de histórico do contato | CONV-37 | **Validado** | Parcial: sem busca por palavra e sem filtros de atividades |
| 10 | Encerra com motivo obrigatório | CONV-38 | **Validado** | Parcial: motivo obrigatório sim; tag de conversão fora (CONV-36 fora) |

**Notas de cobertura**
- **A (CONV-01):** a fonte também exige ramal no login (registra SIP) e prompt de destino das conversas abertas no logout. Ambos ficam fora; registrar como lacuna até decisão.
- **B (CONV-35):** no MVP ficam **sem** preferências de agenda (item 6, dependem de Agenda Saúde pendente), **sem** documentos/OCR (CTT-22), **sem** validação TUSS ou de cobertura (tabelas pendentes) e **sem** card de Flow (CONV-33). **Os indicadores visuais obrigatórios da REQ-SAÚDE não serão atendidos.** O MVP deve exibir o rótulo "Não validado no MVP" em cada procedimento, para que o agente não tome o campo como validado. Isso é proposta técnica, a confirmar.
  - Divergência: §7.3 item 5 cita **CONV-43** (salvamento automático), que foi **substituído por CONV-44** em v2.1.0. O MVP segue CONV-44. A fonte deve ser corrigida na revisão (decisão do coordenador).
- **C (CTT-10):** a tabela marca CTT-10 como **Validado**, mas §7.3 item 7 lista "dados de saúde no contato (CTT-10)" como **variação Saúde pendente** para a retomada. As duas situações são preservadas. Incluo CTT-10 **com ressalva**: convênio, plano e sexo; **peso e altura ficam como candidatos a remoção** por minimização (decisão P-12).
- Em **CONV-37**, o MVP mostra timeline e índice sem busca nem filtros, porque a busca por palavra depende de índice não definido.

---

## 3. Exclusões explícitas (fora do MVP)

| Grupo | IDs / itens | Motivo |
|---|---|---|
| **Negócios inteiro** | CPB-01 a 33; DSB-01 a 09; ORC-01 a 09; LST-01 a 15; DSP-01 a 12; AGD-01 a 14 (Business); COB-01 | Negócios fora do recorte. Fontes: Business "Fechado" (§7.1); COB-01 "não é requisitada e não se integra" |
| **Produtos e Serviços** | PRD-01 a 12 | PRD vale para Negócios e, de forma complementar, para Saúde. Fora do MVP; a tabela de procedimentos de Saúde fica na Agenda (pendente) |
| **Agenda de Serviços Saúde** | AGD (modelo Health); CTT-30; FLW-20; CPB-31 | Modelo Health "a definir" (§7.3 item 3) |
| **Requisição Saúde avançada** | Triagem em 3 níveis e transbordo (REQ-SAÚDE); MK-21; indicadores visuais obrigatórios; preferências (item 6 de CONV-35); CTT-22 documentos e OCR | MK-21 pendente; tabelas TUSS/coberturas pendentes; OCR e triagem por IA dependem de Copilot Saúde (§7.3 item 2) |
| **Copilot e IA** | CONV-28 a 30, CONV-42; "Pergunte à IA" | Copilot Saúde em revisão (§7.3 item 2) |
| **Canais e voz** | CONV-03 (iniciar); CONV-16 a 19; CONV-45 e 46 (PABX, **Aplicado** só no mockup); CONV-20 a 27; CONV-41; EML-01 a 15 | Dependem de integração real (WhatsApp, PABX/SIP, Zernio). Cada um exige decisão de provedor |
| **Distribuição e filas** | CONV-06 a 10; CONV-11 a 15; CONV-39 e 40 | Regras de tempo e redistribuição exigem configuração de filas completa |
| **Flows** | CONV-31 a 34; FLW-01 a 27 (Saúde) | Depende de requisição, usuários, grupos e motivos completos |
| **Contatos** | CTT-01, 02, 04, 05, 07, 11 a 25, 27, 28 a 30 | Fora do fluxo mínimo; CTT-14 (LGPD, promocional) não se aplica sem envio de mensagens, mas é pré-requisito de produção |
| **Configurações** | Seções 0 a 16 do §9 (exceto usuário Master e perfis mínimos) | Módulo de configuração é grande; o MVP usa **seed sintético** |
| **Permissões avançadas** | PRM-R3 (e-mail), R7 (auditoria completa de mudança de GAP), R8, R9 | Módulos inexistentes no MVP ou dependentes de telas de Usuários e Acesso |
| **Outros** | Chat interno (CHT-01); Listas; Disparos; Dashboards Saúde; Integrações; relatório ORC-09 (sugestão) | Fora do recorte |

---

## 4. Stack recomendada (proposta técnica — não aprovada)

Escolhas pensadas para rodar localmente em Compose e migrar para produção sem reescrita. Alternativas são indicadas quando relevantes.

| Camada | Proposta | Motivo | Caminho para produção | Alternativa |
|---|---|---|---|---|
| Frontend | **React + TypeScript + Vite** (SPA) | Mesma linguagem do backend; Vite é leve para MVP local | Build estático em imagem nginx sem usuário root, com CSP restritiva e **fontes próprias** (o mockup carrega Google Fonts, ver seção 9) | Next.js se houver SSR ou SEO (não há necessidade no MVP) |
| Backend (API) | **Node.js LTS + TypeScript + Fastify**; contrato OpenAPI; validação de schema na borda | Um tipo compartilhado entre front e back; baixo custo de contêiner | Mesma imagem, executada como usuário sem root, com limites de recurso e logs JSON | Python com FastAPI, se o time preferir |
| Banco | **PostgreSQL 16** | Transações, índices, **Row-Level Security (RLS)** para isolamento por organização, JSONB para configuração | Serviço gerenciado com backup e restauração testada, criptografia em repouso e conexão TLS obrigatória | — |
| Migrações | **SQL versionado** com runner a escolher (ex.: node-pg-migrate) | RLS, constraints e grants de auditoria exigem SQL explícito, não só ORM | Mesmo runner, pipeline de migração separado da aplicação | ORM com migração gerada, se RLS e grants forem cobertos por SQL |
| Autenticação (MVP) | E-mail e senha com **argon2id**; sessão opaca no banco; cookie `HttpOnly`, `Secure` em produção e `SameSite` | Sem dependência externa; revogação simples (PRM-R8) | Provedor de identidade com 2FA e política de senha (decisão P-06) | Sessão em Redis, se a escala exigir |
| Testes | Unitário e integração do backend; E2E com navegador headless (ex.: Playwright) | Cobre a jornada e o isolamento entre organizações | Mesmo conjunto em CI | — |
| Contêineres | **Docker Compose v2** no local; imagens oficiais (postgres:16) e imagens próprias não root | Reprodutível e simples | Orquestrador a decidir (pendente P-04) | Podman compatível |
| Logs | JSON estruturado com **lista de campos permitidos** (sem corpo de requisição) | Protege dados de saúde (R-02) | Coletor centralizado com retenção definida (P-05) | — |

**Padrão interno:** monólito modular (`módulos: contatos, conversas, requisicao, auditoria, identidade`). O corte por `org_type` fica em **uma** camada (seção 6). Assim a migração para microsserviços só ocorre se houver motivo documentado.

**Decisão pendente:** aprovar esta stack (P-03). Sem aprovação, não há implementação.

---

## 5. Estrutura de diretórios proposta

Conforme `PROJECT_DIRECTORY_STANDARD.md` (§3, código em diretórios de componente e testes junto ao componente). Qualquer diretório novo precisa ser registrado no `PROJECT_STATE.md` se for adotado.

```
frontend/              # SPA; testes unitários em frontend/tests/
backend/               # API e migrações; testes em backend/test/
compose.yaml           # runtime local (raiz; registrar no PROJECT_STATE)
tests/e2e/             # só para o fluxo que atravessa frontend e backend
scripts/               # runners operacionais (ex.: seed sintético)
secrets/               # local, não versionado (ver seção 11)
artifacts/qa/<data>/   # evidências de execução (screenshots, logs, manifesto)
docs/architecture/     # este plano e ADRs futuros
```

Lacuna: `.gitignore` atual cobre `.env*` e `artifacts/qa/*`, mas **não cobre `secrets/`**. Adicionar na implementação (M1).

---

## 6. Fronteira de tenant e boundary Saúde/Negócios

- **Tenant = organização.** Cada organização tem **um** tipo (ORG-TIPO: Saúde ou Negócios), definido na ativação (conceito registrado). A proposta de configurações marca "não editável" como ➕ (sugestão, não aprovada) — **P-19**.
- **MVP:** uma instalação local com **uma** organização de tipo Saúde, com dados sintéticos. Não há escolha de tipo na interface de atendimento (fonte: "não existe seletor Saúde/Negócios nas telas de atendimento").
- **Isolamento (proposta técnica):**
  - toda tabela de negócio tem `organization_id NOT NULL`;
  - RLS no PostgreSQL filtra por `organization_id` da sessão; a aplicação também filtra (defesa em profundidade);
  - teste negativo obrigatório: usuário de organização A não lê nem busca dado de organização B, nem por ID direto (IDOR).
- **Boundary Saúde/Negócios:** o `org_type` é checado no backend e não há rotas, tabelas ou telas de Negócios no MVP. Não há "modo Negócios" nem seletor. O mockup abre em modo **Business** (§7): **não usar seu comportamento como referência de Saúde** sem revisão.
- **Unidades:** "Unidade de negócio fora da primeira versão"; só a unidade de atendimento aparece na Agenda (status do inventário). O MVP **não** modela unidades. Isolamento por unidade é **não presumido** (handoff: não presumir isolamento sem decisão documentada).

---

## 7. Autorização e auditoria (baseline)

**Modelo:** três camadas, **Aprovado (C-01)**: **GAP** (o que faz) · **escopo** em canal, fila e grupo (onde e de quem) · **visão** (quanto enxerga).

**Mínimo do MVP (proposta técnica):**

| Regra | Fonte e status | Como o MVP implementa |
|---|---|---|
| PRM-R1 sem acesso a canal = sem conversas do canal | ✔ pedido (§3.4) | Teste com canal de teste e segundo usuário |
| PRM-R2 sem acesso a fila = sem conversas da fila | ✔ pedido | Idem |
| PRM-R4 dado sem permissão não aparece (nem borrado) | ✔ pedido | Busca, contadores e histórico filtrados no backend, não na tela |
| PRM-R10 dados sensíveis (CPF, dados clínicos) com permissão própria | **Aprovado (conceito, C-15)**; regra na tabela ➕ | Permissão `sensitive.read` separada da leitura do contato |
| PRM-R6 só o Master altera Master e concede tudo | ➕ | Seed cria Master; sem tela de perfis no MVP |
| PRM-R11 transferência com "opção A" | **Decidido (C-12)**; regra ➕ | Fora do MVP (transferência fora) |
| PRM-R5 vale também para busca e respostas | ➕ | Exigido na busca (R-03) |

**Perfis do MVP:** Master (fixo) e Agente. Os demais perfis padrão da fonte (Administrador, Gerente, Supervisor e outros) ficam fora (P-07).

**Auditoria (baseline, proposta técnica; PRM-R7 é ➕):**
- Eventos mínimos: login e logout; falha de login; criação e alteração de contato e requisição; aceite e encerramento de conversa; **leitura de dado sensível** (CPF e dados clínicos); **busca por CPF ou telefone**; mudança de permissão (quando existir).
- Registro: quem, quando (UTC e fuso exibido), ação, objeto, antes e depois **sem valor sensível completo** (mascarar CPF e telefone; registrar hash quando preciso).
- Tabela de auditoria **somente anexar**: a role da aplicação não tem `UPDATE` nem `DELETE`. Teste verifica.
- Retenção e acesso à auditoria: **pendente (P-05)**.

---

## 8. Política de dados sintéticos

- **Apenas dados sintéticos** em seed, fixtures, testes, logs, capturas e prompts. Nomes, CPFs e telefones gerados e marcados como fictícios; nunca CPF, telefone, e-mail ou pedido médico real, nem cópia do mockup com dados reais.
- O seed recusa executar se `APP_ENV` for produção e exibe o banner "AMBIENTE LOCAL · DADOS FICTÍCIOS".
- **Minimização:** o MVP coleta somente os campos citados em CONV-35 (subset) e CTT-10 (subset). Campos fora do recorte não entram no modelo de dados.
- **Proibido:** importação de planilha ou base real no ambiente local; anexos reais; screenshots com dados de contato em `artifacts/qa/` sem redação (o manifesto deve registrar isso).
- Dados de saúde exibidos em tela têm a mesma proteção de permissão do CPF (PRM-R10).

---

## 9. Riscos de fluxo e segurança

| ID | Risco | Impacto | Mitigação no MVP | Status |
|---|---|---|---|---|
| R-01 | Vazamento entre organizações (sem `organization_id` ou RLS) | Alto | RLS + teste negativo cruzado + IDOR | Proposta |
| R-02 | Dado de saúde ou CPF em log, erro ou telemetria | Alto | Lista de campos permitidos no logger; teste que procura padrões no log | Proposta |
| R-03 | Enumeração de contatos por busca de CPF ou telefone (CTT-03) | Alto | Mínimo de caracteres, paginação, limite de taxa e auditoria da busca; sem detalhe sem permissão | Proposta |
| R-04 | IDOR em protocolo, requisição ou contato | Alto | Checagem de objeto e escopo em cada rota; teste negativo | Proposta |
| R-05 | **Recursos de terceiros e endpoints no mockup**: Google Fonts (envia IP a terceiro); referências a `api.doctorsale.app` (chat script e webhooks); link `wa.me` com número fixo | Médio–alto | Não carregar nada externo no MVP; não reutilizar código do mockup; confirmar se esses endpoints existem (P-17) | Aberto |
| R-06 | Segredos em `compose.yaml`, `.env` ou imagem | Alto | Segredos em arquivo local (seção 11); `secrets/` no `.gitignore`; verificação de segredos antes de commit | Proposta |
| R-07 | Sessão: fixação, cookie sem flags, sem expiração | Médio | Regenerar sessão no login; TTL; flags de cookie; logout derruba sessão | Proposta |
| R-08 | XSS em observações e texto livre da requisição | Médio | Escape por padrão; CSP; texto sem HTML | Proposta |
| R-09 | Dois agentes no mesmo protocolo ou contato (CONV-05) | Médio | Índice único parcial de protocolo aberto por contato; controle de versão no salvamento (conflito retorna erro) | Proposta |
| R-10 | Dado real inserido no ambiente local por engano | Alto | Seed só sintético; banner; sem importação no MVP | Proposta |
| R-11 | 2FA e política de senha ausentes (CONV-01 "2FA opcional"; §9 item 16) | Médio local; alto em produção | Documentar como lacuna; decisão P-06 | Pendente |
| R-12 | Retenção, eliminação e direitos do titular (LGPD) sem regra | Alto em produção | Nenhum dado real até decisão P-05 | Pendente |
| R-13 | Residência e localização de dados não decidida (handoff) | Alto em produção | Não presumir; decisão P-04 e P-05 | Pendente |
| R-14 | Requisição Saúde sem validação TUSS e cobertura: o agente pode tomar o procedimento como validado | Médio (funcional e clínico) | Rótulo "Não validado no MVP" em cada item (nota B) | Proposta; confirmar |
| R-15 | Mock de integração diverge da API real | Médio | Adaptador isolado e contrato interno documentado | Proposta |
| R-16 | Referências internas que não estão no repositório: §9 cita `claude/doctorsale-configuracoes-proposta.md`; "doc11" | Baixo | Corrigir ou registrar a referência (coordenador) | Aberto |
| R-17 | Divergências de fonte: §7.3 cita CONV-43 (substituído por CONV-44); CTT-10 Validado × pendente | Baixo | Preservar e levar à revisão da fonte | Aberto |

---

## 10. Integrações: mockadas × adiadas

| Integração | Situação no MVP | Como fica |
|---|---|---|
| Entrada de conversa (WhatsApp Meta Cloud, Gupshup ou Z-API) | **Mockada** | Adaptador de entrada com payloads sintéticos. Z-API tem selo "Não oficial" (C-16); não entra no MVP |
| PABX, SIP, URA, WhatsApp Call | **Adiada** | CONV-16 a 19 e CONV-45/46 fora. CONV-45/46 são só mockup |
| Zernio (e-mail, Telegram, Instagram, Facebook) | **Adiada** | Decidido na fonte (C-03, C-04); limites de envio pendentes de confirmação na documentação oficial |
| Agenda de Serviços Saúde e tabelas TUSS/particulares | **Adiada** | Pendente (§7.3 item 3) |
| Copilot e IA (texto, OCR, triagem) | **Adiada** | Pendente (§7.3 item 2) |
| ERP, financeiro, calendário (CPB-20 e pendência financeira) | **Adiada** | Futuro, não aprovado |
| E-mail transacional e SMS (senha e 2FA) | **Adiada** | Senha inicial por seed local |
| Provedor de identidade externo | **Adiada** | Decisão P-06 |

---

## 11. Compose local, saúde, persistência e segredos (proposta)

**Serviços**

| Serviço | Base | Exposição no host | Health check | Persistência | Segredos |
|---|---|---|---|---|---|
| `db` | `postgres:16` oficial | Nenhuma por padrão (opção: `127.0.0.1:5432`) | `pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"` | Volume nomeado `doctorsale_pgdata` | Arquivo `secrets/postgres_password.txt` |
| `migrate` | Mesma imagem de `api` | Nenhuma | Saída com código 0 (job de uma vez) | — | Mesmo arquivo; roda migração e seed sintético |
| `api` | Imagem própria, usuário não root | Nenhuma (só pela rede interna) | `GET /health/live` (processo) e `GET /health/ready` (banco e migração aplicada); verificado com `node`, pois a imagem não tem `curl` | — | Arquivo `secrets/session_key.txt` |
| `web` | nginx sem root | `127.0.0.1:8080` | `GET /healthz` | — | Nenhum |

**Redes:** `backend` (`internal: true`: `db`, `migrate`, `api`) e `edge` (`web`, `api`). O banco nunca fica na rede de borda.

**Regras:**
- Sem `privileged`, sem `network_mode: host`, sem socket do Docker montado.
- Sem montagem do código-fonte em modo de execução padrão (apenas em perfil de desenvolvimento, a definir).
- `depends_on` com `condition: service_healthy`.
- `restart: unless-stopped` em `db`, `api` e `web`.
- **Segredos:** nunca em variáveis de ambiente de texto no `compose.yaml`. Arquivos em `secrets/` gerados localmente, fora do Git (regra a adicionar ao `.gitignore`). `.env.example` com placeholders, commitado; `.env` real não commitado (já coberto pelo `.gitignore`).
- **Persistência:** o volume guarda apenas dados sintéticos. Backup local é `pg_dump`, guardado fora do repositório.

---

## 12. Marcos e critérios de aceite

Cada marco tem evidência em `artifacts/qa/<data>/` (screenshots, logs e manifesto com comando, commit e limites), conforme o padrão.

| Marco | Entrega | Critério de aceite (verificável) |
|---|---|---|
| **M0 · Gate de decisões** | Escopo do MVP aprovado; stack aprovada; owner técnico; decisões P-01 a P-03 registradas | Read-back de `PROJECT_STATE.md` e `TRACKING.md` com decisões e responsáveis. Sem M0, não há M1 |
| **M1 · Esqueleto local** | Compose com `db`, `api` e `web`; health checks; `.gitignore` com `secrets/` | `docker compose config --quiet` sem erro; `db` e `api` ficam `healthy`; `/health/ready` responde 503 com banco parado e 200 com banco ativo (teste automatizado) |
| **M2 · Identidade, tenant e auditoria** | Login, sessão, Master (seed), RBAC mínimo, tabela de auditoria somente anexar | Testes: senha errada, sessão expirada, logout derruba sessão, usuário A não lê B (negativo cruzado), role da aplicação sem `UPDATE`/`DELETE` na auditoria |
| **M3 · Contatos** | CTT-03, 06, 08, 09, 10 (subset), 26 com dados sintéticos | Busca por CPF sem permissão não retorna nada (R-03/PRM-R4); CPF e dados de saúde só com `sensitive.read`; busca registrada na auditoria |
| **M4 · Conversa, requisição, histórico e encerramento** | CONV-04, 05, 35 (subset), 37 (subset), 38 e 44 | Aceite só pelo botão ✓; segunda conversa aberta do mesmo contato é bloqueada; salvamento com conflito de versão retorna erro; encerramento sem motivo é recusado |
| **M5 · Endurecimento e evidência** | Modelo de ameaças atualizado; varredura de segredos e de dados reais; E2E da jornada completa | E2E da jornada 1 a 10 (seção 2) passa com dados sintéticos; varredura de logs sem CPF e sem telefone completo; relatório com resultados e limitações |

---

## 13. Primeira sequência de implementação (depois do M0)

1. **Registrar decisões do M0** em `PROJECT_STATE.md` e `TRACKING.md`. *Verificação:* read-back; `git status` limpo.
2. **Acrescentar `secrets/` ao `.gitignore`.** *Verificação:* `git check-ignore -v secrets/teste.txt` mostra a regra.
3. **Criar `compose.yaml` só com `db`**, com health check e volume. *Verificação:* `docker compose config --quiet`; `docker compose up -d db`; `docker compose ps` mostra `healthy`.
4. **Criar `backend/` com `/health/live` e `/health/ready`.** *Verificação:* teste de `ready` com banco parado (503) e ativo (200).
5. **Migração 0001:** `organizations` (com `org_type`), `users`, `sessions`, `audit_events` (grant somente anexar), RLS. *Verificação:* migração aplicada duas vezes sem efeito na segunda; `\dp` e `\z` no `psql` mostram grants e políticas.
6. **Seed sintético** com recusa em produção. *Verificação:* teste com `APP_ENV=production` falha; banner presente.
7. **Login, sessão e logout (CONV-01, subset).** *Verificação:* testes listados em M2.
8. **RBAC e escopo mínimo (PRM-R1, R2, R4, R10).** *Verificação:* testes negativos com dois usuários e duas organizações.
9. **Contatos (CTT-03, 06, 08, 09, 10, 26).** *Verificação:* testes de M3.
10. **Conversa simulada, aceite e invariante de protocolo (CONV-04, CONV-05).** *Verificação:* índice único de banco e teste de concorrência com duas requisições.
11. **Requisição Saúde (subset) e histórico (CONV-35, 37, 44).** *Verificação:* testes de conflito de versão e rótulo "Não validado no MVP".
12. **Encerramento (CONV-38).** *Verificação:* motivo obrigatório (teste negativo).
13. **E2E e evidência (M5).** *Verificação:* relatório em `artifacts/qa/<data>/` com manifesto.

---

## 14. Comandos de execução local (planejados — não executados)

Os comandos abaixo só são válidos **depois** de M1 implementado e aprovado. Nenhum foi executado neste plano.

```sh
cp .env.example .env                                   # valores não secretos, local
mkdir -p secrets && openssl rand -hex 32 > secrets/postgres_password.txt   # gerado localmente, fora do Git
openssl rand -hex 32 > secrets/session_key.txt

docker compose config --quiet                          # valida o compose.yaml
docker compose up -d --build                           # sobe db, migrate, api e web
docker compose ps                                      # db e api devem estar "healthy"
curl -fsS http://127.0.0.1:8080/healthz                # borda
curl -fsS http://127.0.0.1:8080/api/health/ready       # API com banco
docker compose logs --tail=50 api                      # conferir que não há dado pessoal no log
docker compose down                                    # para e mantém o volume
docker compose down -v                                 # APAGA o volume local (somente dados sintéticos)
```

---

## 15. Decisões pendentes (permanecem visíveis)

| ID | Decisão | Dono | Bloqueia | Situação |
|---|---|---|---|---|
| P-01 | Empresa/organização e owner técnico | Direção (Adriano Oliveira) | M0 | Pendente (`PROJECT_STATE.md`) |
| P-02 | Aprovação do recorte de MVP (Saúde, seção 2) | Direção | M0 | **Proposta deste plano** |
| P-03 | Aprovação da stack e arquitetura (seção 4) | Owner técnico | M1 | **Proposta deste plano** |
| P-04 | Alvo de hospedagem de produção e residência de dados | Direção / owner técnico | Produção | Não decidido (handoff) |
| P-05 | Retenção, eliminação, base legal e acesso à auditoria (LGPD) | Direção | Qualquer dado real | Pendente |
| P-06 | 2FA e política de senha (CONV-01; §9 item 16) | Direção | M2 (produção) | Pendente |
| P-07 | Perfis do MVP (só Master e Agente?) | Direção | M2 | Proposta |
| P-08 | Quais perfis veem CPF e dados de saúde (PRM-R10) | Direção | M3 | Pendente (conceito aprovado, C-15) |
| P-09 | MK-21: selo do nível de triagem e motivo do transbordo (Saúde) | Direção | Triagem Saúde | **Pendente** (§3 e §7.3) |
| P-10 | Indicadores de cobertura e validação TUSS; tabelas de particulares | Direção | Requisição Saúde completa | Pendente (§7.3 item 3) |
| P-11 | Campos obrigatórios para agendar (D-08) | Direção | Agenda | **Pendente** (proposta de configurações, D-08) |
| P-12 | Peso e altura no MVP (minimização) | Direção | M3 | Pendente |
| P-13 | Lacunas CONV-12 ("Lembrar em") e CONV-40 (confirmação) | Direção | Fora do MVP | Lacuna da fonte (§7.2) |
| P-14 | Provedor de WhatsApp (Meta Cloud, Gupshup ou Z-API; C-16) | Direção | Integração | Pendente |
| P-15 | Limites do Zernio para e-mail | Direção | Fase futura | **Pendente de confirmação** na documentação oficial (EML-11, C-03) |
| P-16 | Reconciliação do predecessor "Doctorbot Omnichannel" | Coordenador | Registros | Pendente (`PROJECT_STATE.md`) |
| P-17 | Origem e existência dos endpoints `api.doctorsale.app` vistos no mockup | Direção | R-05 | Pendente |
| P-18 | Revisão da referência a "doc11" e ao arquivo `claude/...` (R-16) | Coordenador | Documentação | Pendente |
| P-19 | Tipo de organização "não editável" após ativação | Direção | ORG-TIPO | Sugestão (➕), não aprovada |
| P-20 | Corrigir §7.3 (cita CONV-43 substituído) | Coordenador | Documentação | Pendente |

---

## 16. Próxima tarefa sugerida

Após aprovação de M0 (P-01 a P-03), a primeira ordem de trabalho é **M1 · esqueleto local**, nos termos da seção 13, itens 1 a 4. A ordem deve citar este arquivo, o escopo de arquivos autorizados, o critério de aceite e as proibições. Antes dela, o coordenador deve fechar P-17 (endpoints do mockup) e P-20 (correção de §7.3).
