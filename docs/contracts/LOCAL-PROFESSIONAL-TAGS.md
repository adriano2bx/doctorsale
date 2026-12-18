# Tags profissionais — contrato HTTP local (CTT-28)

## Escopo

Vínculo de tags do tipo `professional` a um contato, exibido no bloco Profissional do cadastro e no resumo do contato em Conversas. Tags profissionais permanecem separadas das tags do tipo `contact`. As respostas nunca retornam contatos ou associações de outro tenant.

## Rotas

| Método e rota | Autorização | Corpo | Resposta |
|---|---|---|---|
| `GET /api/professional-tags` | `contact.sensitive.read` | — | `{ items: [{ id, name, color, active }] }`, apenas tags ativas do tenant. |
| `PUT /api/contacts/:id/professional-tags` | `contact.write` e `contact.sensitive.read` | `{ tagIds: UUID[] }`, até 50 IDs únicos | `{ items: [{ id, name, color, active }] }`, vínculos ativos e históricos do contato. |

`PUT` substitui associações ativas pelo conjunto informado. Tags inativas já vinculadas são preservadas como histórico, mas não podem ser adicionadas novamente. IDs de tag inexistente, inativa, de outro tenant ou de outro tipo são recusados sem alterações. Contato fora do tenant ou fora do escopo de visão retorna 404.

As alterações usam as permissões existentes de Contatos; nenhuma chave nova nem concessão por perfil é presumida. A auditoria registra somente contagem, sem nomes ou valores. O acesso às tags segue `contact.sensitive.read`, em coerência com o contrato local atual de tags do contato.
