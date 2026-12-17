# Rótulos de canal no modo customer · 2026-12-17

## Escopo

Remover da tela de configuração de Canais a afirmação incorreta de que um canal customer é “simulado local” quando a flag de simulação do runtime está desligada.

## Alteração

`CanaisAtendimento` agora distingue os estados usando `me.features.simulatedChannel`: em avaliação informa que o canal de teste não recebe/envia mensagens externas; em customer informa que não há provedor conectado e que envio/recebimento dependem de configurar e homologar uma integração. O badge de cada canal também muda para “Provedor não configurado”. Nenhuma integração ou fluxo de envio foi habilitado.

## Verificação e limites

- Typecheck frontend: passou.
- Build local não foi repetido: o build anterior encontrou `EACCES` em `frontend/node_modules/.vite-temp`, diretório preexistente de `root:root`; CI confirma os builds customer/evaluation.
- Sem captura visual/browser nesta rodada. Mudança focal de texto; não é auditoria de todo conteúdo fictício, comparação integral com mockup, nem prova de provedor configurado ou produção pronta.
- Sem alterações no backend, servidor, EasyPanel ou serviços existentes.
