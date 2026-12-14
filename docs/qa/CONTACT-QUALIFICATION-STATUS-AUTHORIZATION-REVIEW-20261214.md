# Revisão focal · qualificação, redes sociais e status de contatos · 2026-12-14

## Escopo e método

Leitura estática de `contact-qualification-options.ts`, `contact-social-profiles.ts`, `contact-status-automation.ts` e seus callsites relevantes em `app.ts`, além das migrations 0013, 0015 e 0068 e dos requisitos CTT-09/12/16. Nenhum teste foi executado nesta revisão.

## Controles observados

- Catálogos de qualificação e suas mutações estão limitados ao tenant via `withTenant`/RLS. Leituras de Configurações exigem `access.view`; alterações exigem `access.manage`; a lista oferecida ao usuário de contatos exige `contact.read` e omite contagem/uso tenant-wide. Defaults, opções de sistema e opções já usadas são protegidos contra inativação/exclusão indevida; renomeação propaga aos contatos dentro da transação.
- Links sociais aceitam somente HTTPS e host permitido por rede, sem credenciais, query ou fragmento. Leituras são parte do card do contato e ficam sob tenant e `contact_view`; escritas ocorrem dentro das rotas de criação/edição do contato visível e são registradas no histórico de campos alterados.
- Configuração de inatividade exige `access.manage`; a rotina de sistema opera em uma organização por transação, usa trava advisory por tenant e bloqueio `SKIP LOCKED`, e não altera estados Perdido/Cancelado. Histórico e auditoria identificam a transição automática sem conteúdo de conversa. A reativação só muda o status que corresponda ao código estável `status.inactive` para `status.active`.
- Histórico de status, alterações e consentimento valida `contact_view` antes de consultar o contato. O motivo do histórico de status só é retornado a quem possui `contact.sensitive.read`.

## Limites e conclusão

Não identifiquei bypass de tenant ou de escopo nesta leitura focal. A QA CTT-16 já registra que a definição local de atividade considera criação, abertura de conversa e mensagens, mas não atividades agendadas/outros módulos; o scheduler também roda dentro do processo API e tolerância/monitoramento de produção dependem do gate de arquitetura. Esses limites continuam explícitos e impedem tratar a funcionalidade como homologada para go-live. Nenhuma decisão de permissão foi inferida. Revisão global permanece `semantic_authorization_reviewed:false`.
