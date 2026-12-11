# DoctorSale — Roteiro de aceite do MVP local (Saúde)

**Status deste documento:** **ROTEIRO PROPOSTO — não executado, não aprovado.** Nada aqui é prova. Um item só vira **PROVADO** depois de executado contra o alvo estável indicado pelo coordenador, com artefato gravado.
**Data:** 2026-12-04 · **Tarefa:** task_4d8a31ea2d16 (versão 1) e task_79bbb55fc79d (versão 2: alinhamento ao contrato e verificador) · **Escopo de escrita:** `docs/qa/MVP-LOCAL-ACCEPTANCE.md` e `tests/qa-independent/`, na worktree `doctorsale-mvp-qa`.
**Não executado nesta etapa:** nenhum código da worktree de implementação, nenhum contêiner, nenhum dado real, nenhum acesso externo, nenhuma chamada à aplicação.

**Fontes lidas (somente leitura):** `AGENTS.md`, `PROJECT_STATE.md`, `TRACKING.md`, `docs/product/recursos-e-configuracoes.md` (linhas 48–128, 401–427, 655–706, 1307–1334, 1660–1670), `docs/product/proposta-configuracoes-e-permissoes.md` (§5, C-01 a C-16), `docs/contracts/HANDOFF-EXTERNO.md`, `docs/architecture/MVP-LOCAL-PLAN.md` e `docs/contracts/MVP-LOCAL-HTTP.md` (contrato em elaboração, não versionado) da worktree `doctorsale-mvp-plan`.

**Verificador automatizado:** `tests/qa-independent/verify_mvp_local.py`, com guia em `tests/qa-independent/README.md`. Ele cobre a parte HTTP desta matriz. O que falta cobrir por HTTP está marcado como **navegador** ou **banco** na matriz.

---

## 1. Regras deste roteiro

1. **Dois tipos de afirmação, sempre rotulados.** Status de produto vem da fonte (ID e rótulo copiados). Endpoint, código de erro e limite vêm do contrato HTTP em elaboração, que também é proposta. Critério de infraestrutura vem do plano `MVP-LOCAL-PLAN.md`. Nada disso vira requisito aprovado aqui.
2. **Alvo estável.** O coordenador entrega, no follow-up: commit SHA, comando de subida, variáveis de ambiente de teste (`SIMULATED_CHANNEL=1`, seed com ORG-A, ORG-B só no seed de teste) e o canal para as credenciais sintéticas. A base e as rotas já estão fixadas pelo contrato: `http://127.0.0.1:18080`.
3. **Dados sintéticos apenas.** Domínios `.invalid`, CPF `11111111111` com dígitos verificadores inválidos por desenho, DDD `00`, nomes com "Sintético". Credenciais ficam em variáveis de ambiente fora do repositório e fora dos artefatos.
4. **Sem alteração.** O roteiro não altera configuração, permissão, container ou o código do alvo. Os passos que pedem reinício ou parada de containers (QA-17, QA-18) exigem autorização explícita do coordenador.
5. **Mockup não é referência de comportamento.** O mockup abre em modo Business e carrega recursos de terceiros (R-05). Não serve de oráculo para Saúde.

---

## 2. Alvo HTTP (contrato `MVP-LOCAL-HTTP.md`)

| Função | Rota | Permissão | Resposta de referência |
|---|---|---|---|
| Liveness | `GET /api/health/live` | — | 200 `{"status":"ok"}` |
| Readiness | `GET /api/health/ready` | — | 200 `{"status":"ready","schema":…}` ou 503 `unavailable` |
| Login | `POST /api/auth/login` `{orgSlug,email,password}` | — | 200 + cookie `ds_session`; 401 `invalid_credentials`; 429 `too_many_attempts` |
| Logout | `POST /api/auth/logout` | sessão | 204 |
| Sessão | `GET /api/me` | sessão | perfil, permissões, `features.simulatedChannel`, escopo de canais e filas |
| Entrada simulada | `POST /api/channels/simulated/inbound` | `conv.simulate` | 201 `{conversationId, reused}`; só com `SIMULATED_CHANNEL=1` |
| Lista | `GET /api/conversations?view=entrada\|minhas\|encerrados` | `conv.view` | 200 `{items}` |
| Detalhe / timeline | `GET /api/conversations/:id` · `…/timeline` | `conv.view` | 200; fora do escopo: 404 |
| Aceite | `POST /api/conversations/:id/accept` | `conv.accept` | 200; 409 `conversation_not_available` |
| Mensagem | `POST /api/conversations/:id/messages` `{body}` | `conv.message` | 201 |
| Encerramento | `POST /api/conversations/:id/close` `{reasonId}` | `conv.close` | 200; 400 `reason_required` |
| Motivos | `GET /api/close-reasons` | sessão | 200 `{items}` |
| Histórico | `GET /api/contacts/:id/history` | `contact.read` | conversas visíveis ao usuário |
| Busca | `POST /api/contacts/search` com body JSON (termos nunca na URL) | `contact.read` | até 20 itens; `by` obrigatório; CPF exige `contact.sensitive.read`; GET antigo é retirado. QA-15: buscar termos fora da URL/logs/erros; corpo de requisição e respostas autorizadas podem conter conteúdo funcional. |
| Contato | `POST /api/contacts` · `GET/PATCH /api/contacts/:id` | `contact.write` / `contact.read` | 201 · 200 · 409 `duplicate_contact` |
| Requisição | `GET/PUT /api/conversations/:id/requisition` | `requisition.read` / `requisition.write` | `expectedVersion`; 409 `version_conflict`; `validationStatus` fixo em `nao_validado` |

