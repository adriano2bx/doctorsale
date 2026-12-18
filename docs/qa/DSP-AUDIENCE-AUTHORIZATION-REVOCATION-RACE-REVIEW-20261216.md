# LST/DSP · autorização e escopo atuais em audiência e simulação

Data: 2026-12-16  
Escopo focal: prévia agregada de público LST, simulação DSP, lançamento local e listagem paginada de destinatários.

## Resultado

As rotas de audiência agregada e recipientes revalidam grants atuais e `contact_view` sob o lock compartilhado dentro da transação antes de construir as consultas. Simular campanha e lançar a simulação local revalidam os grants existentes e usam o `contact_view` atual ao calcular/gravar o snapshot de candidatos. A implementação continua sem envio de mensagens; campos dos destinatários seguem mascarados conforme contrato. Nenhum grant ou requisito foi alterado.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado nem executado localmente. CI do código `357cd23` passou 5/5 no push `49746083555` e PR `49746091424`, com suíte existente de PostgreSQL; isso não comprova especificamente uma revogação concorrente. Este parecer cobre somente as rotas listadas, não toda a família LST/DSP nem revisão semântica global. `semantic_authorization_reviewed:false`; LST/DSP mantêm estados atuais e não têm envio real homologado. Primeiro cliente NÃO LIBERADO; nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes.
