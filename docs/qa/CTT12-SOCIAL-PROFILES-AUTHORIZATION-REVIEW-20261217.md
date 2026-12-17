# CTT-12 · autorização e minimização dos links sociais de contatos

Data: 2026-12-17  
Status: revisão estática focal; sem mudança de runtime e sem execução local de testes.

## Escopo

Revisados os caminhos de criação e edição de contatos (`POST /api/contacts`, `PATCH /api/contacts/:id`), leitura do cartão (`GET /api/contacts/:id`), persistência em `contact_social_profiles`, histórico de alteração e testes existentes. Os requisitos considerados são CTT-12 e a decisão D-27 descrita em `docs/qa/CTT12-MANUAL-SOCIAL-PROFILES-QA-20261213.md`: links HTTPS manuais não indicam que um canal esteja ativo.

## Evidências no código

- Criação exige sessão e `contact.write`; dentro da transação, `lockAndVerifyContactWrite` recarrega grants/visão atuais, e a criação grava sob `withTenant`.
- Edição também exige `contact.write`, revalida grant e `contact_view` sob o lock compartilhado, e bloqueia se o contato não está visível. `saveContactSocialProfiles` só persiste as chaves reconhecidas e usa o tenant e ator da sessão.
- Leitura do cartão exige `contact.read`; `lockAndLoadContactRead` recarrega os grants e a visão atuais. `contactCard` aplica organização e `contactVisibilitySql` à linha do contato; a junção dos links usa tanto `contact_id` quanto `organization_id`.
- Os links manuais são devolvidos como dados do cartão a quem pode ler o contato. O valor não é condicionado a `contact.sensitive.read`; isso é consistente com a estrutura de campos de contato comum observada, mas deve ser confirmado no mapeamento final de classificação/acesso dos dados.
- O histórico da alteração registra somente as chaves `social.<rede>`, não os valores. `contact_updated` registra apenas a contagem de campos.
- O parser limita as redes/domínios e exige HTTPS; rejeita credenciais, parâmetros, fragmentos e caminhos vazios. A suíte E2E existente cobre criação, edição parcial, limpeza, preservação de campos omitidos, validação de host, ausência de indicador `activeChannels`, histórico sem valores e 404 entre organizações.
- Migration `0068_contact_social_profiles.sql` e `db-checks.ts` verificam RLS, tenant e privilégios da tabela; a revisão de implementação e execução anterior estão descritas em `docs/qa/CTT12-MANUAL-SOCIAL-PROFILES-QA-20261213.md`.

## Resultado e limites

Não identifiquei bypass de autenticação, tenant ou `contact_view` neste recorte. A evidência E2E multi-organização e a checagem de RLS são focais; não demonstram interleaving específica entre revogação de grants e gravação/leitura dos links. Esta revisão também não decide a classificação legal dos links nem a necessidade de grant próprio. Nenhuma permissão foi alterada e nenhuma proposta foi promovida a requisito.

`semantic_authorization_reviewed:false` permanece. O restante dos handlers e os gates de produto/privacidade seguem em aberto; este documento não libera o primeiro cliente.