Erros seguem `{"error":{"code","message"}}`. Mutações exigem `Origin` da mesma origem e `Content-Type: application/json` (403 `origin_denied`, 415).

---

## 3. Dados sintéticos

| Chave | Valor sintético | Uso |
|---|---|---|
| ORG-A | "Clínica Sintética QA-A" (tipo Saúde, seed) | Ambiente principal |
| ORG-B | "Clínica Sintética QA-B" (tipo Saúde) | Só no seed de teste, para isolamento (QA-13). **Decisão pendente:** o plano §6 prevê uma organização só |
| AGENTE | `agente.qa@example.invalid` (variável `QA_AGENT_EMAIL`) | Agente com fila e canal do cenário |
| SEM-ACESSO | `semacesso.qa@example.invalid` (`QA_NOACCESS_EMAIL`) | Agente sem a fila do cenário (QA-14) |
| CONSULTA | `consulta.qa@example.invalid` (`QA_CONSULTA_EMAIL`) | Perfil sem `contact.sensitive.read` (QA-09) |
| AGENTE-B | `b.qa@example.invalid` (`QA_ORGB_EMAIL`) | Usuário de ORG-B (QA-13) |
| CONTATO sensível | "Contato Sintético Sensível <execução>", CPF `11111111111`, convênio e plano sintéticos | Casos de QA-09 e QA-13 |
| CANÁRIO | `QA-CANARY-<hex aleatório>` no texto de uma mensagem | Varredura de logs (QA-15) |

Senhas: variáveis `QA_*_PASSWORD`. Nunca no roteiro, nem em artefato, nem em saída.

---

## 4. Matriz de aceite

Colunas: **Fonte** = ID e status copiados de `recursos-e-configuracoes.md`. **MVP** = cobertura declarada no plano (Total, Parcial, Proposta técnica ou Fora). **Prova** = o que tem de acontecer para o item passar. **Lacuna** = o que a implementação pode legitimamente não ter, desde que esteja rotulado. **Verificação** = `API` (verificador HTTP), `NAV` (navegador, a fazer), `BANCO` (consulta ao banco, a fazer) ou `MANUAL`.

Lacuna documentada não é falha, mas também não é aprovação.

