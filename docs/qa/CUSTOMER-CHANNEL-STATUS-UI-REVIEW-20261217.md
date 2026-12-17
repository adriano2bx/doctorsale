# Rótulos de canal no modo customer · 2026-12-17

## Escopo

Remover da tela de configuração de Canais e de sua API a afirmação incorreta de que existe um canal “simulado local” quando a aplicação está no modo customer.

## Alteração

`CanaisAtendimento` agora distingue os estados usando `me.features.simulatedChannel`: em avaliação informa que o canal de teste não recebe/envia mensagens externas; em customer informa que não há provedor conectado e que envio/recebimento dependem de configurar e homologar uma integração. O badge de cada canal também muda para “Provedor não configurado”. A API `/api/settings/channels` agora devolve `simulatedChannel: null` em customer e mantém o descritor apenas quando a simulação está habilitada em evaluation. Nenhuma integração ou fluxo de envio foi habilitado.

## Verificação e limites

- Typecheck frontend: passou.
- Typecheck backend: passou. `git diff --check`: passou.
- Regressão PostgreSQL adicionada para confirmar descritor presente em evaluation e nulo em customer; aguarda execução no CI, pois `DATABASE_URL` e `DATABASE_APP_URL` não estão configuradas localmente.
- Build local não foi repetido: o build anterior encontrou `EACCES` em `frontend/node_modules/.vite-temp`, diretório preexistente de `root:root`; CI confirma os builds customer/evaluation.
- Sem captura visual/browser nesta rodada. Mudança focal de texto; não é auditoria de todo conteúdo fictício, comparação integral com mockup, nem prova de provedor configurado ou produção pronta.
- Sem alterações no servidor, EasyPanel ou serviços existentes.
