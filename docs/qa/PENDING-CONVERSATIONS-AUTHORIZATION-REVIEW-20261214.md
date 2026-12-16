# Revisão focal · autorização de conversas Pendentes · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/conv-pending.ts`, helper `visibility()`/`levelSql()` em `backend/src/app.ts`, migration `0054_conv_pending.sql`, testes `backend/test/conv12-pending.test.ts` e contrato `docs/contracts/LOCAL-CONV-PENDING.md`. Não executei testes nesta revisão.

## Resultado

- A lista exige sessão + `conv.view` e aplica tenant (via `withTenant`/RLS), canal, fila, visão do perfil, ocultação por transferência, estado `pendente`, filtros de tipo e filtro “meus”. Pendência privada fica visível só ao responsável original; pública fica submetida ao escopo de canal/fila/visão.
- Criar pendência e retomar exigem `conv.transfer`; a criação exige conversa visível, estado em atendimento e responsável igual ao ator. Retomada valida autorização antes de mutar, bloqueia a linha, revalida status e janela de 24h, e executa atualização/resolução/evento/auditoria na mesma transação. Testes existentes cobrem duas ordens de corrida, um único vencedor, 404 sem vazamento para não autorizado, tenant/canal/visão, janela fechada sem efeitos e ausência da observação em logs/auditoria/timeline.
- Lembretes não expõem contato/conteúdo e são consultados/baixados apenas pelo criador, tenant e estado pendente/tempo elegíveis. A observação é limpa ao resolver, e a migração protege a tabela por RLS e impede exclusão física.
- Não identifiquei bypass de autorização/tenant/ownership neste recorte estático.

## Limites

A revisão não certifica a política global de exposição de dados básicos do contato em conversas, integração de canais ou retomada com template: o comportamento atual bloqueia a retomada quando a janela fecha e não cria mensagem/template. Esses requisitos e demais limitações CONV-12 permanecem no mapa de lacunas. Isto não fecha os demais handlers nem a revisão semântica global (`semantic_authorization_reviewed:false`).

## Revalidação contra revogação concorrente · 2026-12-16

As gravações de criação/retomada da pendência e de baixa do lembrete agora tomam o advisory lock compartilhado dentro da transação, recarregam usuário/perfil/grants e escopos de canal/fila e revalidam `conv.transfer` ou `conv.view`. Criação e retomada constroem `visibility()` com a visão atual antes de ler/bloquear a conversa. Ownership do lembrete pelo criador continua. Sem alteração de grants/requisitos. Revisão estática; nenhum teste específico adicionado/executado localmente; CI da suíte existente não prova a interleaving.