| QA | Item | Fonte (ID · status) | MVP (plano) | Caso sintético | Prova esperada | Lacuna aceitável (rótulo) | Verificação |
|---|---|---|---|---|---|---|---|
| QA-01 | Login, logout e sessão | CONV-01 · Validado | Parcial | Senha errada; login de AGENTE; logout; reuso do cookie; trava após 5 falhas | Login inválido: 401 `invalid_credentials` com mensagem única. Login válido: cookie `HttpOnly`, `SameSite=Strict`, `Max-Age=28800`, sem `Secure` local. Logout: 204 e cookie antigo retorna 401. Sexta falha: 429 | Ramal SIP no login e 2FA opcional fora do MVP (nota A, plano §2); prompt de conversas abertas no logout fora | API |
| QA-02 | Fila simulada de entrada | CONV-04 · Validado (fila não distribuída); CONV-08 fora | Parcial | Inbound simulado com contato novo | 201; conversa na aba **Entrada** com status `fila`, sem responsável | Distribuição automática (CONV-08) fora; canal real (CONV-03, CONV-16 a 19) fora. Exige `SIMULATED_CHANNEL=1` | API |
| QA-03 | Aceite explícito | CONV-04 · Validado | Total | Responder antes do aceite; aceitar; aceitar de novo | Responder antes: 409 `conversation_not_available`. Aceite: 200, `em_atendimento`, conversa em **Minhas**. Segundo aceite: 409. Botão ✓ visível no navegador | — | API + NAV |
| QA-04 | Um protocolo aberto por contato | CONV-05 · Validado | Total (invariante de banco) | Segunda entrada para contato com conversa aberta | Reutiliza a conversa (`reused: true`); nenhuma segunda conversa aberta | — | API + BANCO |
| QA-05 | Concorrência do aceite e de conversas | CONV-05 · Validado; R-09 (proposta) | Proposta técnica | Dois aceites simultâneos; dois inbounds simultâneos do mesmo contato | Aceites: exatamente `[200, 409]`. Inbounds: dois 201 com uma só conversa | — | API |
| QA-06 | Busca de contato | CTT-03 · Validado | Total; busca no backend (PRM-R4, R-03) | Busca por nome (≥3 letras), por telefone de 11 dígitos e por CPF, como AGENTE; nome com 2 letras | Acha o contato. Busca por CPF sem permissão: lista vazia. Nome com 2 letras: 400 `validation_error` | **E-mail não está no contrato** (`by` aceita só phone, cpf e name), mas CTT-03 da fonte inclui e-mail: divergência a levar ao coordenador. Busca por CNPJ fora | API |
| QA-07 | Cadastro com checagem de duplicidade | CTT-06 · Validado | Total | Cadastrar; cadastrar de novo com o mesmo celular | 201; segundo: 409 `duplicate_contact` | — | API |
| QA-08 | Card, edição e salvamento | CTT-08, CTT-09, CTT-26 · Validado | Parcial (campos mínimos) | Editar o contato com `PATCH`; gravar em duas abas | `PATCH` parcial persiste. Modo visualização × edição no navegador | Campos fora do subset mínimo (plano §2, item 7) ficam fora. Conflito de versão no contato não está no contrato | API + NAV |
| QA-09 | Dados de saúde restritos | CTT-10 · Validado, com ressalva (§7.3 pendente); PRM-R10 · conceito aprovado (C-15) | Parcial | Contato sensível lido por AGENTE e por CONSULTA; busca por CPF por CONSULTA; `PATCH` por CONSULTA | AGENTE vê CPF. CONSULTA: CPF, convênio e plano **ausentes** da resposta; busca por CPF vazia; escrita negada (403). Requisição sem permissão: `sensitiveHidden: true`, sem itens | O contrato não tem peso nem altura (P-12 aparece como removido no contrato, a confirmar). Teste de requisição por CONSULTA depende de escopo do perfil | API |
| QA-10 | Requisição Saúde **sem validação de cobertura** | CONV-35 · Validado; CONV-44 · Aplicado (v2.1.0); CONV-43 · Substituído | Parcial (nota B) | Primeira gravação; gravação com versão obsoleta; tentativa de enviar `validationStatus: "validado"` | Primeira: 200 com versão. Obsoleta: 409 `version_conflict`. Itens lidos sempre `nao_validado` (o cliente não altera). Na tela: rótulo **"Não validado no MVP"**, sem ✓ ou ✗ de cobertura | Validação TUSS, cobertura, OCR e indicadores visuais (REQ-SAÚDE) **fora do MVP**. Se a tela mostrar ✓ ou ✗ sem validação real, é **falha**. O rótulo é só de tela | API + NAV |
| QA-11 | Histórico do contato | CONV-37 · Validado | Parcial; busca/índice e navegação a hit implementados localmente | Após aceite e requisição, histórico do contato; busca por palavra; abrir protocolo e mensagem correspondente | Timeline/eventos e histórico; busca mostra hits; abrir índice seleciona Histórico; hit além de 200 carrega janela contextual | Filtros, timeline unificada de fontes futuras e quebra visual com motivo/tag seguem incompletos; limite local de busca: 50 protocolos | API + NAV; `artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/` |
| QA-12 | Encerramento com motivo | CONV-38 · Validado | Parcial (motivo obrigatório; tag fora) | Encerrar sem motivo; encerrar com motivo; mensagem depois | Sem motivo: 400 `reason_required`. Com motivo: 200, `encerrada`, `closedAt`, conversa em **Encerrados**; mensagem depois: 409 | Tag de conversão e pesquisa de satisfação fora (CONV-36 e CONV-38 fora); resposta rápida pós-encerramento fora | API |
| QA-13 | Isolamento entre organizações | R-01 e R-04 (proposta); PRM-R4 (regra) | Proposta técnica (M2, M3) | AGENTE-B (ORG-B) pede conversa e contato da ORG-A por ID, por busca e por escrita | 404 `not_found`, e resposta idêntica à de ID inexistente. Busca não traz contato da A. Escrita: 404 | Só testável com ORG-B no seed de teste. Sem ORG-B: **NÃO EXECUTADO**, não aprovado | API |
| QA-14 | Canal e fila sem acesso | PRM-R1 e PRM-R2 · regras pedidas pela direção (proposta de configurações, §3.4) | Proposta técnica | SEM-ACESSO com conversa de fila que não tem | Detalhe e timeline: 404. Aceite: 404 (ou 403 sem `conv.accept`). Fora da Entrada e do histórico | **Canal sem acesso (PRM-R1) não tem fixture no verificador**: falta fixture de canal. Contadores e busca no navegador: NAV | API + NAV |
| QA-15 | Dados sensíveis em logs, erros e tela | R-02 e R-08 (proposta); PRM-R10 | Proposta técnica | Gravar mensagem com CANÁRIO; provocar erro 400 e 404; abrir o console e a rede do navegador | Canário e CPF sintéticos **não aparecem** em logs da API, em respostas de erro, no console nem na rede. Logs JSON com lista de campos permitidos | Telemetria e coletor centralizado (P-05) fora | NAV + BANCO (logs) |
| QA-16 | Auditoria mínima e append-only | Plano §7 (proposta); PRM-R7 (➕) | Proposta técnica (M2) | Login, falha de login, logout, busca por CPF, leitura sensível, aceite, encerramento | Cada evento gravado com quem, quando (UTC), ação, objeto; CPF e telefone **mascarados**; role da aplicação sem `UPDATE` nem `DELETE` em `audit_events` | **O contrato não expõe a auditoria por HTTP**: verificação só por banco, com papel de leitura. Retenção e acesso (P-05) fora | BANCO |
| QA-17 | Persistência | Plano §11 e §12, M1/M2 (proposta) | Proposta técnica | `persistence-write`; reiniciar `api` e `db` (**com autorização**); `persistence-check` | Contato, conversa encerrada e versão da requisição continuam iguais após o reinício | — | API (procedimento em duas fases) |
| QA-18 | Prontidão | Plano §11 e §12, M1 (proposta); contrato §4 | Proposta técnica | `readiness` com o banco ativo; com o banco parado (**com autorização**) e `--expect-ready 503` | Live 200. Ready: 200 `ready` com `schema`; com banco parado: 503 `unavailable`. `docker compose ps` mostra `healthy` em `db` e `api` | O contrato não define `/healthz` na borda: a verificação usa só as rotas `/api/health/*` | API + MANUAL |
| QA-19 | Acesso só por loopback | Plano §11 (proposta); R-05 e R-06 | Proposta técnica | Passos L1 a L3 (seção 5) | Portas publicadas só em `127.0.0.1:18080`. Banco sem porta no host. IP não loopback sem resposta. Rede `backend` interna | Portas de desenvolvimento e perfil de dev a definir (plano §11) | MANUAL |
| QA-20 | Fronteira Saúde/Negócios e ambiente | ORG-TIPO (conceito registrado); plano §6 e §8 (proposta) | Proposta técnica | `orgType` do login; rotas de Negócios; banner de ambiente | `orgType: saude`. Negócios sem rota de atendimento (contrato §6). Banner "AMBIENTE LOCAL · DADOS FICTÍCIOS" visível. Seed recusa `NODE_ENV=production` (teste em ambiente isolado) | Lista de rotas de Negócios a confirmar pelo coordenador. O banner é só de tela | API (parcial) + NAV |
| QA-21 | Recursos externos no navegador | R-05 (proposta) | Proposta técnica | Percorrer QA-01 a QA-12 com o log de rede do navegador ativo | **Nenhuma requisição** para host fora de `127.0.0.1:18080` (sem Google Fonts, sem `api.doctorsale.app`, sem `wa.me`) | — | NAV |

