# Textos de interface para uso Customer

Data: 2026-12-17  
Status: revisão estática; CI aprovado. Sem alteração no servidor.

## Achados e correções

- A dica acessível e o `title` da seção Canais em builds Customer herdavam o texto de avaliação “configuração local simulada”. Agora a dica orienta consultar o estado dos provedores na própria seção, sem afirmar uma conexão ou desconexão estática.
- A nota de estoque dizia que ERP e baixa automática não existiam “neste ambiente local”. Agora informa que ainda não estão disponíveis nesta versão.
- O erro de rede de Flows mencionava “API local”. O texto agora é válido tanto em desenvolvimento quanto em produção.

CI push/PR `50088551993`/`50088565677`: 5/5 jobs cada. As limitações de integração continuam explícitas. Nenhum dado de negócio foi criado ou modificado. Revisão estática; nenhum teste ou build executado localmente.
