# Revisão de autorização: checklist atribuído em Minhas Tarefas · 2026-12-15

## Escopo

Leitura de `GET /api/flow-tasks` e da tela Minhas Tarefas para perfis sem `flow.view`, considerando a atribuição aprovada por D-02/FLW-08 e a tela FLW-15.

## Resultado

- `GET /api/flow-tasks` lista checklist somente para o usuário destinatário (`flow_checklist_assignments.user_id`) e dentro de sua organização; tarefas avulsas continuam condicionadas a `flow.view`.
- Para o checklist atribuído, o título do Flow é mascarado como `Flow atribuído` quando o perfil não pode visualizar o Flow. O endpoint de detalhe do Flow mantém a negação `403` sem `flow.view`.
- A tela Minhas Tarefas é acessível sem `flow.view`, como requerido pelo menu e pela atribuição automática. Itens de checklist ficam em modo de leitura para quem não possui `flow.move`; nenhum acesso geral ao Flow é concedido.
- Não foi necessária alteração de runtime. A lacuna era de cobertura: o teste anterior verificava apenas perfil sem tarefa atribuída.

## Evidência

Adicionado teste de integração em `backend/test/flows.test.ts`: cria Flow sintético aberto, atribui um checklist ao ator sem `flow.view`, confirma que apenas a tarefa pessoal aparece com título mascarado e verifica que o detalhe do Flow segue negado.

CI commit `1312593`: push run `49681638033` e PR run `49681647375`, ambos concluídos com sucesso em 5/5 jobs. A bateria backend Node 22/PostgreSQL 16, frontend, secret scan, Compose guards, builds OCI, SBOM e scans HIGH/CRITICAL passaram.

## Limites

Este resultado cobre somente a atribuição de checklist e não conclui a revisão semântica das 260 rotas. Não foram acessados dados reais nem servidor/EasyPanel; nenhum merge ou deploy ocorreu. Primeiro cliente continua NÃO LIBERADO.