---

## 5. Roteiro de rede e prontidão (somente leitura)

Os passos de rede não dependem do verificador e usam comandos de leitura.

**L1. Vinculação e portas.**
```sh
ss -ltn | grep -E ':(18080|5432)\b'
# Esperado: somente 127.0.0.1:18080. Nenhuma linha com 0.0.0.0: ou [::]: para essas portas.
# A porta 5432 não aparece: o banco não tem porta no host (plano §11).
docker compose config --quiet && docker compose config | grep -n -A3 'ports:'
# Esperado: somente 127.0.0.1:18080:... Nada de 0.0.0.0.
```

**L2. Acesso pelo IP não loopback.** Não altera nada.
```sh
IP=$(ip -4 -o addr show scope global | awk '{print $4}' | cut -d/ -f1 | head -n1)
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 5 "http://$IP:18080/api/health/live" \
  || echo "sem resposta (esperado)"
# Esperado: sem resposta ou recusado. Qualquer 200 é FALHA de QA-19.
```

**L3. Prontidão pela borda** (mesma rota que o verificador usa).
```sh
curl -sS -o /dev/null -w 'live %{http_code}\n'  --max-time 5 http://127.0.0.1:18080/api/health/live
curl -sS -o /dev/null -w 'ready %{http_code}\n' --max-time 5 http://127.0.0.1:18080/api/health/ready
# Esperado: 200 e 200. Com banco parado (autorizado): ready 503.
```

**L4. Login, sessão, escopo, dados sensíveis, concorrência e isolamento** são feitos pelo verificador, não por `curl` manual:
```sh
python3 -I tests/qa-independent/verify_mvp_local.py --phases readiness,journey,defensive,concurrency \
  --report "$SCRATCH/relatorio.json"
```
Cookies e senhas ficam só em memória do processo. `$SCRATCH` é pasta de rascunho fora do repositório.

---

## 6. Roteiro de navegador (a fazer, não coberto pelo verificador)

Ferramenta sugerida pelo plano: Playwright headless. Cada captura é redigida (CPF e telefone cobertos) antes de ir para `artifacts/qa/<data>/`.

1. **Preparação.** Confirmar o alvo: commit SHA, `http://127.0.0.1:18080`, seed sintético carregado. Registrar o banner "AMBIENTE LOCAL · DADOS FICTÍCIOS" (QA-20).
2. **QA-03.** Na aba Entrada, tentar responder: campo bloqueado. Clicar ✓. Ver a conversa em Minhas.
3. **QA-08.** Editar o card em modo edição e voltar ao modo visualização.
4. **QA-09.** Abrir a seção de saúde do contato como AGENTE e como CONSULTA: campos ausentes para CONSULTA.
5. **QA-10.** Criar requisição com "Copiar dados do contato: Sim" e um procedimento sintético. Verificar o rótulo "Não validado no MVP" e a ausência de ✓ ou ✗ de cobertura. Salvar. Editar.
6. **QA-11.** Abrir timeline e histórico. Conferir a quebra por protocolo; buscar uma palavra, abrir um resultado e verificar a mensagem alvo, inclusive fora das 200 iniciais.
7. **QA-14.** Com SEM-ACESSO, conferir lista, contadores e busca.
8. **QA-15 e QA-21.** Com o console e a rede do navegador ativos, percorrer QA-01 a QA-12. Confirmar que termos/CPF não aparecem em URLs, logs, console de aplicação ou respostas de erro. O corpo da requisição de busca e respostas autorizadas podem conter os dados funcionais; não classificar isso como vazamento por si só. Listar hosts das requisições: só `127.0.0.1:18080`.
9. **QA-20.** Confirmar que não há tela de Negócios e que o banner aparece.

