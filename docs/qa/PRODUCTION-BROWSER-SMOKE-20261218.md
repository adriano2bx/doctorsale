# Smoke test de produção pelo navegador · 2026-12-18

## Escopo e método

Leitura da aplicação publicada em `https://doctorsale.com.br/` pelo navegador interno do Orca, usando a sessão autenticada que já estava aberta. O objetivo foi conferir autenticação, carregamento do shell/módulos e respostas de leitura. Não foram criados, editados ou excluídos registros, nem enviados e-mails/mensagens. Não foram copiados conteúdos de registros de contatos/clientes para este relatório.

## Resultado

**Smoke técnico básico: aprovado. Prontidão operacional integral: não aprovada.**

- O shell abriu autenticado e permaneceu navegável; a sessão e o perfil organizacional foram reconhecidos.
- Console do navegador sem erros observados.
- As chamadas GET observadas para `api/me`, notificações/lembretes, empresa/unidades/departamentos, conversas, contatos, produtos/configurações de produtos, tags/acesso, flows/configuração retornaram HTTP 200; os bundles JavaScript/CSS das áreas abertas retornaram HTTP 200. Nenhuma resposta 4xx/5xx foi observada no conjunto capturado.
- O endpoint `/api/me` informou `simulatedChannel=false`; não há habilitação do canal simulado neste tenant Customer.
- A fila de entrada mostrou `Nenhuma conversa nesta visão`; o contexto do Master mostrou `Nenhum canal no escopo` e `Nenhuma fila no escopo`. A leitura não comprova configuração ou homologação de provedores externos.
- Contatos, Produtos e Serviços, Flows, Tarefas, Central de Disparos e Configurações abriram. A tela principal de contatos mostrou controles de busca/filtro e operações; nenhum conteúdo de registros foi inspecionado para documentação.
- A seção Configurações reportou: Primeiros passos pendente; Usuários e Acesso parcial; Templates e mensagens em construção; Contatos e Empresas em construção na classificação de Configurações; Flows parcial; Agendas em construção; Copilot/IA, Integrações e Segurança/Auditoria em construção; configuração da Central de Disparos pendente. A seção de provedores externos informa gates pendentes.
- O menu principal identifica Agenda de Serviços como “em construção, sem tela funcional”. A tela de Minhas Tarefas informa que atividades por canal, envio externo, reuniões e tarefas personalizadas ainda não estão disponíveis.
- A tela de Flows carregou, mas o catálogo de tags de Flow aparece indisponível (“Sem catálogo”).

## Limites

Este smoke não exercitou mutações, importação/exportação, autorização com outros perfis, criação de campanhas, envio externo, provedores reais, agenda, restauração de backup, recuperação de desastre, cabeçalhos de segurança, nem homologação de processos com cliente. Não atesta exatidão funcional de cada campo ou regra de negócio. Os resultados comprovam disponibilidade das telas e respostas de leitura capturadas neste navegador e momento, não disponibilidade contínua.

## Conclusão

A aplicação está alcançável, autentica a sessão presente e as áreas consultadas respondem. Ainda não está **100% pronta para produção operacional**: o próprio produto apresenta módulos e configurações incompletos, e o tenant não tem canais/filas visíveis para atendimento real. Não foi feita alteração em servidor, banco, volumes, cadastros ou deploy.
