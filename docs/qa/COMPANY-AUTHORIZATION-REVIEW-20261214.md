# Revisão de autorização das rotas de Empresas · 2026-12-14

## Escopo

Leitura focal de `backend/src/contact-companies.ts`: opções de atribuição/gerente; listagem, detalhe, contatos e timeline da empresa; criação, troca de gerente, edição e exclusão. Confrontada com `contactVisibilitySql`, contrato HTTP e testes existentes em `backend/test/company-contacts-permissions.test.ts` e cobertura de CTT-23.

## Resultado

Não encontrei bypass de autorização neste recorte. As rotas exigem `contact.read`, `contact.write` ou `contact.manager.edit` conforme a operação. Acesso a empresas, âncoras de paginação, atualização e exclusão é limitado por tenant e `contact_view`. Lista e detalhe de contatos vinculados também aplicam a visibilidade individual do contato; isso impede que vínculo com empresa torne contato oculto visível. A timeline valida primeiro a empresa e, para ler atividades, exige `contact.sensitive.read` e filtra cada contato relacionado por `contact_view`. Mudança de gerente limita o destino à organização e, para visões `mine`/`group`, ao usuário próprio ou a integrante de equipe autorizada. A atribuição não ignora o tenant.

As opções de atribuição geral listam usuários ativos sob RLS do tenant; opções de gerente exigem `contact.manager.edit` e respeitam a visão. Testes existentes cobrem gates antes de consulta, autorização de opções e troca de gerente; E2E de CTT-23 cobre contato vinculado mas fora da visão, que deve continuar oculto no card/lista.

## Limites

Revisão estática focal. Não exercitei todas as combinações de filtro/ordenação/cursor por novo teste nem fiz stress concorrente dos vínculos empresa-contato. Não revisei outros endpoints de Contatos nem provedor externo. A revisão semântica global de 247 registros segue incompleta (`semantic_authorization_reviewed:false`).
