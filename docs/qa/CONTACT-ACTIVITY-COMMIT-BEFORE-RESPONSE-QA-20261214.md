# CTT-21 — confirmar atividade só depois do commit

Data: 2026-12-14  
Escopo: persistência de atividade de contato em ambiente QA sintético; nenhum acesso ao EasyPanel ou à produção.

## Problema e correção

Sob carga, o `POST /api/contacts/:id/activities` enviava HTTP 201 dentro do callback de `withTenant`, antes de a função confirmar a transação. Uma leitura imediatamente após o 201 podia acontecer antes do commit e não encontrar a atividade. O handler agora retorna os dados da atividade do callback, aguarda `withTenant` concluir o commit e só então envia o 201.

## Evidência

- Reprodução antes da correção: 1 leitura ausente em 80 criações seguidas (80/80 respostas 201; 79/80 imediatamente legíveis).
- Repetição depois da correção, no mesmo Compose QA: 80 criações e 80/80 leituras imediatas; zero ausências.
- Projeto Compose QA limpo `doctorsale-qa-firstclient-20261214`, evidência em `artifacts/qa/20261214T213900Z/`.
- DB checks 102/102; E2E principal 115 pass, 0 fail, 2 skips declarados; CONV-40 API/UI, CONV-36 API/UI, CONV-32 API/UI e CONV-31 API/UI passaram. CTT-19 API/UI 7/7; restantes focais, guardas, importação/exportação, seed recusado em `production` passaram.
- Persistência após reinício: 1/1. Readiness com DB parado: 503; DB recuperado: 200. Varredura de logs: 0 ocorrências sensíveis.
- Backend Node 22/PostgreSQL 16 build passou no Docker. Os projetos QA desta verificação foram parados; volumes sintéticos exclusivos foram preservados.

Essa correção resolve a falha integrada anterior de `contact-activities.test.mjs` ao reler o registro recém-criado. A execução focal passou antes e depois; o cenário integrado confirmou a correção.

## Limites

Esta verificação não substitui a revisão semântica global de autorização, homologação de provedor real, revisão de privacidade/base legal, aceite de cliente ou go-live. Nenhum servidor, EasyPanel ou serviço existente foi acessado ou alterado.
