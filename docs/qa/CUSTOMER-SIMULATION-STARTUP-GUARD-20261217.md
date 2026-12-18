# Customer: bloqueio de canal simulado na configuração de startup

Data: 2026-12-17  
Status: corrigido na branch; CI push e PR aprovados. Sem deploy ou alteração do servidor.

## Achado

`loadAppConfig` impedia `SIMULATED_CHANNEL=1` em `NODE_ENV=production`, mas permitia a combinação `DOCTORSALE_DEPLOYMENT_MODE=customer`, `NODE_ENV=development`, `SIMULATED_CHANNEL=1`. Nesse estado, `/api/me` poderia declarar `features.simulatedChannel=true` e os caminhos locais de mensagens/simulador poderiam ser habilitados apesar do modo customer.

O Compose de produção já usa `NODE_ENV=production` e `SIMULATED_CHANNEL=0`; portanto, não há evidência de que esta combinação estivesse ativa no servidor. A correção torna a invariável independente de NODE_ENV e evita depender só da UI.

## Alteração

- `backend/src/config.ts`: rejeita canal simulado sempre que `deploymentMode` é `customer`; preserva a mensagem de erro existente para produção.
- `backend/test/config.test.ts`: cobre recusa em customer com NODE_ENV development e confirma que evaluation em desenvolvimento continua aceitando o canal de QA.
- `backend/src/app.ts` fornece a flag de configuração em `features`; as rotas de canal simulado dependem dela. O bloqueio central ocorre antes das validações de conexão de banco e do servidor iniciar.

## Verificação

- Node 22.23.4: `backend/test/config.test.ts`, 27/27, zero falhas/skips.
- Typecheck backend com TypeScript instalado no repositório: passou.
- `git diff --check`: passou.
- GitHub Actions para HEAD `670edaa7c5d74a81c32b6ef3b0f72c1c3130a839`: push `50078217890` e PR `50078229412`, ambos com 5/5 jobs aprovados; inclui regressão backend/PostgreSQL e smoke dos headers no proxy.
- Uma execução exploratória do Node 20 do sistema terminou em SIGSEGV antes de iniciar subtestes; Node 20 está fora do `engines` (`>=22`) e não é usada como evidência. Node 22 é a evidência local suportada.

## Limites

Isto fecha somente uma combinação inválida de configuração. Não é uma auditoria completa de conteúdo fictício em todas as rotas/telas nem prova de configuração do serviço publicado. Seeds sintéticos continuam restritos aos fluxos de avaliação/QA conforme as guardas existentes. A validação CI no commit e o read-back após o deploy continuam necessários; primeiro cliente não fica liberado por esta correção.
