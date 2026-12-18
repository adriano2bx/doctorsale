# CTT-20/21 · autorização atual em timeline e leituras de atividade

Data: 2026-12-16  
Escopo focal: timeline do contato, catálogo de tipos de atividade e atividades do contato.

## Resultado

As leituras da timeline agora adquirem o lock compartilhado, recarregam perfil/grants/`contact_view` e escopos de conversa antes de consultar atividade, histórico de status, primeiro contato ou mensagens. O endpoint responde 401 para sessão inativa e 403 se `contact.read` foi revogado; descrições/motivos sensíveis e atividades só são consultados quando `contact.sensitive.read` atual permanece concedido. As leituras de catálogo/atividades também revalidam permissões e escopo atuais sob o lock, mantendo a resposta vazia para atividade sem grant sensível conforme comportamento existente.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado nem executado localmente. CI do código `01ecf65` passou 5/5 em push `49747825943` e PR `49747834241`, incluindo regressão Node 22/PostgreSQL; a suíte existente não prova especificamente a interleaving de revogação. Parecer cobre somente estas leituras; revisão global segue incompleta e CTT-20/21 continuam PARCIAIS conforme gap map. Primeiro cliente NÃO LIBERADO; nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes.
