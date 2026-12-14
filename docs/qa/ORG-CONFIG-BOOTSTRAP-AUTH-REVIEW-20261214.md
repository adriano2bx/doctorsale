# Organização, configurações e bootstrap · revisão focal · 2026-12-14

## Escopo e resultado técnico

Leitura estática de `backend/src/company.ts`, migrations `0005` e `0001`, `backend/src/bootstrap-admin.ts`, criação de perfis padrão e fluxo de convites. Não encontrei bypass de tenant/autorização nas rotas examinadas:

- `GET /api/company` e catálogos de unidade/departamento exigem `org.view`; atualização exige `org.manage`.
- Escritas rodam em `withTenant`, usam parâmetros e `RETURNING`; RLS em unidades/departamentos restringe `organization_id`. Índices únicos evitam nomes duplicados por tenant. O runtime não tem `DELETE`, e a remoção é inativação auditada.
- `org_type` não pode ser alterado pela API nem por grant de coluna ao runtime. Isso corresponde à regra de tipo definido na ativação.
- O bootstrap agora suporta `evaluation` (tenant sintético fixo) e `customer` (slug, nome e tipo explícitos/validados), sempre com confirmação literal, banco vazio, lock e migrações atuais; usuário existente resulta em skip sem ler/trocar senha. Os convites continuam criando usuários dentro de uma organização já existente.

## Bloqueio de primeiro cliente

O job consegue criar uma organização de cliente quando o operador informar seus dados aprovados, mas nenhum tenant real foi provisionado/configurado. Identidade, slug e tipo do primeiro cliente não foram presumidos. O modo `customer` tem teste de integração PostgreSQL descartável e os validadores de modo/campos têm testes unitários; a CI oficial passou nos dois eventos com a regressão PostgreSQL completa. Não alterei defaults de avaliação nem converti proposta em requisito. A integração foi validada com dados sintéticos, não contra um cliente.

## Conclusão

Autorização focal das configurações sem achado de bypass; capacidade genérica de bootstrap customer adicionada sem presumir dados. A prontidão do primeiro tenant segue bloqueada até os dados do cliente serem fornecidos/conferidos e os gates gerais serem aceitos. Revisão semântica global segue `semantic_authorization_reviewed:false`. Nenhum dado real, servidor ou serviço de produção foi acessado.
