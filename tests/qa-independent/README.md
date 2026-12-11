# Verificação independente do MVP local (DoctorSale · Saúde sintético)

**Status:** roteiro automatizável **pronto para execução futura**. Nesta entrega **nada foi executado contra a aplicação**: o alvo ainda está em elaboração. O que foi verificado aqui é só a sintaxe, as barreiras de segurança e a lógica pura (ver "Verificação desta entrega").

**Contrato de referência:** `docs/contracts/MVP-LOCAL-HTTP.md`, lido na worktree `doctorsale-mvp-plan` (arquivo ainda não versionado, 151 linhas, 13552 bytes, lido em 2026-12-04). Se o contrato mudar, o verificador precisa ser revisado antes da execução.

**Fontes de aceite:** `docs/qa/MVP-LOCAL-ACCEPTANCE.md` (matriz QA-01 a QA-21). Este README cobre a parte automatizável dessa matriz.

---

## 1. Arquivos

| Arquivo | Função |
|---|---|
| `verify_mvp_local.py` | Verificador HTTP (biblioteca padrão do Python 3.10+, sem dependências) |
| `test_verifier_static.py` | Autoverificação sem rede: barreira de loopback, parsing de cookie e erro, telefone e CPF sintéticos, barreira de concorrência |
| `README.md` | Este documento |

Nada disto contém segredo. Credenciais entram por variável de ambiente.

## 2. Pré-requisitos

- Python 3.10 ou superior. Testado localmente com Python 3.13.5 apenas na autoverificação.
- Alvo estável no ar em `http://127.0.0.1:18080` (porta do contrato, serviço `web`).
- Variáveis de ambiente (valores fora do Git e fora dos artefatos):

| Variável | Conta | Obrigatória para |
|---|---|---|
| `QA_ORG_SLUG` | organização A (Saúde, seed) | todas as fases de login |
| `QA_AGENT_EMAIL`, `QA_AGENT_PASSWORD` | agente com fila e canal do cenário | journey, defensive, concurrency, persistence |
| `QA_NOACCESS_EMAIL`, `QA_NOACCESS_PASSWORD` | agente **sem** a fila do cenário | defensive (escopo) |
| `QA_CONSULTA_EMAIL`, `QA_CONSULTA_PASSWORD` | perfil consulta **sem** `contact.sensitive.read` | defensive (dados sensíveis) |
| `QA_ORGB_SLUG`, `QA_ORGB_EMAIL`, `QA_ORGB_PASSWORD` | organização B (fixture de teste) | defensive (isolamento) |

Pré-condições de seed (sintéticas): `SIMULATED_CHANNEL=1` no alvo; uma fila e um canal de teste atribuídos ao agente; ao menos um motivo de encerramento ativo; ORG-B só no seed de teste.

## 3. Execução

```sh
# 1. Autoverificação (sem rede, sem aplicação)
python3 -I -m unittest discover -s tests/qa-independent -p 'test_*.py' -v

# 2. Sintaxe estática
python3 -I -m py_compile tests/qa-independent/verify_mvp_local.py

# 3. Verificação do alvo, na ordem recomendada
python3 -I tests/qa-independent/verify_mvp_local.py --phases readiness,journey,defensive,concurrency \
  --report "$SCRATCH/relatorio.json"

# 4. Bloqueio do banco (com autorização): banco parado, depois subir de novo
python3 -I tests/qa-independent/verify_mvp_local.py --phases readiness --expect-ready 503

# 5. Trava de login (por último: bloqueia o par organização + e-mail de teste por 15 min)
python3 -I tests/qa-independent/verify_mvp_local.py --phases lockout

# 6. Persistência (procedimento separado, com autorização para reiniciar serviços)
python3 -I tests/qa-independent/verify_mvp_local.py --phases persistence-write --state-file "$SCRATCH/estado.json"
#    <reiniciar api e db pelo procedimento aprovado>
python3 -I tests/qa-independent/verify_mvp_local.py --phases persistence-check --state-file "$SCRATCH/estado.json"
```

`$SCRATCH` é uma pasta de rascunho **fora do repositório**. O verificador recusa `--state-file` dentro do repositório.

