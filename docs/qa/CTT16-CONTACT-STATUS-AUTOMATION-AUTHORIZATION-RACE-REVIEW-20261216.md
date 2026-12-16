# CTT-16 · revalidação de acesso à configuração de status automático

Data: 2026-12-16  
Escopo: GET/PUT de `/api/settings/contact-status-automation`.

## Resultado

Leitura e escrita agora adquirem o lock compartilhado de acesso e recarregam usuário/perfil/grant (`access.view` ou `access.manage`) dentro da transação. A gravação da configuração também aguarda o lock do scheduler do tenant; uma execução do sweep iniciada com o prazo anterior termina antes da troca de prazo. Auditoria usa o ator revalidado. Nenhum grant ou comportamento de produto foi alterado.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente. CI do código `d436203` passou 5/5 nos runs push `49744913246` e PR `49744921516`; cobertura geral existente não demonstra especificamente a corrida de configuração/revogação. CTT-16 mantém seu rótulo no gap map; scheduler intra-processo/observabilidade/aceite operacional e revisão semântica global permanecem pendentes. Primeiro cliente NÃO LIBERADO; servidor/EasyPanel/DNS/banco/volumes intocados.
