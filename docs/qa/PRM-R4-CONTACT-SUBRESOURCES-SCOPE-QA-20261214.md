# PRM-R4 — escopo de subrecursos de Contatos/Empresas

**Execução:** 2026-12-14, projeto Compose isolado `doctorsale-ctt-scope-fix-20261214`
**Branch/base:** `codex/prod-readiness-local` / `87c9186561e1e519e121c334cdd944566b8a8f1e`
**Escopo:** fotos de contato, documentos de contatos/empresas, atividades e metadados globais de uso sob `contact_view`.

## Resultado

Foram corrigidas consultas que verificavam somente tenant e permissão nominal, ignorando a visão configurada para o usuário:

- Fotos: leitura, upload, finalização do upload e exclusão agora exigem que o contato esteja visível. Upload revalida o escopo antes de marcar a foto pronta.
- Documentos: listagem por contato/empresa, metadados, conteúdo, remoção e finalização do upload agora revalidam a visibilidade do proprietário. IDs fora do escopo retornam 404.
- Atividades: leitura, criação e conclusão de atividade programada agora validam a visibilidade do contato. A regra de `contact.sensitive.read` foi mantida.
- Importação CSV: exige `contact_view=all` antes de ler o arquivo ou verificar duplicidade. A checagem global por telefone/e-mail permitiria inferir a existência de cadastro oculto comparando sucesso e conflito. Um perfil `mine` com `contact.import` recebeu 403 uniforme na prévia, usando telefone sintético de contato colega.
- Opções de qualificação: `GET /api/contact-qualification-options` não devolve a flag `used`, que agregava uso de toda a organização e revelava atividade de contatos fora de `contact_view`. A rota de Configurações mantém o agregado sob `access.view`; E2E confirma que o perfil `mine` não recebe o campo.
- Cartão e atualização de contato: a consulta do cartão aplica `contact_view`; o `PATCH` trava a linha apenas se o contato estiver visível, antes de ler ou escrever seus campos. E2E mine confirma 404 para alteração com campo válido e para payload sem campo reconhecido, sem expor o cartão.
- Atualização de empresa: a leitura final agora revalida `contact_view`, há 404 para empresa oculta e payload sem campos reconhecidos é rejeitado sem retornar seus dados.
- E2E: perfil sintético `mine` com acesso sensível não consegue ler/criar/concluir atividades nem ler, enviar, substituir ou remover fotos; também não lista, obtém metadados, baixa ou remove documentos de contato/empresa fora da visão. Conclusão cross-scope de atividade e preservação do estado programado foram verificadas. Uma interleaving determinística com trigger PostgreSQL QA muda o gerente depois do INSERT do documento: a consulta final devolve 404, a transação remove o documento e reverte a mudança de escopo. Isso cobre a proteção da resposta final; não substitui teste de corrida real com atualização concorrente durante a gravação em storage externo.

## Verificação

`sh scripts/verify-local.sh` terminou com código 0 em execuções com projetos/volumes QA dedicados, builds Docker e migrations atuais. A execução mais recente adicionou a interleaving de finalização descrita acima e validou também conclusão cross-scope de atividade, escopo em leitura/alteração de contato/empresa e omissão de `used`; evidência em `artifacts/qa/20261214T040037Z/` (execuções anteriores em `artifacts/qa/20261214T034700Z/`, `artifacts/qa/20261214T033840Z/`, `artifacts/qa/20261214T032716Z/`, `artifacts/qa/20261214T031334Z/` e `artifacts/qa/20261214T030348Z/`):

- PostgreSQL `db-checks`: **102/102**.
- E2E base: **114 aprovados, 0 falhas, 2 skips declarados** (116 casos).
- Focais e interfaces do runner — encerramento em lote API/UI, tags de conversa API/UI, Flows por motivo, roteamento, fechamento na fila, importação, regras de pagamento, lembretes, logout, contatos e tags profissionais — concluídos sem falhas.
- Persistência após reinício: **1/1**; seed em `NODE_ENV=production` foi recusado como esperado.
- Readiness: **503** com banco parado e **200** após recuperação.
- Scanner de logs: **0 ocorrências sensíveis**.
- Interleaving PostgreSQL de perda de visibilidade na finalização do upload: **404**, documento ausente e gerente original preservado após rollback; trigger/função QA removidos no `finally`.
- Imagens API e web foram construídas; três serviços ficaram saudáveis. O `npm run typecheck` executado diretamente no host não iniciou porque `tsc` não está instalado no workspace; nenhuma dependência foi instalada. O build TypeScript ocorre no build de API do Docker.

A tentativa `artifacts/qa/20261214T033629Z/` teve 1 falha de asserção: o endpoint protegido devolveu 404 para empresa fora do escopo, enquanto o teste esperava 400 para payload sem campos reconhecidos. A expectativa foi ajustada para 404 sem nome de empresa na resposta, e a reexecução integral final passou.

Projetos QA foram parados por nome exato (`doctorsale-verify-options-20261214` e `doctorsale-verify-authrace-20261214`). Read-back confirmou containers e redes exclusivos ausentes; os volumes sintéticos QA permaneceram preservados. O manifesto `artifacts/qa/20261214T040037Z/SHA256SUMS` foi gerado após a execução e validado. Não houve alteração em produção, servidor ou EasyPanel.

## Evidência e limites

Saídas sanitizadas e checksums: `artifacts/qa/20261214T030348Z/SHA256SUMS`, `artifacts/qa/20261214T031334Z/SHA256SUMS`, `artifacts/qa/20261214T032716Z/SHA256SUMS`, `artifacts/qa/20261214T033840Z/SHA256SUMS`, `artifacts/qa/20261214T034700Z/SHA256SUMS` e `artifacts/qa/20261214T040037Z/SHA256SUMS` (verificados com `sha256sum -c`). Os testes usam somente contas e conteúdo sintéticos.

Este resultado fecha os caminhos de escopo auditados nesta fatia. **PRM-R4, PERM-04, CTT-13, CTT-21 e CTT-22 continuam PARCIAL**: a matriz semântica completa de permissões/visibilidade, os módulos fora do escopo testado, integrações e gates de produção continuam pendentes. O checker de referências ainda indica `semantic_authorization_reviewed: false`. Não é aceite de negócio, homologação com cliente ou liberação de produção. GitHub remoto, commit/push, deploy e servidor não foram alterados.

## Errata · mutações de consentimento e primeiro contato · 2026-12-14

Uma revisão adicional encontrou que `PUT /api/contacts/:id/marketing-consent` e `POST /api/contacts/:id/first-contact/remove` verificavam tenant/RLS, mas não a visão `contact_view`. O ator com `contact.write` podia alterar um contato de outro gerente se conhecesse seu UUID. Ambas agora fazem `SELECT ... FOR UPDATE` com `contactVisibilitySql` e retornam 404 uniforme fora de escopo. O teste PERM-04 verifica mutação autorizada no contato próprio e negação sem efeito no contato de colega. O verificador integrado limpo passou novamente (DB 102/102; E2E 115/0/2 skips; focais; persistência 1/1; readiness 503/200; scan 0); relatório e evidência em `docs/qa/CONTACT-MUTATION-SCOPE-QA-20261214.md` e `artifacts/qa/20261214T114805Z/`. Esta errata corrige a conclusão focal anterior e confirma apenas os fluxos testados; a revisão global segue aberta.
