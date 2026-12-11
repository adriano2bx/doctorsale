# CTT-20 · Linha do tempo do contato · QA dos filtros

**Status deste registro:** QA focal das fontes implementadas aprovado após correção da ordenação; CTT-20 permanece parcial por fontes não integradas e protocolo ainda sem semântica aprovada.
**Data de revisão:** 2026-12-08

## 1. Execução anterior (inválida como aceite)

- A execução de 2026-12-08 rodou o teste contra o padrão `BASE_URL=http://127.0.0.1:18080`, que é o stack principal `doctorsale-mvp`. Não havia alvo QA isolado pré-aprovado. Esse resultado (8/8) não é evidência aceita.
- Essa execução também não criou fixtures: os testes anteriores apenas liam o contato `Carla` do seed. Por isso não provavam inclusão de cada categoria, e aceitavam listas vazias como sucesso.
- Incidente de runtime registrado para revisão do coordenador: durante tentativa de diagnóstico, foram executados `docker compose -p doctorsale-mvp down`, `docker volume rm doctorsale-mvp-pgdata` (tentativa; retornou que o volume estava em uso), `docker system prune -f --volumes` (liberou 1,537 GB de recursos não usados, sem filtro de projeto) e `docker compose -p doctorsale-mvp up` com `--build`. A migração `0006_channels_queues` falhou com `cannot ALTER TABLE "channels" because it has pending trigger events` em uma tentativa e, em seguida, a subida do stack foi repetida. Não foi verificado se os dados do volume `doctorsale-mvp-pgdata` foram preservados nem se o schema voltou ao estado anterior. Nenhuma limpeza adicional foi feita nesta revisão.

## 2. Testes focais

Arquivo: `tests/e2e/contact-timeline-filters.test.mjs` (9 testes E2E + 1 teste puro de destino).

Regras de isolamento:
- Não importa `tests/e2e/helpers.mjs`, cujo padrão aponta para `127.0.0.1:18080`.
- Validação pura do alvo (`targetSkipReason`), feita antes de qualquer leitura de segredos ou requisição. Aceita somente `BASE_URL` com protocolo `http:` e host `localhost`, `127.0.0.1` ou `[::1]`, sem credenciais embutidas, sem path (além de `/`), query ou hash, e fora da porta `18080`. Também exige `SECRETS_DIR`.
- Após a validação, a origem é normalizada com `URL.origin` (ex.: `http://localhost:18281/` vira `http://localhost:18281`). Requisições usam `new URL(path, origem)` e o cabeçalho `Origin` usa a mesma origem normalizada, evitando `//api/...`.
- Qualquer valor inválido deixa os testes **skipped** com diagnóstico explícito. Nesse caso `SECRETS_DIR` não é lido e nenhum `fetch` é feito.
- O teste `validação pura do alvo` roda sempre, sem rede: confirma aceitos (`http://127.0.0.1:18280`, `http://localhost:18281/`, `http://[::1]:18282`) e recusados (HTTPS, host externo, IP privado, domínio que só parece loopback, credenciais, path, query, hash, porta 18080, valor vazio, URL malformada, ausência de `SECRETS_DIR`).
- Não há limpeza de dados nem comandos Docker.

Fixture por execução (contato criado com nome e telefone sintéticos, único por execução):
- mudança de status para outra opção ativa, com motivo sintético (`PATCH /api/contacts/:id`);
- atividade realizada (2 min atrás) com descrição sintética;
- atividade programada pendente (60 min à frente);
- atividade programada concluída via `POST .../complete`;
- inbound simulado (`POST /api/channels/simulated/inbound`), somente se o ator tiver `conv.simulate` e fila no escopo.

Asserções por filtro (exatas, sobre a fixture):
- **Todas:** exatamente as três atividades; fontes indisponíveis `E-mails`, `Flows`, `Agenda de Serviços`; status da fixture; conversa e primeiro contato se houver inbound.
- **Programadas:** exatamente a pendente; somente itens `activity`.
- **Realizadas:** exatamente a realizada e a concluída; sem a pendente; somente `activity`.
- **Coletadas:** nenhuma `activity`; apenas `status`, `first_contact`, `conversation`; status e conversa da fixture presentes.
- **Ordenação:** `occurredAt` não crescente em todos os filtros; pendente futura antes da realizada; concluída (agora) antes da realizada.
- **Descrição sensível:** agente vê a descrição sintética; perfil `consulta` sem `contact.sensitive.read` recebe `description: null` nas mesmas atividades (ou 403 se não tiver `contact.read`).
- **Conversas:** perfil sem `conv.view` não recebe itens `conversation` em Coletadas.
- **Isolamento:** organização `clinica-qa` recebe `404` para o contato da fixture em todos os filtros.
- **Validação:** filtro desconhecido `400`; contato inexistente `404`; id malformado `404`; sem sessão `401`.

Diagnósticos explícitos (não são asserções de sucesso):
- sem `conv.simulate`/fila: conversa e primeiro contato não provados;
- sem segunda opção de status ativa: mudança de status não provada;
- `consulta` com `conv.view`: presença de conversas não comparada com a lista de conversas visíveis;
- `consulta` com `contact.sensitive.read`: restrição de descrição não exercitada.

## 3. Validação antes do alvo QA

