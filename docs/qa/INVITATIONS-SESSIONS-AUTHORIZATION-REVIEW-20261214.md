# Convites e sessões · revisão focal de autorização · 2026-12-14

## Escopo

Leitura estática de `POST /api/access/invitations`, listagem/revogação de convites, `POST /api/auth/invitations/redeem`, revogação administrativa de sessões, migrations `0061`/`0062` e testes de integração existentes. Nenhum dado real foi usado; nenhum servidor ou serviço de produção foi acessado.

## Resultado

- Convites requerem `access.manage`, ficam vinculados ao tenant, respeitam o limite do perfil que convida para grants e visões de Conversas/Contatos, recusam Master, limitam 100 pendentes por organização e 20 por ator/hora, e expiram em 24 horas.
- O token aleatório é retornado uma vez; o banco persiste apenas SHA-256. Redenção exige formato e senha válidos, reserva no máximo cinco tentativas, rejeita convite revogado/expirado/aceito, perfil inativo/Master ou conta já existente, e cria o usuário e consome o convite sob lock transacional. A aceitação cria sessão no mesmo tenant e audita o evento.
- Revogar convite exige `access.manage`, limita o registro ao tenant e audita. Listagem exige `access.view` e não retorna token/hash.
- Revogação de sessões exige `access.manage`, oculta alvo de outro tenant, impede auto-revogação por esse endpoint e reserva alvos Master ao Master. A função SQL `SECURITY DEFINER` confere `app_current_org()`, atualiza apenas sessões ativas do tenant e não expõe hashes de token. Ações são auditadas.
- Os testes de integração existentes cobrem uso único, hash sem exposição, expiração/revogação funcional, limite de cinco reservas, criação/sessão, revogação ativa, preservação de sessão expirada, negação sem grant e isolamento cross-tenant.

Não encontrei bypass de autorização neste recorte. Esta conclusão é focal e estática; os testes existentes foram lidos, não executados nesta revisão. Não certifica entregabilidade do link, processo operacional de onboarding, recuperação de conta, MFA, política de retenção nem revisão global de autorização.

## Estado

Nenhuma chave de permissão ou proposta foi alterada/promovida. `semantic_authorization_reviewed:false` continua correto; aceite de cliente e gates de lançamento permanecem fora do alcance desta revisão.

### Atualização de evidência · 2026-12-15

A CI do commit `65decaadc023b0a4e1c0a3e7ba9a360b5573ba4c` executou typecheck/build, inicializou PostgreSQL descartável e passou a suíte backend completa, incluindo a integração deste arquivo: push `49680026936` e PR `49680038071`, ambos com os cinco jobs verdes. A tentativa local focal em Node 20 terminou com `SIGSEGV` do runner antes de completar o teste; não é tratada como aprovação nem como falha do produto. Nenhuma implementação foi alterada nesta fatia. Os controles de convite ficam validados pela suíte CI Node 22/PostgreSQL 16; os demais limites deste parecer permanecem.
