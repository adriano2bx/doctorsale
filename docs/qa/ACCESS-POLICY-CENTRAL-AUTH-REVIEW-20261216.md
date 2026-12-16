# Revisão focal · política central de grants e escopos

Data: 2026-12-16  
Status: revisão estática; sem alteração de runtime ou execução local de testes.

## Escopo

`backend/src/access-policy.ts`, `access-scope.ts`, `need()` e `loadPrincipal()` em `app.ts`; callsites de criação/edição de perfil, convite, grupo e atribuição de escopo. Conferência de cobertura existente em `backend/test/access-policy.test.ts` e `access-routes.test.ts`, sem executá-los.

## Achados

- `need()` chama `assertPermissionAvailable()` antes de verificar o grant efetivo; permissões indisponíveis seguem negadas mesmo se houver grant legado.
- Grants de perfil não Master são limitados às permissões, níveis de conversa e níveis de contato do próprio ator. Chaves Master-only e indisponíveis têm guardas específicas; grants legados são preservados apenas sem ativação de runtime.
- Escopo de canais/filas permite manter vínculos existentes invisíveis, mas impede novas atribuições fora do alcance do ator. Expansão de grupo que acrescentaria membros só é aceita quando os recursos resultantes são visíveis.
- `contactVisibilitySql` constrói predicates tenant-scoped para `all`, `mine`, `group` e `none`, validando aliases e placeholders. Convites conferem grants e visões do perfil alvo antes de criar o token.
- A política central é consultada a partir do Principal carregado para a requisição; a análise não conclui todas as condições de corrida entre alterações administrativas simultâneas.

Não identifiquei bypass neste recorte. Os testes existentes cobrem hierarquia de visão, grants indisponíveis/legados, escopo e regras de grupo; não foram executados localmente nesta revisão.

## Limites

Não é auditoria de cada uma das 262 rotas HTTP nem prova de todos os campos, tenants, perfis, estados, concorrências ou requisitos aprovados. Propostas não foram convertidas em requisitos. `semantic_authorization_reviewed:false` permanece e o primeiro cliente NÃO LIBERADO.
