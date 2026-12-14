# Organização, configurações e bootstrap · revisão focal · 2026-12-14

## Escopo e resultado técnico

Leitura estática de `backend/src/company.ts`, migrations `0005` e `0001`, `backend/src/bootstrap-admin.ts`, criação de perfis padrão e fluxo de convites. Não encontrei bypass de tenant/autorização nas rotas examinadas:

- `GET /api/company` e catálogos de unidade/departamento exigem `org.view`; atualização exige `org.manage`.
- Escritas rodam em `withTenant`, usam parâmetros e `RETURNING`; RLS em unidades/departamentos restringe `organization_id`. Índices únicos evitam nomes duplicados por tenant. O runtime não tem `DELETE`, e a remoção é inativação auditada.
- `org_type` não pode ser alterado pela API nem por grant de coluna ao runtime. Isso corresponde à regra de tipo definido na ativação.
- O bootstrap é estritamente de avaliação: slug `doctorsale-avaliacao`, nome sintético fixo e tipo `saude`. Exige confirmação literal, banco vazio, lock, migrações atuais e usuário Master; qualquer usuário existente resulta em skip sem ler/trocar senha. Os convites criam usuários dentro de uma organização já existente e não criam tenant.

## Bloqueio de primeiro cliente

O bootstrap presente não provisiona uma organização real de cliente. Não há fluxo de criação/configuração inicial do tenant no produto: nome, tipo Saúde/Negócios e slug de produção ficam fixos na avaliação e `org_type` é imutável após ativação. Sem identidade e tipo do primeiro cliente e sem decisão de provisionamento inicial, executar esse bootstrap criaria a organização errada. Não alterei defaults nem converti proposta em requisito. A cobertura local existente de bootstrap (15/15 em cluster descartável, registrada no estado anterior) testa o caso de avaliação, não prova onboarding de cliente real.

## Conclusão

Autorização focal das configurações sem achado de bypass; prontidão de provisionamento do primeiro tenant continua bloqueada e requer uma implementação específica após decisão do tenant/configuração. Revisão semântica global segue `semantic_authorization_reviewed:false`. Nenhum dado real, servidor ou serviço de produção foi acessado.