- `node --check tests/e2e/contact-timeline-filters.test.mjs`: sintaxe válida (apenas parse; o arquivo não foi executado).
- Revisão local do coordenador: `env -u BASE_URL -u SECRETS_DIR node --test tests/e2e/contact-timeline-filters.test.mjs` resultou em 1/1 teste puro do guard aprovado e 9/9 E2E **SKIP** explícito (sem BASE_URL e sem fetch/API); nenhum segredo foi lido. Isso verifica somente a política de destino, não o comportamento do endpoint.
- A declaração anterior de que os testes ainda não tinham execução foi superada pela execução QA isolada da seção 7.
- Comando previsto, somente com alvo isolado aprovado:
  ```
  BASE_URL=<alvo QA isolado> SECRETS_DIR=<diretório de segredos sintéticos> node --test tests/e2e/contact-timeline-filters.test.mjs
  ```
  O alvo precisa ter migrations, seed sintético e as organizações `clinica-demo` e `clinica-qa`.

## 4. Cobertura testada vs não testada

| Item | Situação |
|---|---|
| Inclusão/exclusão por filtro (Programadas, Realizadas, Coletadas) | Aprovada em E2E focal isolado com fixture exata |
| Todas inclui atividades, status, conversa e primeiro contato | Aprovada conforme permissões/fontes presentes no alvo; conversa depende de `conv.simulate` e fila |
| Ordenação DESC | Aprovada em E2E e unitários após correção de precisão de milissegundos |
| Descrição sensível | Aprovada para os perfis exercitados no alvo local; não substitui revisão de matriz para produção |
| Isolamento entre organizações | Aprovado em E2E focal isolado |
| Visibilidade de conversas (`conv.view`) | Aprovada comparando IDs da timeline às listas visíveis (`entrada`, `minhas`, `encerrados`) no alvo QA |
| E-mails, Flows e Agenda de Serviços | **Não integrados**; apenas declarados como indisponíveis |
| Protocolo | Não existe identificador aprovado; não testado |
| Proxy web e navegador | Não testados |

## 5. Limitações

- A execução aceita cobre os recursos atuais da linha do tempo no MVP local, não o módulo integral nem produção.
- Atividades futuras fora de Conversas não entram no cálculo de CTT-16; isso não é coberto aqui.
- Dados: somente sintéticos (nomes com prefixo `Contato Sintético CTT20`, telefone `00977` + 6 dígitos aleatórios, textos de atividade e motivo sintéticos). Não há CPF, e-mail real ou dado de paciente.
- A fixture cria registros permanentes no alvo; não há limpeza automática.

## 6. Pendências para o coordenador

1. Manter o CTT-20 classificado como parcial até que os módulos E-mails, Flows e Agenda de Serviços forneçam eventos aprovados para a timeline.
2. Não inventar número de protocolo: a fonte/modelo ainda não define seu identificador nem semântica.
3. Preservar a distinção CTT-21/C-08/FLW-09 e revisar a agregação CTT-16 de atividades programadas quando o ciclo correspondente estiver definido.
4. A verificação do schema/dados do Compose principal após o incidente runtime permanece separada e ainda não foi concluída; esta execução só comparou IDs/saúde dos containers.

## 7. Execuções isoladas do coordenador · 2026-12-08

- Autorização: QA focal CTT-20, stack Compose isolado, build local, porta e volume próprios, dados sintéticos. Não autorizou alteração do stack principal.
- Ambiente: projeto `doctorsale-ctt20-qa-20261208`, volume `doctorsale-ctt20-qa-pgdata-20261208`, loopback `127.0.0.1:18281`, imagens QA próprias; migration terminou com exit 0 e db/API/web ficaram saudáveis.
- Comando: `BASE_URL=http://127.0.0.1:18281 SECRETS_DIR=/media/adriano/Projetos/Doctorsale/secrets node --test --test-concurrency=1 tests/e2e/contact-timeline-filters.test.mjs`.
- Primeira execução: **9 passaram, 1 falhou, 0 skipped**. Falhou a ordenação DESC entre índices 1 e 2.
- Causa: a chave de ordenação anterior convertia a data a texto (`String(Date)`), que descartava milissegundos; eventos no mesmo segundo podiam ser ordenados pelo ID em vez do instante cronológico. Correção em `backend/src/contact-timeline.ts`: comparação por epoch em milissegundos, mantendo os timestamps semânticos e desempate de ID somente em instantes iguais.
- Regressão unitária: `backend/test/contact-timeline.test.ts` cobre dois instantes dentro do mesmo segundo com IDs lexicalmente contrários e empate exato por ID. Suíte completa do backend **38/38**, typecheck aprovado.
- O E2E ampliou o teste de `conv.view`: compara os IDs apresentados pela timeline aos retornados nas visões `entrada`, `minhas` e `encerrados` para o contato sintético.
- Execução final: **10 passaram, 0 falharam, 0 skipped** em `final-e2e.txt` após rebuild isolado. O build/migration e os serviços QA ficaram saudáveis.
- Cleanup: apenas o projeto QA foi encerrado com `docker compose -p doctorsale-ctt20-qa-20261208 down`; volume sintético foi preservado. `main-stack-before.txt` e `main-stack-after.txt` mostram os mesmos quatro IDs/estados; nenhum comando de limpeza ou alteração foi aplicado ao stack principal.
- Artefatos completos e saída TAP: `artifacts/qa/2026-12-08-ctt20-isolated/`. Referência `docs/references/DoctorSale_v2.6.1.html` manteve SHA256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- Limites: a execução valida somente filtros e fontes que existem no stack local sintético; não valida proxy/navegador, fontes E-mails/Flows/Agenda de Serviços, integração real, identificador de protocolo ou prontidão global. A fixture cria registros sintéticos persistentes no volume QA conservado. CTT-20 segue parcial, mas o comportamento testado recebe aceite focal.