Cada passo grava: hora UTC, passo, resultado observado, captura redigida e o SHA do alvo.

---

## 7. Critérios: prova observada, falha e lacuna

| Situação | Rótulo no relatório | Exige |
|---|---|---|
| Passo executado no alvo estável, resultado igual ao esperado, artefato gravado | **PROVADO** | SHA, comando, horário UTC, saída do verificador ou captura redigida |
| Passo executado, resultado diferente, item de cobertura Total ou Parcial | **FALHA** | Saída, captura e a linha da matriz |
| Item marcado como lacuna no plano, no contrato ou na fonte, e o sistema a declara | **LACUNA DOCUMENTADA** | Captura do rótulo ou da mensagem. **Não conta como aprovado** |
| Item de lacuna em que o sistema **finge** cobertura (ex.: ✓ sem validação) | **FALHA** | Captura. Viola a regra de QA-10 |
| Passo não executado (sem alvo, sem ORG-B, sem autorização, decisão pendente, verificação por banco ou navegador ainda não feita) | **NÃO EXECUTADO** | Motivo e bloqueio. Nunca reportar como aprovado |
| Verificador com SKIP (conta ou fixture ausente) | **NÃO EXECUTADO** | Motivo registrado no relatório |

**Regra de fechamento.** O aceite do MVP local só pode ser declarado quando todos os itens cobertos (Total ou Parcial) estiverem PROVADOS ou com FALHA corrigida e reexecutada, e todas as lacunas estiverem listadas como LACUNA DOCUMENTADA. Um item NÃO EXECUTADO impede o fechamento.

---

## 8. Procedimento reversível

1. **Antes.** Registrar SHA e `git status --short` do alvo (somente leitura). Registrar a lista de containers e volumes do projeto QA (somente leitura).
2. **Durante.** Testes apenas em `127.0.0.1:18080`, com dados sintéticos. Registros de teste levam marcador `Sintético` ou `QA`. Nenhuma importação.
3. **Desfazer dados.** Os registros são append-only (auditoria) e não se apagam pela interface. A forma reversível é recriar o ambiente QA: `docker compose -p <PROJETO_QA> down -v` remove só o volume desse projeto, que tem dados sintéticos. **Exige autorização do coordenador**, e o nome do projeto QA precisa ser exclusivo.
4. **Parar sem apagar.** `docker compose -p <PROJETO_QA> down` mantém o volume.
5. **Persistência.** `persistence-write` grava IDs em `--state-file`, fora do repositório, com modo `0600`. O arquivo é apagado ao final.
6. **Evidência.** `artifacts/qa/<data>/` com `manifest.json` (SHA, comandos, horários em UTC, limites, redações). A pasta não vai ao Git (`artifacts/qa/*` já está no `.gitignore`). Antes de gravar, conferir que nenhum CPF ou telefone completo aparece nas capturas.
7. **Não fazer.** Nenhum comando de escrita na worktree de implementação; nenhum `docker compose up` sem o alvo estável definido; nenhum envio de mensagem a canal real; nenhum deploy.

---

## 9. Pré-condições para a execução (follow-up do coordenador)

| Pré-condição | Situação hoje | Bloqueia |
|---|---|---|
| M0: escopo do MVP, stack e owner técnico aprovados (P-01 a P-03) | **Pendente** (`PROJECT_STATE.md`; plano §12) | Qualquer execução de QA |
| Alvo estável: commit SHA e comando de subida | Não existe ainda | Tudo |
| Contrato HTTP versionado e aprovado (hoje só na worktree de plano, não versionado) | Em elaboração | QA-01 a QA-21 (API) |
| Variáveis de ambiente de teste (contas, `SIMULATED_CHANNEL=1`, ORG-B no seed de teste) | Não existem ainda | QA-01 a QA-14 |
| Conta CONSULTA sem `contact.sensitive.read` | Não existe ainda | QA-09 |
| Autorização para reiniciar ou parar containers | Não concedida | QA-17, QA-18 |
| Decisão sobre fixture de canal sem acesso (PRM-R1) | Não existe ainda | QA-14 |
| Decisão sobre peso e altura (P-12) | Pendente; o contrato já não os tem | QA-09 |
| Decisão sobre busca por e-mail (CTT-03 × contrato) | Pendente | QA-06 |

---

## 10. Divergências de fonte preservadas

- **CONV-43 × CONV-44:** CONV-43 (salvamento automático) está marcado **Substituído** na fonte. QA-10 segue CONV-44 (Editar e Salvar). O plano §7.3 ainda cita CONV-43 (P-20).
- **CTT-10:** **Validado** na tabela, mas a variação de saúde no contato aparece como **pendente** no §7.3 do plano. QA-09 testa com ressalva.
- **CONV-35:** **Validado** na tabela. Os indicadores visuais da REQ-SAÚDE estão **pendentes** (P-10). QA-10 exige o rótulo "Não validado no MVP" e não exige os indicadores.
- **CTT-03:** a fonte inclui busca por e-mail. O contrato HTTP não (`by`: phone, cpf, name). QA-06 registra a diferença.
- **CTT-10 × contrato:** a fonte cita peso e altura; o contrato não os tem. QA-09 registra a diferença.
- **CONV-01:** a fonte exige ramal no login e 2FA opcional. Ambos ficam como lacuna (QA-01).
- **Recursos do mockup:** Google Fonts, `api.doctorsale.app` e `wa.me` (R-05). QA-21 verifica que nada disso é chamado.

