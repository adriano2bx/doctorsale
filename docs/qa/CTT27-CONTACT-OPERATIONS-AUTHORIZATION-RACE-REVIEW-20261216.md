# CTT-27 · revalidação de acesso em importação, exportação e ações em lote

Data: 2026-12-16  
Escopo: `POST /api/contacts/import.csv`, `POST /api/contacts/export.csv` e `POST /api/contacts/bulk` em `backend/src/contact-operations.ts`.

## Resultado

Os três fluxos agora adquirem o lock compartilhado de acesso dentro da transação e recarregam usuário, perfil, grants e `contact_view` antes da consulta ou gravação relevante:

- Importação revalida `contact.write`, `contact.import` e `contact_view=all` antes da checagem tenant-global de duplicidade e dos inserts.
- Exportação revalida `contact.read`, `contact.export`, `contact.sensitive.read` quando há filtro de convênio e gera a cláusula de visibilidade com o `contact_view` atual.
- Ações em lote revalidam grants base e os grants específicos da ação (gerente, tag sensível ou lista) e verificam os contatos com a visão atual antes de alterar qualquer relação.

Limites e comportamento existente de CSV, duplicidade, filtros, escopo, atomicidade, limite, auditoria minimizada e tenant foram preservados. Nenhum grant foi alterado.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente; CI do diff pendente e sem prova específica da interleaving. CTT-27 mantém classificação atual; `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO permanecem. Nenhuma alteração em servidor/EasyPanel/DNS/banco/volumes.