Opções: `--strict` faz SKIP contar como saída 3. `--report` grava JSON sem tokens, cookies, senhas ou corpos de resposta.

**Saída:** `PASS`, `FAIL` ou `SKIP` por verificação, com um motivo curto. Código 0 sem FAIL, 1 com FAIL, 2 para erro de uso, 3 para SKIP com `--strict`.

## 4. Garantias de segurança do verificador

- **Só loopback.** Aceita `localhost`, `127.0.0.1` ou `::1` em `http`. Recusa HTTPS, caminho na URL, IP de rede e nomes DNS. A checagem acontece antes de qualquer conexão.
- **Sem segredo em saída.** Senhas e tokens não são impressos. Cookie só existe em memória. Os detalhes de cada verificação trazem status HTTP e código de erro, nunca corpo de resposta.
- **Sem dado real.** Nomes com "Sintético", telefones com DDD `00`, CPF `11111111111` (dígitos verificadores inválidos por desenho), domínios `.invalid`.
- **IDs do próprio fluxo.** Nenhum ID é fixo; cada execução cria seus contatos e conversas com marcador `run` aleatório.
- **Sem escrita fora do alvo.** O verificador não toca em containers, arquivos de configuração nem na worktree de implementação. A persistência só grava o arquivo de estado indicado, fora do repositório, com modo `0600`.
- **Sem exploração.** As checagens de origem enviam cabeçalhos de origem e `Sec-Fetch-Site` diferentes, para confirmar a recusa do contrato. Não há payload de ataque, fuzzing nem tentativa de burlar a autorização.

## 5. Casos e cobertura

Os IDs `QA-xx` remetem à matriz `docs/qa/MVP-LOCAL-ACCEPTANCE.md`.

### readiness (QA-18)
- `readiness.live_200`: `GET /api/health/live` retorna 200.
- `readiness.ready_200`: `GET /api/health/ready` retorna 200 com `status: ready` e `schema`. Com `--expect-ready 503`, retorna 503 com `code: unavailable`.

### journey (QA-01, QA-02, QA-03, QA-04, QA-10, QA-11, QA-12)
- Login inválido: 401 `invalid_credentials`. A mensagem fica guardada para comparação em defensive.
- Login válido com cookie `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age=28800` e sem `Secure`.
- `/api/me`: organização `saude`.
- Inbound simulado: 201, contato novo, conversa na aba Entrada com status `fila`.
- Responder antes do aceite: 409 `conversation_not_available`.
- Aceite: 200, status `em_atendimento`; segundo aceite: 409. A conversa aparece em `minhas`.
- Mensagem: 201. Detalhe: `requisitionExists` falso antes da gravação. Captura o `contact.id` do detalhe.
- Requisição: primeira gravação com `expectedVersion: null` (200); repetida (409 `version_conflict`); segunda gravação com versão atual e um item com `validationStatus: "validado"` forjado. O servidor deve ignorar o campo: todos os itens ficam `nao_validado` e a versão avança.
- Encerramento sem motivo: 400 `reason_required`. Com motivo: 200, status `encerrada`, `closedAt`. Mensagem depois do encerramento: 409. A conversa aparece em `encerrados`.
- Timeline: 200, sem o texto do item da requisição. Histórico do contato inclui a conversa.
- Logout: 204. Reuso do cookie: 401 `unauthenticated`.

### defensive (QA-06, QA-09, QA-13, QA-14, QA-15)
- Origem diferente: 403 `origin_denied`. `Sec-Fetch-Site: cross-site`: 403 `origin_denied`. `Content-Type` não JSON: 415. Controle positivo com mesma origem não é bloqueado (404 para ID inexistente).
- Login com usuário inexistente e com organização inexistente: mesma resposta 401 `invalid_credentials` e mesma mensagem, igual à da senha errada.
- Contato sensível criado pelo agente. Busca por telefone de 11 dígitos e por CPF encontram o contato (com permissão).
- Duplicidade de telefone: 409 `duplicate_contact`. Busca por nome com 2 caracteres: 400 `validation_error`.
- Consulta sem `contact.sensitive.read`: o CPF sintético e os textos de convênio e plano não aparecem na resposta do cartão. Busca por CPF retorna lista vazia. `PATCH` retorna 403 e o CPF do agente continua igual.
- Escopo: conversa de uma fila que o segundo agente não tem. Detalhe e timeline: 404. Aceite: 404 se a conta tem `conv.accept`, senão 403. Não aparece na Entrada nem no histórico. CPF ausente para conta sem permissão sensível.
- ORG-B: conversa e contato da organização A retornam 404 `not_found`. A resposta para ID da organização A é idêntica à de um ID inexistente (mesmo código e mensagem). A busca por nome não traz o contato da A. `PATCH` retorna 404.

