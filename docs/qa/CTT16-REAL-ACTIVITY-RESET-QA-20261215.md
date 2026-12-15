# CTT-16 · atividade realizada reinicia a inatividade · 2026-12-15

## Achado

O sweep de inatividade contava criação do contato, abertura de conversa e mensagens. Não contava atividades de contato realizadas nem atividades programadas depois de marcadas como concluídas. A REC exige que o contato fique Inativo “sem atividade” pelo prazo configurado; a implementação anterior podia classificar como inativo um contato com uma Ligação/Reunião recente registrada.

## Correção proposta no candidato

O cálculo usa `contact_activities.occurred_at` para registros `realized` e `completed_at` para registros `completed`. Atividades apenas `scheduled` não reiniciam o prazo; uma intenção futura não representa interação realizada. Nenhum texto/descrição de atividade é copiado para a auditoria ou logs.

Incluí um teste de integração PostgreSQL com quatro contatos sintéticos: atividade realizada recente (continua Ativo), sem atividade recente (vira Inativo), atividade futura apenas agendada (vira Inativo) e atividade agendada concluída recentemente (continua Ativo). O teste verifica a quantidade exata de transições e remove os registros sintéticos.

## Validação

- Backend TypeScript `tsc --noEmit`: passou localmente.
- `git diff --check`: passou.
- A primeira CI (push `49452494838`, PR `49452502206`) encontrou falha de fixture: o insert sintético não preenchia `relationship` e `category`, exigidos pelo trigger CTT-09. Depois dessa correção, a segunda CI (push `49452987951`, PR `49452995230`) avançou e encontrou inferência ambígua do parâmetro `$3` no SQL das atividades sintéticas. A fixture agora tipa explicitamente UUID/text; a regressão aguarda nova CI.
- Não há `DATABASE_URL` local configurada.
- Nenhum serviço de produção/EasyPanel ou banco foi acessado.

CTT-16 mantém o rótulo **Validado** já presente na REC. O scheduler intra-processo, alertas/monitoramento, parâmetros finais e aceite do cliente continuam gates separados. Primeiro cliente permanece **NÃO LIBERADO**.
