# Auditoria estática de dados sintéticos no modo Customer

Data: 2026-12-17  
Escopo: código versionado do candidato `182a608`, sem execução contra banco ou aplicação publicada.

## Resultado

Não encontrei registros comerciais de demonstração embutidos nas telas Customer nem seed de contatos/conversas habilitado no caminho normal de produção. Os dados de demonstração identificáveis estão separados nos caminhos de avaliação e QA. Isso é evidência estática do código, não comprova o conteúdo de um banco existente nem o bundle atualmente servido pelo domínio.

## Superfícies verificadas

- `frontend/src`: busca por conteúdo de exemplo/sintético, listas fixas com aparência de registros, fallbacks de amostra e controles de simulação. Os resultados identificáveis de dados fictícios são banners de avaliação e controles condicionados a `isEvaluationBuild`; não encontrei cartões ou tabelas Customer preenchidos com pessoas, empresas, conversas, produtos ou métricas inventadas.
- `backend/src/seed.ts`: contém duas organizações de fixture, usuários, contatos, CPF/telefones inválidos de propósito, canal/fila e conversa sintéticos. A função `seed()` recusa `NODE_ENV=production`, recusa `DOCTORSALE_DEPLOYMENT_MODE=customer` e ainda exige `DOCTORSALE_SEED=1`. O arquivo não é acionado pelo Compose de produção.
- `backend/src/bootstrap-admin.ts`: a organização e usuário sintéticos pertencem somente a `evaluation`. `customer` exige slug/nome/tipo de organização e nome/e-mail do administrador fornecidos pelo operador. O bootstrap não cria contatos, canais, filas ou conversas. Com usuários existentes, não altera a conta.
- `backend/src/config.ts` e `backend/src/server.ts`: produção sem modo explícito assume `customer`; `customer` rejeita `SIMULATED_CHANNEL=1`; a API recusa iniciar em Customer se localizar o tenant reservado de avaliação.
- Rotas de simulação em `backend/src/app.ts`, `backend/src/dsp-lst.ts` e `backend/src/flows.ts`: controles/ações relevantes exigem a flag de simulação ou o modo `evaluation`/desenvolvimento. Envio externo não é simulado como entrega real.
- `deploy/easypanel/compose.yaml`: modo da API e do bundle web usa `customer` por padrão; `NODE_ENV=production`, `SIMULATED_CHANNEL=0`; não há serviço `seed`. O bootstrap é opcional pelo profile `bootstrap`, one-shot e exige valores do operador no banco vazio.
- `backend/migrations`: inserts identificados criam perfis de acesso, catálogos padrão de qualificação/atividades, documentos e configurações organizacionais. São opções/configurações iniciais, não cadastros de pacientes, clientes, conversas ou métricas de exemplo. Sua adequação de produto continua subordinada aos rótulos/decisões existentes nos documentos de produto.

## Limites e próximos passos

- Esta revisão não lê banco, volume, logs, sessão autenticada nem conteúdo de clientes. Não comprova que o banco no servidor está limpo ou que o artefato publicado corresponde ao candidato.
- Não foi feita execução dinâmica contra a aplicação/banco publicado nem teste manual/local nesta rodada. A CI do commit validou build Customer/Evaluation e regressões, mas não inspeciona um banco implantado.
- O commit documental `d1d6123` passou CI push `50095362767` e PR `50095375896`, 5/5 jobs cada; regressão backend/PostgreSQL, builds Customer/Evaluation, guards Compose, secret scan e scan OCI/SBOM passaram. Isso valida o candidato e o pipeline, não o banco/artefato publicado.
- A confirmação de implantação continua no GATE-04 e cabe ao deploy/read-back do operador. Nenhum servidor, EasyPanel, DNS, banco, volume ou serviço foi tocado.
- A auditoria estática deste escopo não substitui a revisão semântica de autorização, auditoria de privacidade/retention, homologação de integrações e aceite do cliente. Primeiro cliente continua **NÃO LIBERADO**.

## Evidência reproduzível

Comandos de busca somente leitura usados no checkout:

```sh
git grep -n -i -E 'fict[ií]ci|simulad|mock|demo|exemplo|sample|fake|dummy|faker|example\\.test' -- frontend/src backend/src
git grep -n -i -E 'insert into public\\.(organizations|users|contacts|companies|conversations|messages|flows|flow_definitions|products|dsp_campaigns|channels|queues)' -- backend/migrations backend/src
```

As buscas são indicadores para revisão, não prova matemática de ausência de conteúdo sintético. Arquivos de teste e dados sintéticos deliberados de avaliação/QA não são dados Customer.
