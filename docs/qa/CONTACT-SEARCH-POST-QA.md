# QA de migração da busca de contatos para POST

**Data:** 2026-12-08  
**Tarefas:** implementação `task_d915f5f3c3cd` / `ctx_1fe1ff822908`; consumidores `task_5722b0359f60` / `ctx_f488c3a737bf`; correção de teste `task_1e295b46c78c` / `ctx_0ff018785e75`; execução E2E `task_c114c1a831f8` / `ctx_3d4a8da6e488`.  
**Classificação:** QA local com dados sintéticos; não comprova hosting ou consumidores externos.

## Contrato e implementação

- `POST /api/contacts/search` recebe `by`, termos, filtros, ordenação, direção e cursor em JSON. A URL não recebe parâmetros; parâmetros de query são recusados. Campos JSON desconhecidos ou com tipo inválido retornam `400` sem ecoar a entrada.
- O GET anterior não é registrado e responde `404`. A resposta e as regras de permissão, Saúde/Negócios, paginação, ordenação e ocultação de dados foram preservadas.
- A interface Contatos usa somente POST. A busca por CPF continua exigindo `contact.sensitive.read`; o termo não aparece na URL. O corpo continua sendo dado funcional da requisição e exige HTTPS no hosting de produção.
- Os consumidores locais E2E e o verificador Python foram migrados. A busca antiga GET permanece apenas no teste negativo 404; um teste unitário cobre a recusa de URL com query.

## Evidência executada

- **Stack isolado:** Compose `doctorsale-contact-post-1208`, loopback `127.0.0.1:18621`, volume novo `doctorsale-contact-post-1208-pgdata`, imagens próprias `doctorsale-contact-post-1208-{api,web}:local`. Migrações concluídas; `api`, `db` e `web` saudáveis; liveness/readiness `200`.
- **Build:** backend e frontend compilados no host em cópia temporária do código; imagens montadas offline com `docker build --network none`. Nenhuma dependência foi instalada ou baixada. O repositório e o `frontend/dist` existente não foram alterados.
- **E2E:** 16 arquivos de teste executados em série; resultado efetivo após reruns de ambiente: **69 aprovados, 0 falhas, 3 skips declarados pelos próprios testes**. `contact-search-pagination` ficou em 13/13 não ignorados; `contact-search` 2/2; `contact-filters` 1/1; `contact-search-views-api` 1 aprovado/1 skip; `sensitive-hidden` 5/5; `journey` 14/14; `persistence` 1/1 após fornecer `EVIDENCE_DIR`/marcador; os harnesses UI passaram com frontend recém-compilado: drawer 6/6, results views 2/2, UI resilience 10/10. Os demais resultados estão nos arquivos da execução em `/tmp/claude-1000/s/100288126170/scratchpad/qa-1208/results/`.
- **Reruns transparentes:** a primeira execução dos três harnesses UI usou `frontend/dist` antigo, anterior a `frontend/src`, e falhou; com cópia do `dist` recém-compilado, todos passaram. `persistence.test.mjs` falhou inicialmente porque não recebeu o marcador criado pelo teste `journey`; executado novamente com `EVIDENCE_DIR`, passou 1/1. Essas falhas de configuração do runner foram corrigidas antes do resultado final.
- **Segurança observada:** a varredura do log do stack encontrou 0 ocorrências de segredos, cookie/token ou padrões de dados sintéticos pesquisados. Nenhuma URL de busca local contém termo. O único GET de busca em E2E é a asserção negativa 404 sem termo.
- **Suíte unitária e build:** worker de implementação reportou backend unitário 61/61, typecheck backend/frontend e build frontend aprovados. O build isolado desta rodada também passou.

## Limites e estado do QA

- Há três skips definidos nos arquivos `contact-health`, `contact-search-pagination` e `contact-search-views-api`; eles não foram promovidos a aprovação.
- Não foi feita descoberta de consumidores fora do repositório: o CLI/contexto Postman não estava disponível; o comando local `postman status` abriu o app desktop sem retornar estado de CLI. Consumidores locais foram encontrados por `rg`.
- A regra do roteiro QA-15 sobre “não aparecer na rede” continua ajustada como proposta: termos não devem ir em URL, logs, console de aplicação ou erros; corpos de requisição/respostas autorizadas podem conter o conteúdo funcional.
- O stack `doctorsale-contact-post-1208` permanece ativo para inspeção, sem teardown; nenhum outro projeto, volume ou porta foi tocado.
- Sem deploy, commit, push ou integração externa. A prontidão global do produto continua parcial.