---

## 11. Próximo passo

O coordenador fecha as pré-condições da seção 9, entrega o alvo estável e autoriza, item a item, as operações de container. Só então o roteiro vira execução: primeiro o verificador (seção 5, L4), depois navegador e banco. Os resultados vão para `artifacts/qa/<data>/` com os rótulos da seção 7. Este arquivo não é alterado pela execução; desvios viram nota no relatório.

---

## 12. Execução de QA independente · alvo schema 0003 (2026-12-04)

**Alvo:** commit `df75e95` na worktree de implementação (ainda sem versão; identidade em `artifacts/qa/2026-12-04/alvo-identidade-0003.txt`: 50 hashes de arquivos modificados ou não versionados e IDs de imagem da API, do banco e da borda). Prontidão: `0003_supervisao_role`. A identidade anterior (`0002`) fica marcada como superseded.
**Como foi feito:** verificador `tests/qa-independent/verify_mvp_local.py` (fases readiness, journey, defensive, concurrency) e Orca navegador. Sem trava de login, sem reinício de containers, sem persistência nesta rodada.

### 12.1 Resultados observados

| QA | Resultado | Evidência |
|---|---|---|
| QA-01 | **PROVADO** para login inválido (401 genérico), cookie (HttpOnly, SameSite=Strict, Max-Age 28800, sem Secure), logout (204) e reuso do cookie (401). **NÃO EXECUTADO**: trava de 5 falhas (lockout, não rodado por instrução). Ramal e 2FA: lacuna documentada | `relatorio-0003.json`: journey.* e defensive.login_mensagem_generica |
| QA-02 | **PROVADO** (API e navegador): inbound → aba Entrada, status `fila`, sem responsável | `browser-0003-log.txt` passo 2 |
| QA-03 | **PROVADO** (API e navegador): resposta antes do aceite 409; aceite 200 em `em_atendimento`; segundo aceite 409; aparece em Minhas | journey.* |
| QA-04 | **PARCIAL**: o verificador testa reuso sob concorrência (QA-05), não a segunda abertura sequencial | concurrency.inbound_mesmo_contato_uma_conversa |
| QA-05 | **PROVADO**: `[200, 409]` no aceite; dois inbounds simultâneos → uma só conversa; `[200, 409]` na primeira gravação (`version_conflict`); `[200, 409]` na mesma versão | concurrency.* |
| QA-06 | **PARCIAL**: busca por telefone de 11 dígitos, CPF com permissão, CPF sem permissão (lista vazia) e nome de 2 letras (400) provados. **Busca por e-mail não coberta**: o contrato não tem essa opção (divergência) | defensive.busca_* |
| QA-07 | **PROVADO** para telefone repetido (409 `duplicate_contact`). CPF repetido também gera 409 (ver 12.3) | defensive.duplicidade_telefone_409; `sonda-duplicidade-0003.txt` |
| QA-08 | **NÃO COBERTO**: PATCH do agente não foi verificado; só a negação (403) para consulta e supervisão | — |
| QA-09 | **PROVADO**: agente com permissão vê CPF; consulta e supervisão não veem CPF, convênio nem plano; busca por CPF vazia para ambas; escrita negada (403); CPF inalterado; supervisão vê requisição com `sensitiveHidden` e sem itens | defensive.consulta_*, defensive.supervisao_* |
| QA-10 | **PROVADO** (API e navegador): primeira gravação 200 (versão 1); versão obsoleta 409; item sem validação forjada, sempre `nao_validado`; rótulo "Não validado no MVP" na tela. Sem ✓ ou ✗ de cobertura | journey.requisicao_*, journey.validacao_nao_validado; passo 4 do navegador |
| QA-11 | **PROVADO** (navegador): "Conversa aceita" e "Requisição salva (versão 1)" na timeline; texto do procedimento ausente da timeline | passo 5 |
| QA-12 | **PROVADO** (API e navegador): sem motivo, 400 `reason_required` (API) e "Selecione um item da lista." (interface); com motivo, 200, `encerrada`, `closedAt` e motivo no detalhe; mensagem depois, 409; aparece em Encerrados | journey.encerr*, passo 6 |
| QA-13 | **PROVADO** (verificador): conversa e contato da ORG-B inexistentes para a ORG-A: 404 `not_found`; resposta idêntica à de ID inexistente; busca não traz o contato da A; escrita 404 | defensive.isolamento_* |
| QA-14 | **PARCIAL**: escopo por fila provado (detalhe 404, aceite 404, fora da Entrada e do histórico). **Canal sem acesso não coberto** (falta fixture de canal) | defensive.sem_escopo_* |
| QA-15 | **NÃO EXECUTADO**: varredura de logs e de console com o CANÁRIO não foi feita | — |
| QA-16 | **NÃO EXECUTADO**: auditoria só por banco (papel de leitura) | — |
| QA-17 | **NÃO EXECUTADO**: persistência fica para depois do handoff, por instrução | — |
| QA-18 | **PARCIAL**: liveness 200 e readiness 200 com `0003_supervisao_role`. **503 com banco parado não executado** (depois do handoff) | readiness.* |
| QA-19 | **NÃO EXECUTADO**: os passos L1 e L2 (portas e IP não loopback) não foram rodados | — |
| QA-20 | **PARCIAL**: `orgType` saude; banner "AMBIENTE LOCAL · DADOS FICTÍCIOS" visível; rotas de Negócios não verificadas | journey.org_saude; passo 1 |
| QA-21 | **PARCIAL**: na página de login, somente `127.0.0.1:18080` pela entrada de recursos. Não é captura completa de rede | 12.2, item 10 |

