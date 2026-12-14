# PRM-R1/R2 · escopo das opções em Usuários e Acesso · 2026-12-14

## Achado e correção

`GET /api/access/resources` exigia `access.view`, mas listava nomes e IDs de todos os canais e filas do tenant, sem aplicar o escopo do ator. Agora retorna apenas os recursos atribuídos ao ator por vínculo direto/grupo. `channels.view_all` e `queues.view_all` continuam exceções independentes, cada qual ampliando só sua própria lista.

O editor preserva IDs existentes que não aparecem como opção visível; não é preciso revelar rótulos ocultos para manter o vínculo. As rotas de escrita continuam validando o escopo antes de alterar associações.

## Verificação

- `backend/test/access-routes.test.ts`: 44/44 em Node 22, com app real e pool sintético.
- Typecheck backend Node 22: aprovado.
- Caso focal prova escopo normal, exceção `channels.view_all` e exceção `queues.view_all` separadamente.
- Logs e SHA256SUMS em `artifacts/qa/20261214T111000Z-access-resource-scope/`.

Sem PostgreSQL neste teste, CI oficial, aceite de cliente ou publicação. PRM-R1/R2 permanecem **PRONTO localmente** no critério testado; a correção é local/não integrada. Revisão semântica global, demais módulos e liberação do primeiro cliente continuam abertos. Nenhum servidor, EasyPanel, outro serviço ou GitHub remoto foi alterado.
