# CTT-16 · atividade realizada reinicia a inatividade · 2026-12-15

## Achado

O sweep de inatividade contava criação do contato, abertura de conversa e mensagens. Não contava atividades de contato realizadas nem atividades programadas depois de marcadas como concluídas. A REC exige que o contato fique Inativo “sem atividade” pelo prazo configurado; a implementação anterior podia classificar como inativo um contato com uma Ligação/Reunião recente registrada.

## Correção proposta no candidato

O cálculo usa `contact_activities.occurred_at` para registros `realized` e `completed_at` para registros `completed`. Atividades apenas `scheduled` não reiniciam o prazo; uma intenção futura não representa interação realizada. Nenhum texto/descrição de atividade é copiado para a auditoria ou logs.

Incluí um teste de integração PostgreSQL com quatro contatos sintéticos: atividade realizada recente (continua Ativo), sem atividade recente (vira Inativo), atividade futura apenas agendada (vira Inativo) e atividade agendada concluída recentemente (continua Ativo). O teste verifica a quantidade exata de transições e remove os registros sintéticos.

## Validação

- Backend TypeScript `tsc --noEmit`: passou localmente.
- `git diff --check`: passou.
- As duas primeiras CI encontraram problemas no fixture (campos CTT-09 obrigatórios ausentes; inferência UUID ambígua no parâmetro `$3`), ambos corrigidos. CI final do commit `042226c`: push `49453544586` e PR `49453545669`, ambos 5/5 jobs; backend PostgreSQL 16 passou 992/992, incluindo o teste novo; frontend, Compose guards e imagem OCI customer também passaram.
- Não há `DATABASE_URL` local configurada para reproduzir localmente.
- Nenhum serviço de produção/EasyPanel ou banco foi acessado.

CTT-16 mantém o rótulo **Validado** já presente na REC. O scheduler intra-processo, alertas/monitoramento, parâmetros finais e aceite do cliente continuam gates separados. Primeiro cliente permanece **NÃO LIBERADO**.
