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

## Auditoria visual por tela

Inspeção visual em desktop no navegador interno do Orca (viewport aproximado de 1564 × 882 px). A comparação com `docs/references/DoctorSale_v2.6.1.html` é estrutural: o mockup é mais denso e apresenta fluxos de trabalho preenchidos, enquanto a produção mantém uma linguagem mais simples, com barra lateral estreita, cabeçalho global, fundo cinza claro, cartões brancos e acentos verde-petróleo. Nenhuma imagem com dados de registros foi preservada. Telas com conteúdo potencialmente pessoal foram examinadas com texto mascarado.

| Tela | O que funciona visualmente | O que precisa melhorar |
|---|---|---|
| Conversas & Atendimentos | Três áreas bem separadas para filas, conversa e contexto; filtros em abas distinguíveis. | O painel de contexto continua largo e quase vazio quando nenhuma conversa está selecionada. Dar mais área à lista/conversa e recolher o contexto sem seleção. A mensagem “Simular entrada de canal — Permitido” contradiz `simulatedChannel=false`; remover ou corrigir o indicador Customer. O vazio atual não oferece caminho para configurar canal/fila. |
| Contatos | Busca e filtros são fáceis de localizar e a operação CSV está agrupada. | A área de resultados não tem orientação de primeiro uso; “+ Novo contato” aparece sem tratamento visual de botão e desabilitado. Explicar a indisponibilidade ou habilitar a ação conforme a permissão. Reduzir o peso do bloco de importação/exportação frente à lista. |
| Empresas | Filtros, ordenação e alternância Lista/Cards estão bem identificados. | Em desktop, a lista fica estreita à esquerda, a tabela cria rolagem horizontal e sobra um painel direito quase todo vazio. Usar a largura disponível para a tabela ou começar em Cards e só abrir o painel de cadastro ao selecionar um item. |
| Produtos | Métricas, abas, filtros e CTA principal ficam claros; catálogo vazio é explícito. | Padronizar os emojis das abas com os ícones lineares do menu; considerar uma chamada de primeiro cadastro no estado vazio. A faixa de quatro métricas usa bastante espaço antes da lista. |
| Serviços | Repete a hierarquia visual de Produtos e mantém métricas e CTA específicos. | Mantém o mesmo excesso de espaço da faixa de métricas e estado vazio; a nomenclatura “Vagas baixas” deve ser explicada para serviços, já que parece indicador de estoque. |
| Categorias e Famílias | A ação de nova categoria e a dependência para criar família estão claras. | Grande intervalo vazio entre as ações/seções. Agrupar cada categoria com suas famílias e oferecer estado vazio junto ao conteúdo, em vez de deixar áreas abertas sem contexto. |
| Pagamento e Descontos | Bloco descritivo e ação principal têm hierarquia consistente. | Sem regras cadastradas, ambas as telas viram uma faixa descritiva e um único botão no canto superior; incluir estado vazio e amostra de campos que a regra vai configurar, sem preencher dados fictícios. |
| Simulador de Preços | Formulário simples, campos opcionais e botão de ação destacados. | O campo “Valor Total” vem com `1000`; não há rótulo de exemplo nem explicação. Deixar vazio ou identificar explicitamente como exemplo para não parecer dado real da organização. |
| Listas Inteligentes | Cabeçalho, aviso do provedor, filtros e ação “Nova lista” são fáceis de entender. O aviso esclarece que não há envio. | O painel esquerdo e a área de detalhe vazia deixam a maior parte da tela sem propósito. Usar estado vazio central com próximo passo e reduzir a largura/altura do painel de detalhe até uma lista ser selecionada. |
| Flows | O agrupamento por tipo, modo lista/quadro e filtros é consistente; há explicação quando não há resultados. | “Tag do flow · Sem catálogo” aparece como filtro desativado; transformar isso em aviso acionável ou ocultá-lo até o catálogo existir. O painel de detalhe consome espaço sem seleção. Há muito espaço vertical após o estado vazio. |
| Minhas Tarefas | Formulário, filtros e alternância Cards/Lista/Calendário estão claramente separados. | Resolver a divergência de fuso: o prazo é chamado “local”, mas o vencimento é classificado em UTC. O aviso diz que tarefas por canal, reuniões e tarefas personalizadas não estão disponíveis, embora o seletor ofereça esses tipos. Diferenciar tipos realmente utilizáveis e aproximar o CTA de criação do título. |
| Meus E-mails | A entrada pelo menu está disponível. | A área principal ficou em branco durante a inspeção, sem carregamento persistente, estado vazio ou mensagem de erro compreensível. Precisa apresentar uma caixa de entrada funcional ou um estado explicando que falta conectar uma conta. Nenhuma mensagem foi aberta. |
| Agenda de Serviços | O menu identifica explicitamente a limitação. | O item está marcado “em construção, sem tela funcional” e não há tela para avaliar. Quando existir, precisa distinguir agenda por profissional/unidade, estados de confirmação e bloqueios de horário. |
| Central de Disparos | A tela informa com destaque que não há provedor e que envio externo está bloqueado; as campanhas e o CTA “Nova campanha” ficam visíveis. | A coluna de campanhas ocupa pouco espaço e o detalhe vazio ocupa grande área. Antes de provedor conectado, tornar o bloqueio da criação mais explícito; depois, usar o painel de detalhe para resumo/preview da campanha. |
| Configurações — Sobre a Empresa | Seções em cartões e ordem de preenchimento são fáceis de percorrer; o estado sem unidades/departamentos é claro. | O menu lateral longo exige rolagem; os pontos coloridos não têm legenda de significado, e opções em construção têm contraste muito baixo. Adicionar legenda de status e resumo de pendências no topo. |
| Configurações — Canais | O aviso de ausência de provedor está visível; horário, capacidade, grupos e fornecedores aparecem em blocos separados. | Campo de horário em texto livre é difícil de preencher e validar. Usar editor por dia/intervalo com prévia. “Não há grupos ativos” e os provedores não configurados bloqueiam atendimento, mas não há um roteiro sequencial para concluir a configuração. |
| Configurações — demais seções | O menu sinaliza a ordem e a disponibilidade de cada área. | “Usuários e Acesso” é parcial; Templates e mensagens, Atendimento, Flows, Agendas, Copilot/IA, Integrações e Segurança/Auditoria aparecem desativados/em construção. Contatos & Empresas também é classificado como em construção, embora exista uma tela principal, o que confunde o estado real do produto. |
| Shell global | Barra lateral fixa, ícones consistentes entre telas e cabeçalho com organização, notificações e disponibilidade. | O título do módulo aparece no cabeçalho e novamente como H1 em várias telas. Oferecer rótulos/tooltip nos ícones, melhorar o comportamento responsivo e reduzir a duplicação vertical. O cabeçalho mostra disponibilidade mesmo em páginas sem contexto de atendimento. |

### Prioridade visual sugerida

1. Corrigir mensagens contraditórias e estados vazios que escondem o próximo passo (Atendimento, Contatos, E-mails, Listas e Flows).
2. Tornar bloqueios de produção e pendências de configuração acionáveis, sobretudo canais/grupos e campanhas.
3. Reaproveitar o espaço dos painéis de detalhe enquanto nenhum item estiver selecionado; padronizar CTAs, ícones e títulos.
4. Corrigir a semântica de fuso horário das tarefas e revisar telas desativadas quando as funcionalidades forem entregues.

Esta inspeção foi feita em desktop; responsividade móvel e conteúdo de registros não foram validados.

## Conclusão

A aplicação está alcançável, autentica a sessão presente e as áreas consultadas respondem. Ainda não está **100% pronta para produção operacional**: o próprio produto apresenta módulos e configurações incompletos, e o tenant não tem canais/filas visíveis para atendimento real. Não foi feita alteração em servidor, banco, volumes, cadastros ou deploy.