### concurrency (QA-03, QA-04, QA-05, QA-10)
- Dois aceites simultâneos da mesma conversa: exatamente `[200, 409]`.
- Dois inbounds simultâneos do mesmo contato: dois 201 com uma só conversa.
- Duas primeiras gravações simultâneas da requisição: `[200, 409]`, o 409 com `version_conflict`, e a versão lida é 1.
- Duas gravações com a mesma versão atual: `[200, 409]`.

Com a barreira, as requisições partem juntas. O resultado de cada uma é observado sem assumir ordem.

### lockout (QA-01)
- Cinco falhas com e-mail de teste aleatório: cinco 401. A sexta tentativa: 429 `too_many_attempts`.
- **Efeito colateral:** trava o par organização + e-mail do teste por 15 minutos. Só roda por último e usa um e-mail que não é de conta real.

### persistence (QA-17)
- `persistence-write`: cria contato sensível, conversa, requisição e encerramento; grava só IDs, nome sintético e versão, em `--state-file`.
- `persistence-check`: depois do reinício, relê o contato, a conversa (ainda `encerrada`) e a versão da requisição.

## 6. Limites desta verificação e lacunas

| Lacuna | Motivo | O que fazer |
|---|---|---|
| Nenhuma execução contra a aplicação | Alvo em elaboração (decisão do coordenador) | Executar no follow-up com alvo estável |
| Auditoria não verificada | O contrato não expõe a auditoria por HTTP | Verificar no banco com um papel de leitura, em procedimento separado (QA-16) |
| Perfil de consulta não fornecido | Sem a conta, os casos de dados sensíveis viram SKIP | Fornecer `QA_CONSULTA_*` |
| Escopo só por fila | A fixture usa uma fila; falta um canal separado sem acesso (PRM-R1) | Acrescentar fixture de canal no seed de teste |
| Busca por e-mail não testada | O contrato lista só `by=phone`, `cpf` e `name`; CTT-03 da fonte também inclui e-mail | Divergência a levar ao coordenador (ver §9 da matriz) |
| Rótulo "Não validado no MVP" não testado | É texto de interface; o verificador confere só `validationStatus` na API | Verificar no navegador (roteiro E2E, não coberto aqui) |
| Visual, navegação e recursos externos | Fora de HTTP | Roteiro de navegador da matriz (QA-21) |
| Limite de tentativas pode acumular | Cada execução gera uma falha no par do agente (journey) | Não repetir o `journey` mais de algumas vezes em 15 minutos |
| Versão incrementa em 1 | Assumida pelo verificador como "avança" (não exige +1) | Confirmar no contrato final |
| `schema` em readiness | O verificador exige a chave, não o valor | Confirmar o formato |

## 7. Dependências e portabilidade

- Sem pacotes externos. Usa `http.client`, `json`, `threading`, `ipaddress`, `socket`, `urllib.parse`, `uuid`, `re`, `pathlib`.
- Linux e macOS com Python 3.10+. Não depende de Docker, navegador nem Node.

## 8. Verificação desta entrega

- `py_compile` do verificador e do autoteste: OK.
- `unittest discover`: 21 testes, todos OK, sem rede.
- Nenhuma chamada à aplicação, containers ou rede externa foi feita.

## 9. Próximo passo

O coordenador entrega o alvo estável, as variáveis de ambiente e as autorizações de container. Depois, a execução segue a ordem da seção 3 e os resultados vão para `artifacts/qa/<data>/` com o manifesto da matriz.