**Verificador 0003 (rodada final):** PASS=78, FAIL=0, SKIP=0. Arquivos: `verificador-0003.txt` e `relatorio-0003.json`. A primeira rodada 0003 deu PASS=63, FAIL=1 e SKIP=1 (cadastro sensível com 409); esse arquivo foi sobrescrito pela rodada seguinte. A colisão está descrita em 12.3.

**Navegador 0003:** 1 a 9 do roteiro executados e aprovados (organização, login, entrada simulada, aceite, requisição, histórico, encerramento, logout, supervisão). Detalhes em `browser-0003-log.txt`, com captura `browser-0003/`.

### 12.2 Itens não executados ou não cobertos
- Criação de contato pelo módulo Contatos na interface; busca por CPF na interface; captura de console; conta de consulta na interface.
- Trava de login, persistência e 503 de readiness (depois do handoff, por instrução).
- Varredura de logs com CANÁRIO (QA-15), auditoria por banco (QA-16), portas e loopback (QA-19), rotas de Negócios (QA-20), rede completa (QA-21).

### 12.3 Divergências e falhas (registro, sem alterar o alvo)
- **Colisão de dado sintético (corrigida no verificador, não é defeito do produto):** o CPF fixo do verificador repetiu o de execução anterior. A checagem de duplicidade do produto também cobre CPF: CPF repetido com telefone novo → 409 `duplicate_contact` (`sonda-duplicidade-0003.txt`). O contrato §4 cita só o telefone. Pendente de decisão do coordenador: se a checagem por CPF é regra (CTT-06 da fonte cita celular, CPF e e-mail), o contrato deve dizer isso.
- **Resposta do encerramento sem `closedAt`:** o `POST …/close` devolve `{id, status, version, closeReason}`. O detalhe da conversa devolve `closedAt`. O contrato diz "200 conversation", o que sugere o objeto completo. Registrado como divergência de formato, não de regra de negócio.
- **Busca por e-mail (CTT-03):** fora do contrato. Pendente.
- **Verificador:** duas sondas inválidas do próprio verificador foram corrigidas (PATCH com nome de 1 letra, que caiu em validação antes do escopo, e checagem de fechamento que lia `closedAt` da resposta do POST). As correções estão no código. Nenhuma delas foi falha do alvo.
- **Falha transitória no navegador:** na tentativa inicial contra a imagem 0002, o canal simulado respondeu "Falha no canal simulado." Repetir o mesmo payload pelo replay retornou 201; a nova tentativa pela interface funcionou. A rodada 0002 foi descartada e refeita em 0003.

### 12.4 Próximo passo
Depois do handoff: trava de login, persistência (`persistence-write`, reinício autorizado, `persistence-check`) e readiness com banco parado (`--expect-ready 503`). Também: fixture de canal sem acesso, auditoria por banco, varredura de logs com CANÁRIO, e criação de contato pela interface.

---

## 13. Contatos no alvo canônico · relatório final consolidado (2026-12-04)

**Alvo:** raiz canônica `/media/adriano/Projetos/Doctorsale`, branch `main`, HEAD `df75e95`, implementação ainda não versionada. Prontidão `0003_supervisao_role`; imagens da API `sha256:4ec48df3…`, banco `sha256:6a2e324e…` e borda `sha256:bc386aa7…`, iniciadas em 13:35–13:36 UTC. Identidade e hashes: `artifacts/qa/2026-12-04/alvo-identidade-canonica.txt` (56 arquivos hashados). A identidade anterior (raiz de plano, 0002/0003) continua em `alvo-identidade-0003.txt`. Contrato: `docs/contracts/MVP-LOCAL-HTTP.md` da raiz (SHA-256 `975010a5…`).

**Evidência canônica citada (não repetida nesta rodada, sem reinícios):** `artifacts/qa/20261204T133509Z/`:
- `e2e-1.txt`: 28 de 28 OK. Inclui isolamento de fila (5), isolamento de canal sem acesso (6), isolamento entre organizações (7), dados sensíveis (9–11), limite de login após 5 falhas (23), perda de escopo (15), readiness pelo proxy (16) e a interface com aviso de restrição (28).
- `e2e-2.txt`: 1 de 1 OK, "dados persistem após reinício de db e api" (persistência).
- `readiness.txt`: readiness 503 com banco parado e 200 após o retorno.
- `db-checks.json`: 15 de 15 OK (papel de aplicação, RLS, auditoria sem UPDATE e DELETE).
- `log-scan.txt`: 0 ocorrências sensíveis em logs.

### 13.1 Observado no navegador (módulo Contatos, dados sintéticos)

| Requisito | Passo observado | Resultado |
|---|---|---|
| CTT-06 · cadastro | Novo contato com nome, telefone, e-mail, CPF, convênio e plano | **PROVADO**: "Contato cadastrado." |
| CTT-08 e CTT-09 · cartão | Cartão do agente (com `contact.sensitive.read`) | **PROVADO**: telefone completo, CPF, convênio e plano visíveis |
| CTT-26 · editar e salvar | Convênio alterado e salvo | **PROVADO**: "Cadastro salvo."; valor exibido |
| CTT-03 · busca por nome | Termo com o nome completo | **PROVADO**: encontra; telefone na lista mascarado (`*********63`) |
| CTT-03 · busca por telefone | `by=phone` com o telefone completo | **PROVADO**: encontra |
| CTT-03 · busca por CPF | `by=cpf` com o CPF completo, como agente | **PROVADO**: encontra |
| Persistência | Recarregar a página e buscar de novo | **PROVADO**: sessão mantida, contato encontrado, convênio editado presente |
| CPF duplicado (decisão de MVP, contrato linha 114) | Novo contato com CPF já cadastrado e telefone novo | **PROVADO**: alerta "Telefone ou CPF já cadastrado"; nada gravado |
| PRM-R10 · consulta sem sensível | Cartão como consulta: telefone, e-mail e "Dados sensíveis: Restritos…" | **PROVADO**: sem CPF, convênio nem plano; sem botão Editar |
| Escrita pela consulta | Cadastro pela consulta, com o botão "+ Novo contato" visível | **PROVADO** no servidor: "Permissão insuficiente". **Observação de interface:** o botão aparece para quem não tem permissão de escrita |
| Endereços usados | Recursos e chamadas da página | Somente `127.0.0.1:18080`. Caminhos: `/assets/*`, `/api/me`, `/api/conversations`, `/api/contacts` (GET e POST), `POST /api/contacts/search` (body JSON sem query string), `/api/contacts/:id`, `/api/auth/login` e `/api/auth/logout` |
| Mensagens inesperadas | Todos os passos acima | Nenhuma. Console do navegador não é lido pela ferramenta do Orca neste caminho (lacuna) |

**Erro de operação do QA (não do sistema):** na primeira busca por telefone, o seletor "Buscar por" não mudou ao clicar na opção, e a busca foi por nome (`by=name`), que retornou vazio como o contrato prevê. Corrigido com seleção explícita; a busca por telefone passou em seguida.

### 13.2 Portas e identidade do serviço (leitura, sem parar nada)
- `docker inspect`: `doctorsale-mvp-web-1` publica `8080/tcp` apenas em `127.0.0.1:18080`. `doctorsale-mvp-api-1` e `doctorsale-mvp-db-1` não publicam porta no host.
- Containers de outros projetos na mesma máquina (ex.: `crm-agenda-*`) publicam em `0.0.0.0`. Não fazem parte deste MVP e não foram tocados.

### 13.3 Discrepâncias: status histórico e situação atual
| Discrepância | Status histórico (seções 9 e 12.3) | Situação na raiz |
|---|---|---|
| Resposta do encerramento sem `closedAt` | Divergência de formato | **Reconciliada**: contrato linhas 95 e 103 documentam a resposta sem `closedAt` e que ele aparece no detalhe |
| CPF duplicado gera 409 | Divergência (contrato citava só telefone) | **Reconciliada**: decisão de MVP na linha 114; a regra final de duplicidade segue pendente (CTT-06) |
| Busca por e-mail | Divergência (contrato sem e-mail) | **Reconciliada parcialmente**: `by=name` casa prefixo de nome ou de e-mail (linha 113); não há modo próprio de e-mail, fora desta fatia |
| Colisão de CPF fixo no verificador | Falha de teste, corrigida | Não é do produto; o verificador agora usa CPF por execução |

### 13.4 Não executado e limites
- Busca por e-mail como modo próprio (fora da fatia).
- Conflito de versão de contato pela interface (o contrato não tem versão em contato).
- Console do navegador e captura de rede completa (QA-15 e QA-21 seguem parciais).
- Lista de contatos com paginação e a busca com 20 itens não foram exercitadas.
- Trava de login, persistência por reinício e readiness com banco parado: cobertas pela suíte canônica (seção 13 acima); não repetidas.

### 13.5 Próximo passo
Fechar QA-15 (console e varredura de logs), QA-16 (auditoria por banco, papel de leitura), QA-19 (portas por `ss`, já confirmadas por `docker inspect`) e a rede completa do navegador. A regra final de duplicidade (CTT-06) segue pendente.

### 13.6 Atualização posterior · CTT-03

Em 2026-12-07, a busca por e-mail como modo próprio e a busca unificada da tela foram implementadas e validadas em banco descartável. A tela passou a usar um único campo como no mockup preservado. A evidência posterior está em `docs/qa/CONTACT-SEARCH-QA.md`; ela não altera os resultados históricos registrados acima.
