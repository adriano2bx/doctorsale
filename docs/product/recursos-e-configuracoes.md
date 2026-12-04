# DoctorSale — Recursos e Configurações da Plataforma

Sistema de vendas e atendimento para clínicas e hospitais, e para empresas B2C e B2B.
Mockup de referência: **DoctorSale** (artifact; antes "Doctorbot Omnichannel").

> **Nome do projeto (2026-11-30):** a partir daqui o projeto chama-se **DoctorSale**.

> Documento vivo. Itens duplicados são consolidados; cada item recebe um ID estável.

## Status do inventário
- **v2.6.1 (2026-12-02) · versão final da documentação**: painel da ligação do PABX no topo, encerramento obrigatório e permissão de atender ligações (CONV-45, CONV-46, MK-131 a MK-136)
- **v2.4.0 (2026-12-02)**: módulo **Configurações** completo (16 passos e Primeiros passos), modelo de permissionamento em 3 camadas e prévia "O que este usuário vê" (MK-121 a MK-130; seções 9 e 11)
- **v2.1.0 (2026-12-01)**: ajustes de tags, Agendar Serviço, requisição, Agenda de Serviços, Flows, menu e chat interno (MK-91 a MK-108); **Copilot e Configurações fechados** (seções 8 e 9)
- **VERSÃO FECHADA 2026-11-30 · v2.0.0 · Business** (ver "Versão fechada · Business e ponto de retomada da Saúde" ao final deste documento)
- Fase atual: **Módulo Conversas e Atendimentos concluído** (CONV-01 a CONV-42)
- Validados: CONV-01 a CONV-42
- Conceitos registrados: ORG-TIPO (Saúde ou Negócios), REQ-SAÚDE (requisição Health)
- Copilot Business **definido** (CPB-01 a CPB-23; REQ-NEGÓCIOS resolvida em CPB-10)
- Mockup atualizado em 2026-11-26 com MK-01 a MK-30 (exceto MK-21, aguardando confirmação)
- Módulo **Contatos & Empresas concluído** (CTT-01 a CTT-27; CTT-25 consolidado)
- Módulo **Produtos e Serviços concluído** (PRD-01 a PRD-12)
- Unidade de negócio fora da primeira versão (só unidade de atendimento na Agenda de Serviços)
- Módulo **Flows concluído** (FLW-01 a FLW-19, mais FLW-20 Minhas agendas em validação; FLW-13, 14, 16 a 19 pela proposta padrão)
- Módulo **Listas Inteligentes concluído** (LST-01 a LST-14)
- Módulo **Central de Disparos concluído** (DSP-01 a DSP-12)
- **Caixa de Correio removida**: e-mail passa a ser atendido na fila **Meus E-mails** (EML-01 a 08 validados)
- Canal e-mail **concluído** (EML-01 a EML-11)
- Em andamento: **Agenda de Serviços · Business** (ajustes de 2026-11-28 aplicados na v1.4.0)
- Mockup **v1.3.0** publicado em 2026-11-28 com MK-45 a MK-56 (Listas, Disparos, E-mail e Agenda de Serviços Business)
- Mockup **v1.4.1** publicado em 2026-11-28 com MK-57 a MK-67 (ajustes do e-mail e da Agenda de Serviços)
- Mockup **v1.5.0** publicado em 2026-11-28 com MK-68 a MK-70 (Listas e porte da empresa)
- Mockup **v1.6.0** publicado em 2026-11-28 com MK-71 a MK-77 (Orçamento Inteligente, Requisição e Copilot Business)
- Mockup **v1.9.2** (Valor Padrão em Produtos e Serviços, MK-90), **v1.9.1** (salvamento automático fixo, sem chave), **v1.9.0** (seletor Saúde/Business nos Detalhes do contato, Preferências Business e salvamento automático, MK-87 a MK-89), **v1.8.1** (conflito de agendas do profissional, MK-86), **v1.8.0** (vários profissionais por agenda e Minhas agendas em Flows, MK-84 e MK-85), **v1.7.2** (busca em Meus E-mails, MK-83) e **v1.7.1** publicados em 2026-11-28 com MK-78 a MK-82 (Copilot Business revisado e Dashboard Business); o mockup abre no modo **Business** (troca em Configurações › Organização) · pendente: MK-21 (confirmar)
- Mockup **v2.3.1** (2026-12-02): decisões das divergências aplicadas (tag do flow, checklist automático, disponibilidade mais rápida/mais vantajosa, % em processos)
- Mockup **v2.3.0** (2026-12-02): bloco de ajustes finais (MK-110 a MK-120): card do Flow, checklist, Minhas Tarefas com Minhas agendas, Copilot Business e cadastro do contato; divergências em aberto na seção 10
- Módulo **Dashboards · Business** definido (DSB-01 a 09)
- Módulo **Orçamento Inteligente e PDF** definido (ORC-01 a 08; ORC-09 sugestão)

---

## 1. Recursos e configurações (por módulo)

### Módulo: Conversas e Atendimentos (CONV)

#### 1.1 Acesso e disponibilidade do agente
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-01 | Logar e deslogar da plataforma | Validado |
| CONV-02 | Agente solicitar pausa | Validado |

#### 1.2 Início e recebimento de conversas
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-03 | Iniciar uma conversa | Validado |
| CONV-04 | Aceitar uma conversa | Validado |
| CONV-05 | Iniciar conversa com contato que já tem atendimento em andamento | Validado |
| CONV-06 | Conversa com contato inativo | Validado |
| CONV-07 | Conversa com agente inativo | Validado |

#### 1.3 Distribuição
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-08 | Distribuição automática | Validado |
| CONV-09 | Distribuir/iniciar conversa de contato com fila preferencial | Validado |
| CONV-10 | Distribuir conversa ou ligação para gerente de contas nomeado | Validado |

#### 1.4 Transferências e encaminhamentos
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-11 | Transferir conversa para um agente ou fila | Validado |
| CONV-12 | Transferir conversa para pendente | Validado |
| CONV-13 | Transferir conversa de canal | Validado |
| CONV-14 | Encaminhar um contato | Validado |
| CONV-15 | Encaminhar uma mensagem | Validado |

#### 1.5 Voz e ligações
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-16 | Iniciar ligação SIP pela plataforma | Validado |
| CONV-17 | Iniciar ligação WhatsApp Call pela plataforma | Validado |
| CONV-18 | Atender ligação vinda da URA na plataforma | Validado |
| CONV-19 | Enviar mensagem por canal de texto durante uma ligação | Validado |
| CONV-45 | **Painel da ligação do PABX** (topo) e identificação do contato ao atender | Aplicado (v2.6.0) |
| CONV-46 | **Encerramento obrigatório** da ligação do PABX: motivo bloqueante, ramal liberado só após preencher | Aplicado (v2.6.0) |

#### 1.6 Mensagens e conteúdos
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-20 | Enviar arquivos, documentos e anexos | Validado |
| CONV-21 | Enviar foto pela plataforma | Validado |
| CONV-22 | Gravar vídeo e áudio pela plataforma | Validado |
| CONV-23 | Enviar card de mídia | Validado |
| CONV-24 | Enviar resposta rápida | Validado |
| CONV-25 | Gerenciar minhas respostas rápidas (criar/editar) | Validado |
| CONV-26 | Responder um item marcado | Validado |
| CONV-27 | Status de leitura e entrega de mensagens | Validado |
| CONV-41 | Enviar e-mail a partir de uma conversa ou ligação | Validado |

#### 1.7 Copilot
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-28 | Acionar o Copilot (consultas, orçamentos, agendamentos e listas inteligentes) | Validado |
| CONV-29 | Enviar respostas do Copilot para o contato | Validado |
| CONV-30 | Buscar novas opções de resposta do Copilot | Validado |
| CONV-42 | Usar respostas do Copilot para novas buscas, ações e validações (agendamento/orçamento) | Validado |
| — | Iniciar Flow pelo Copilot | Ver CONV-34 |

#### 1.8 Flows (automação na conversa)
| ID | Gatilho de início do Flow | Status |
|----|---------------------------|--------|
| CONV-31 | Manualmente | Validado |
| CONV-32 | Pelo motivo de encerramento | Validado |
| CONV-33 | Pela requisição | Validado |
| CONV-34 | Pelo Copilot | Validado |

#### 1.9 Requisições, organização e histórico
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-35 | Criar requisição para uma conversa em andamento | Validado |
| CONV-36 | Taguear uma conversa | Validado |
| CONV-37 | Consultar histórico do contato (timeline e índice de histórico) | Validado |
| CONV-43 | ~~Salvamento automático da requisição~~ · substituído por CONV-44 | Substituído |
| CONV-44 | Requisição com **Editar** e **Salvar** no rodapé, ao lado de Ações; aviso para salvar ao sair da tela | Aplicado (v2.1.0) |

#### 1.10 Encerramento
| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CONV-38 | Encerrar uma conversa | Validado |
| CONV-39 | Encerrar conversa na fila de entrada | Validado |
| CONV-40 | Encerrar conversas em lote em uma fila | Validado |

### Módulo: Contatos & Empresas (CTT)

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CTT-01 | Listar contatos e empresas (alternar Contatos / Empresas) | Validado |
| CTT-02 | Visualizar em lista ou em cards | Validado |
| CTT-03 | Buscar contato (nome, CPF, celular, e-mail) e empresa (nome, razão social, CNPJ) | Validado |
| CTT-04 | Filtrar contatos (convênio, origem, relacionamento, categoria, primeiro contato, status) | Validado |
| CTT-05 | Filtrar empresas (gerente de contas, relacionamento, status) | Validado |
| CTT-06 | Adicionar cadastro de contato | Validado |
| CTT-07 | Adicionar cadastro de empresa | Validado |
| CTT-08 | Card completo do contato: informações gerais | Validado |
| CTT-09 | Qualificação do contato (status, origem, categoria, relacionamento) | Validado |
| CTT-10 | Dados de saúde (convênio, plano, sexo, peso, altura, idade calculada) | Validado |
| CTT-11 | Dados profissionais (atividade, empresa, cargo, contatos corporativos) | Validado |
| CTT-12 | Redes sociais e canais (preenchimento automático, Telegram ativo) | Validado |
| CTT-13 | Foto do contato | Validado |
| CTT-14 | Consentimento de mensagens promocionais (LGPD) | Validado |
| CTT-15 | Tag de primeiro contato | Validado |
| CTT-16 | Status automático (inativo por prazo, reativação ao iniciar conversa) e histórico de status | Validado |
| CTT-17 | Tags do contato | Validado |
| CTT-18 | Gerente de contas e fila preferencial no cadastro | Validado |
| CTT-19 | Flows vinculados ao contato/empresa | Validado |
| CTT-20 | Linha do tempo de conversas e atividades (filtros) | Validado |
| CTT-21 | Incluir atividade realizada ou programada (lembrete ou automação) | Validado |
| CTT-22 | Documentos do contato/empresa (com OCR) | Validado |
| CTT-23 | Card completo da empresa (dados gerais, qualificação, redes, flows, documentos) | Validado |
| CTT-24 | Navegar do contato para o card da empresa e voltar | Validado |
| CTT-25 | Ações rápidas no card: iniciar conversa, ligar, criar Flow | Consolidado em CTT-01 e CTT-08 |
| CTT-26 | Editar e salvar cadastro (modo visualização x edição) | Validado |
| CTT-27 | Ações em lote, importar e exportar contatos | Validado |
| CTT-28 | **Tag Profissional** (tag configurável para qualificar e tipificar o contato profissionalmente): botão Incluir no início do bloco Profissional do card e no cabeçalho do contato em Conversas, cor única roxa | Aplicado (v2.1.0) |
| CTT-29 | **Tags do contato** na Qualificação do card (após Relacionamento) e no cabeçalho em Conversas (**+ Tag Contato**, cor única teal) | Aplicado (v2.1.0) |
| CTT-30 | **Agendar serviço** no card do contato (ao lado de Criar flow): serviço, profissional, preferências e conversa com IA; opções mais rápida e mais vantajosa | Aplicado (v2.1.0) |

### Módulo: Produtos e Serviços (PRD)
Vale para **Negócios** e, de forma complementar, para **Saúde**. Em Saúde, a **tabela de procedimentos** e as regras de negócio da clínica ficam no módulo **Agenda de Serviços**.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| PRD-01 | Listar produtos e serviços (abas Produtos / Serviços) com indicadores (ativos, categorias, estoque baixo, descontinuados) | Validado |
| PRD-02 | Buscar por nome ou SKU e filtrar por categoria, família e status | Validado |
| PRD-03 | Cadastrar e editar produto (SKU, nome, categoria, família, descrição, valor padrão, estoque, foto) | Validado |
| PRD-04 | Cadastrar e editar serviço (valor padrão, vagas ou ilimitado) | Validado |
| PRD-05 | Arquivos do item (fotos, vídeos, manuais técnicos, apresentação comercial) | Validado |
| PRD-06 | Cross-selling (itens sugeridos junto) | Validado |
| PRD-07 | Controle de estoque e vagas, com alerta de estoque baixo | Validado |
| PRD-08 | Descontinuar, reativar e excluir item | Validado |
| PRD-09 | Regras de formas de pagamento (formas, faixa de valor, parcelamento com e sem juros, taxa, parcela mínima, categoria) | Validado |
| PRD-10 | Políticas de desconto (por valor do pedido ou por categoria/família) | Validado |
| PRD-11 | Combinação de descontos (aplicar o maior ou somar) | Validado |
| PRD-12 | Simulador de pedido (testar descontos e formas de pagamento) | Validado |

### Módulo: Flows (FLW)
Oportunidades (funis de vendas), processos e tarefas. A criação de flows a partir da conversa já está em CONV-31 a 34.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| FLW-01 | Tela Flows: abas Oportunidades, Processos e Minhas tarefas; botão Novo flow | Validado |
| FLW-02 | Kanban de oportunidades por funil, com indicadores, escopo Minhas/Global e período | Validado |
| FLW-03 | Card da oportunidade no kanban | Validado |
| FLW-04 | Mover oportunidade de etapa (arrastar ou seletor) | Validado |
| FLW-05 | Kanban de processos por modelo de processo, com indicadores e período | Validado |
| FLW-06 | Avançar etapa e encerrar processo (encerrado, com pendência, cancelado) | Validado |
| FLW-07 | Card completo do flow (cabeçalho, valor, status, responsável, etapa, próxima tarefa, observações) | Validado |
| FLW-08 | Checklist por etapa (itens padrão, responsável ou grupo, prazo, atraso) | Validado |
| FLW-09 | Incluir ou programar atividade no flow (tipos, canal, alerta a usuários/grupos, aprovação, template, texto pela IA, anexos) | Validado |
| FLW-10 | Visualizar, concluir ou aprovar atividade | Validado |
| FLW-11 | Linha do tempo do flow e origem (manual, IA, automação) | Validado |
| FLW-12 | Iniciar conversa a partir do flow | Validado |
| FLW-13 | Editar flow | Validado |
| FLW-14 | Novo flow pelo módulo (oportunidade ou processo) | Validado |
| FLW-15 | Minhas tarefas: filtro Atribuídas, colunas Atrasadas · Hoje · Esta semana · Próxima semana · Mês · Todos, card da tarefa e retorno à lista | Validado |
| FLW-16 | Nova tarefa (inclusive tarefa pessoal) | Validado |
| FLW-17 | Finalizar tarefa com observação e reabrir | Validado |
| FLW-18 | Automações entre flows (ex.: oportunidade ganha inicia processo de onboarding) | Validado |
| FLW-19 | Configurar funis, etapas, modelos de processo, checklists e grupos de usuários | Validado |
| FLW-20 | Minhas agendas: seletor ao lado de Minhas tarefas com os agendamentos do usuário nas agendas em que ele é profissional. Desde a v2.3.0 também em **Minhas Tarefas** (menu) | Em validação (mockup) |
| FLW-21 | Minhas tarefas em três modos de visualização: cards, lista e calendário; também em **Minhas Tarefas** no menu | Aplicado (v2.1.0) |
| FLW-22 | Checklist: modal de conclusão com informações e anexos; item concluído consultável; sem atribuição de usuário; Item Personalizado de Check List pessoal e que não bloqueia a etapa | Em validação (mockup) |
| FLW-23 | Card do Flow: cabeçalho (tipo, Funil:/Processo:, **Evolução:** em oportunidades e processos, tags do flow), Ações em modal; status e conclusão ao lado da etapa; **Previsão de Fechamento / conclusão da etapa** (o campo Cadência ou tarefa atribuída saiu do card) | Aplicado (v2.3.1) |
| FLW-27 | **% de evolução também nos processos**: cada etapa do modelo de processo carrega um percentual definido pelo cliente na configuração (Configurações › Flows); no mockup, padrão proporcional às etapas | Aplicado (v2.3.1) |
| FLW-24 | Checklist da etapa: **Editar** com observações e anexos com data e hora, histórico na linha do tempo ao mudar de etapa | Em validação (mockup) |
| FLW-25 | Card do Flow: **Editar requisição** e **Editar orçamento** | Em validação (mockup) |
| FLW-26 | **Tags do Flow** (etiquetas criadas em Configurações › Flows): incluir e remover no cabeçalho do card; filtro **Tag do Flow** na página principal (oportunidades, processos e tarefas) | Aplicado (v2.3.1) |

### Módulos de apoio (v2.1.0)
| ID | Recurso | Status |
|----|---------|--------|
| CHT-01 | **Chat interno** entre usuários cadastrados (texto, áudio, arquivos, fotos, imagens e vídeos), no menu lateral | Aplicado (v2.1.0) |
| COB-01 | **Central de Cobranças**: página **apenas visual e clicável** (mockup comercial, v2.2.0), com dados fictícios de um sistema externo. **Não é requisitada**, não tem configurações e não se integra ao restante do sistema. Carteira do gerente de contas (Minha carteira / Global), filtros de período, status (em dia, renovar, pendente) e busca avançada, 8 indicadores, lista de contratos (empréstimo de curto prazo em 20 parcelas diárias: R$ 1.000 em 20x de R$ 70 ou R$ 500 em 20x de R$ 35), parcelas com multa e juros e ações por linha (mensagem de cobrança, mensagem de renovação, oferta especial) | Aplicado (v2.2.0) |

### Módulo: Listas Inteligentes (LST)
**Conceito:** as Listas Inteligentes são uma forma inovadora de enviar **orçamentos e propostas** aos clientes: uma landpage personalizada (design próprio) com produtos/serviços, condições, total, botão "Quero esta oferta", PDF e atendimento direto, enviada por link ou botão.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| LST-01 | Listar listas (status, canal, validade, itens, métricas e ações) | Validado |
| LST-02 | Criar e editar lista: dados (nome interno, título da landpage, mensagem, validade) | Validado |
| LST-03 | Itens da oferta: produtos/serviços, % de desconto, condição especial, preço de/por | Validado |
| LST-04 | Cross-selling na landpage (manual e sugerido pelo catálogo) | Validado |
| LST-05 | Público: filtros de contatos e de empresas, com contagem | Validado |
| LST-06 | Canal e envio: WhatsApp, Telegram ou e-mail, prévia, link público e agendamento | Validado |
| LST-07 | Salvar rascunho e disparar (registro na Central de Disparos) | Validado |
| LST-08 | Lista enviada: duplicar em vez de editar | Validado |
| LST-09 | Landpage do cliente (ofertas, quantidades, total, PDF) | Validado |
| LST-10 | Chat da landpage (gerente de contas ou fila) | Validado |
| LST-11 | Pedido "Quero esta oferta" | Validado |
| LST-12 | Métricas e acompanhamento (enviados, acessos, pedidos, ver disparo) | Validado |
| LST-13 | Listas no Copilot (CONV-28) | Validado |
| LST-14 | Design da lista em 4 blocos (Título, Produtos e serviços, Total e botão, Cross-selling) | Validado |
| LST-15 | Forma de pagamento na lista, exibida abaixo do total da oferta | Validado |

### Módulo: Central de Disparos (DSP)
Campanhas de WhatsApp Oficial, Telegram e e-mail, com respostas ligadas a filas, agentes de IA, Flows e Agenda de Serviços.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| DSP-01 | Painel: filtros por canal e período | Validado |
| DSP-02 | Cards de métricas por canal (disparados, entregues, lidas, cliques, falhas, sem resposta, respostas e conversões) | Validado |
| DSP-03 | Tabelas de campanhas ativas e encerradas | Validado |
| DSP-04 | Detalhe da campanha: funil, pausar/retomar, encerrar, duplicar, exportar | Validado |
| DSP-05 | Contatos da campanha: busca, filtro por situação e paginação | Validado |
| DSP-06 | Criar campanha: modelos prontos e rascunhos | Validado |
| DSP-07 | Passo 1 · Canal e campanha (canal, nome, categoria, validade, tipo pontual/recorrente/permanente) | Validado |
| DSP-08 | Passo 2 · Público (plataforma, flows, planilha, integração; exclusões automáticas) | Validado |
| DSP-09 | Passo 3 · Mensagem (templates, e-mail Básico com assinatura ou Avançado em HTML, variáveis, teste, prévia) | Validado |
| DSP-10 | Passo 4 · Respostas e envio (fila ou agente de IA, ações automáticas, agendamento, horário comercial) | Validado |
| DSP-11 | Passo 5 · Revisão, checklist, custo estimado e lançamento | Validado |
| DSP-12 | Campanhas vindas das Listas Inteligentes | Validado |

### Módulo: E-mail na fila "Meus E-mails" (EML)
**Não haverá Caixa de Correio.** O e-mail é tratado como canal de atendimento, numa fila **Meus E-mails** ao lado de Inativos, com comunicação direta e efetiva.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| EML-01 | Fila Meus E-mails: e-mails recebidos na caixa do usuário entram automaticamente, com filtro de lidos e não lidos | Validado |
| EML-12 | Fluxo das contas coletivas (Entrada → Meus E-mails) e das contas individuais (Recebidos até o encerramento) | Validado |
| EML-13 | Botão Novo e-mail: De, Para com contatos, Cc, Cco e cadastro de e-mail não encontrado | Validado |
| EML-14 | Busca por similaridade para evitar contatos duplicados | Validado |
| EML-15 | Busca por texto nos e-mails (ícone ao lado de Tags e Conta) | Validado |
| EML-02 | E-mail do remetente como chave de identificação do contato, exibido em Detalhes do contato | Validado |
| EML-03 | Remetente não cadastrado: perguntar se deseja salvar; se não, fica no histórico | Validado |
| EML-04 | Salvar contato validando dados de contato já existente (sem e-mail) e unificando | Validado |
| EML-05 | Tipo de e-mail Individual (único por contato) ou Coletivo (vários contatos) | Validado |
| EML-06 | Encerrar e-mail com motivo e tag; vai para E-mails encerrados | Validado |
| EML-07 | Filtro para ver E-mails enviados e E-mails encerrados | Validado |
| EML-08 | Tags de e-mail (só no canal e-mail) para taguear e buscar na fila, enviados e encerrados | Validado |
| EML-09 | Responder e compor e-mail dentro da conversa | Validado |
| EML-10 | Anexos, Flows e Copilot no e-mail | Validado |
| EML-11 | Configurações do canal e-mail: contas individuais e coletivas conectadas pela **Zernio** (Google, Microsoft, IMAP); **sem verificação de domínio** (decisão 2026-12-02, seção 9); e-mail em massa na fase 2 | Ajustado (v2.4.0) |

### Módulo: Orçamento Inteligente e Orçamento PDF (ORC)
Cotação/proposta enviada ao contato em **landpage interativa e responsiva** (a maioria abre no celular), na mesma linha das Listas Inteligentes. Configurado em **Configurações › Orçamento Inteligente**.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| ORC-01 | Configurações: logotipo da empresa, validade padrão (nunca editável pelo agente), contato que assina, formas de pagamento, chatbot, notificação de abertura | Validado |
| ORC-02 | Categorias de orçamento, cada uma com título, mensagem de apresentação e design próprios | Validado |
| ORC-03 | Landpage do orçamento: logotipo, título, itens em linhas, total, Quero esta oferta, formas de pagamento, contato que criou, chatbot | Validado |
| ORC-04 | Quero esta oferta: avisa o responsável e leva a oportunidade para Negociação | Validado |
| ORC-05 | Rastreio de visualizações do link (data, hora e dispositivo) | Validado |
| ORC-06 | Onde se envia: botão do Copilot, requisição Business com Ações, card de oportunidade do Flow | Validado |
| ORC-07 | Orçamento em PDF, enviado direto ao contato, com botões clicáveis para o WhatsApp e o chatbot | Validado |
| ORC-08 | Flow automático ao gerar orçamento, no funil da categoria da requisição | Validado |
| ORC-09 | Relatório de orçamentos (enviados, abertos, sem abertura, aprovados, valor) | Sugestão ❓ |

### Módulo: Copilot Business (CPB)
Copilot das organizações de **Negócios** (ORG-TIPO). Mantém o funcionamento geral do Copilot (CONV-28 a 30, 34 e 42: painel ✨, confirmação do que foi identificado, rascunho "só você vê" com fontes, nova opção, botões pós-envio, sugestão espontânea) e troca as ações exclusivas de Saúde (convênios, especialidades, médicos, cobertura) pelas ações abaixo.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| CPB-01 | Consultar catálogo (preço, descrição, condição e arquivos, com envio do material) | Validado |
| CPB-02 | Estoque e vagas (só com posição de estoque ativa, PRD-07) | Validado |
| CPB-03 | ~~Orçamento / Proposta~~ · substituído por CPB-24 (Orçamento Inteligente) e CPB-25 (Orçamento PDF) | Consolidado |
| CPB-04 | Condições de pagamento (simulação de parcelas, PIX com desconto, parcela mínima) | Validado |
| CPB-05 | Comparar produtos (2 ou 3 itens lado a lado, pronto para enviar) | Validado |
| CPB-06 | Sugestões de cross-sell e upsell (catálogo e histórico de compras; só se habilitado) | Validado |
| CPB-07 | Disponibilidade e Agendar pela Agenda de Serviços Business, com cancelar/reagendar | Validado |
| CPB-08 | Resumo do cliente (empresa, gerente, flows abertos, última proposta, pedidos, conversas) | Validado |
| CPB-09 | Próximo passo: sugere e cria tarefa/atividade de follow-up (FLW-09) | Validado |
| CPB-10 | Requisição de oportunidade/pedido (cliente, necessidade, itens, condições, preferência de agenda, documentos), preenchida pela IA; ao salvar, card no Flow (CONV-33) — resolve REQ-NEGÓCIOS | Validado |
| CPB-11 | Indicadores visuais da requisição (sem estoque/descontinuado, desconto acima do teto, pagamento fora da faixa, dados faltantes; pendência financeira via integração) | Validado |
| CPB-12 | Qualificação do lead (perguntas sugeridas; atualiza categoria e relacionamento com confirmação) | Validado |
| CPB-13 | Atualizar o cadastro a partir da conversa (CNPJ, cargo, e-mail, empresa), com busca por similaridade (EML-14) | Validado |
| CPB-14 | Lead quente e risco (intenção de compra e insatisfação, com selo e ação sugerida) | Validado |
| CPB-15 | Tratamento de objeções (preço, prazo, concorrente) pela base de conhecimento, com fontes | Validado |
| CPB-16 | Resumo automático ao assumir, receber transferência ou retomar conversa | Validado |
| CPB-17 | Encerramento assistido (sugere motivo, tag de conversão e observação) | Validado |
| CPB-18 | Pedido de aprovação de desconto acima do teto ao supervisor | Validado |
| CPB-19 | Follow-up de oportunidades paradas (aviso e mensagem de retomada) | Validado |
| CPB-20 | Status do pedido e 2ª via de boleto/nota fiscal via ERP (evolução futura) | Validado (futuro) |
| CPB-21 | Configurações do Copilot Business (ações por perfil, base de conhecimento, tom de voz, permissões, regras proibidas, integrações) | Validado |
| CPB-22 | Regras fixas: nunca envia sem o agente, preços só do catálogo e das políticas, sempre com fonte, uso registrado na linha do tempo | Validado |
| CPB-23 | Métricas do Copilot (uso, respostas sem edição, tempo economizado, conversões assistidas) | Validado |
| CPB-24 | Ação **Orçamento Inteligente**: prepara o orçamento (ORC) com os itens da requisição e cria o Flow automaticamente no funil da categoria da requisição. **Sem requisição aberta (v2.3.0):** identifica as solicitações na conversa, monta a requisição e **pede a validação do agente**; validada, envia o link | Validado (ajuste v2.3.0) |
| CPB-25 | Ação **Orçamento (PDF)**: monta a proposta em PDF (ORC-07) com os itens da requisição e cria o Flow no funil da categoria. Sem requisição aberta, segue a mesma validação do CPB-24 (ver divergência D-05 sobre o texto do envio) | Validado (ajuste v2.3.0) |
| CPB-26 | ~~Ação Fechar pedido~~ · retirada do painel Business em 2026-11-28 (o fechamento segue pelo Flow e pelo Quero esta oferta) | Removido |
| CPB-27 | **Categorias de requisição** (Configurações): Padrão + categorias criadas; cada uma define o funil do Flow e a categoria (design) do Orçamento Inteligente | Validado |
| CPB-28 | Ação **Disponibilidade**: busca horários pelos serviços da requisição. **Com preferências preenchidas:** mostra a opção **mais rápida** e a **mais vantajosa** (primeira dentro das preferências; uma só se coincidirem). **Sem preferências:** sempre o **primeiro horário disponível**. Sem requisição, pergunta o serviço ou a agenda. Resposta na linha do tempo com **Enviar para o cliente**, **Buscar nova opção** e **Finalizar consultas**. Sem IA livre, os botões trazem resultados do banco de dados | Validado (ajuste v2.3.1) |
| CPB-29 | Ação **Agendar** (v2.3.0): o agente marca a opção enviada ao cliente e clica em Agendar; o processo conclui com os **dados do contato**. Se o cadastro estiver incompleto, o Copilot indica os dados a preencher; os **campos obrigatórios de agendamento** são definidos nas configurações de agenda. Notifica o profissional | Validado (ajuste v2.3.0) |
| CPB-31 | **Preferências de agenda** na requisição Business: data preferida, dias da semana, período e profissional | Em validação (mockup) |
| CPB-30 | Ação **Sugestão de oferta**: com base no **histórico do contato**, sugere em texto (até 3 produtos do portfólio) algo **além do que ele está cotando**, para o agente enviar. Se o cliente aceitar, o agente insere os itens na requisição; o envio não cria requisição nem Flow sozinho | Validado (ajuste v2.3.1) |
| CPB-32 | **Lista Inteligente** (v2.3.0): exibe as listas disponíveis; o agente marca uma ou mais e o Copilot envia as marcadas ao contato | Validado (ajuste v2.3.0) |
| CPB-33 | Botão do Copilot no campo de resposta (Business): ícone dentro de botão de fundo branco, do mesmo tamanho do botão de enviar | Validado (ajuste v2.3.0) |

**Pergunte à IA:** busca na base de conhecimento e nos dados e documentos da plataforma, **limitando-se às regras definidas em Configurações** (CPB-21). As consultas de catálogo, estoque, condições de pagamento, comparação, cross-sell e resumo do cliente (CPB-01, 02, 04, 05, 06, 08) passam a ser respondidas por aqui, e não como botões.

**Botões de ação rápida (Business, revisados em 2026-11-28):**
- **Orçamento Inteligente** (CPB-24): monta o orçamento com os itens da requisição e **envia o link**; sem requisição, monta a requisição pela conversa e pede a **validação do agente** antes de enviar. Cria/atualiza o Flow.
- **Orçamento PDF** (CPB-25): mesmo fluxo, enviando o PDF.
- **Disponibilidade** (CPB-28): mais rápida e mais vantajosa quando há preferências; senão, o primeiro horário. Com enviar, buscar nova opção e finalizar consultas. **Agendar** (CPB-29): usa os dados do contato e aponta o que falta.
- **Lista Inteligente** (CPB-32): o agente marca as listas disponíveis e o Copilot envia as marcadas. O envio de listas **não gera Flow** para os contatos impactados (o Flow só nasce se o contato pedir pela landpage — LST-11).
- **Sugestão de oferta** (CPB-30): até 3 produtos pelo histórico de compra, em texto; se o cliente aceitar, o agente insere na requisição.
- **Pergunte à IA:** as respostas vão **somente para a linha do tempo** do agente, nunca direto ao contato (CONV-29).

#### CPB-10 · Requisição Business (detalhe)
- **Identificação:** copiar informações do contato (sim/não); nome, celular, **CPF**, **data de nascimento**, cargo, empresa, e-mail e celular corporativos.
- **Preferências** (CPB-31): botão **Preferências** no cabeçalho da identificação, como na requisição Saúde: **data preferida**, **dias da semana**, **período** (manhã, tarde, noite) e **profissional** (profissionais das agendas ativas ou Sem preferência). As escolhas aparecem como selos abaixo do cabeçalho e serão usadas como filtro na **Disponibilidade** do Copilot (detalhar na revisão do Copilot Business; no mockup ainda não filtram). **Usar sem preferência** limpa tudo.
- **Categoria da requisição** (CPB-27): Padrão ou outra; mostra o funil do Flow e o design do orçamento que serão usados.
- **Produtos e serviços solicitados** (quantidade, descontos por categoria e por valor), **formas de pagamento** (regras PRD-09) e **documentos**.
- **Salvamento automático** (CONV-43, padrão do sistema): sem botões Editar e Salvar; o rodapé fica só com as **Ações**.
- **Rodapé:** **Editar** · **Salvar** · **Ações** (Orçamento Inteligente · Orçamento · Aprovar orçamento). Salva, a requisição fica travada até **Editar**; salvar cria ou atualiza o Flow no funil da categoria. **Aprovar orçamento** registra a aprovação e leva a oportunidade para Negociação.

### Módulo: Dashboards · Business (DSB)
Versão do módulo Dashboards para organizações de **Negócios**. Mantém filtros de período e avançados (fila, canal, agente), **sem filtro de unidade**.

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| DSB-01 | Visão rápida · Atendimento (sem gráfico nos indicadores): total de entradas, TME, TMR, TMA, encerrados, encerrados por inatividade, pendentes, inativos, e-mails recebidos, e-mails finalizados, e-mails em andamento | Validado |
| DSB-02 | Visão rápida · Conversão: novos leads (novos contatos), agendamentos realizados, oportunidades criadas, fechadas e perdidas (unidades), receita prevista gerada e receita fechada (R$) | Validado |
| DSB-03 | Visão rápida · Evolutivas: atendimento por hora (entradas × atendidos), encerramentos por hora (entradas × encerramentos), oportunidades geradas e fechadas por dia, mês e período | Validado |
| DSB-04 | Atendimento: ranking de agentes, motivos de encerramento, tags de conversão dos motivos e atendimentos por fila de entrada — 10 primeiros + **Ver todos** (popup) | Validado |
| DSB-05 | Vendas · indicadores: oportunidades geradas, fechadas, perdidas; receita fechada e gerada; conversão de oportunidades de Listas Inteligentes; receita gerada por Lista Inteligente | Validado |
| DSB-06 | Vendas · ranking de fechamentos por agente (10 primeiros + Ver todos), com valor total fechado | Validado |
| DSB-07 | Vendas · funil por **quantidade** de oportunidades, todos os funis, faixas de 10% até 100%, legenda com total perdido e cancelado | Validado |
| DSB-08 | Vendas · funil por **valor (R$)** negociado, faixas de 10%, legenda com perdido e cancelado | Validado |
| DSB-09 | Conversas · **origem da conversa**: ativa (iniciada pelo agente), orgânica (cliente), resposta de Lista Inteligente, resposta de automação (confirmações, lembretes, notificações), resposta de campanha | Validado |

#### Regras de cálculo (proposta)
- **Funil por faixas de 10%:** cada oportunidade usa o **% de evolução da etapa** do seu funil (FLW-04). A faixa X% soma as oportunidades **em andamento ou ganhas** com evolução **≥ X%**; 10% é o topo (todas) e 100% são as ganhas. Perdidas e canceladas ficam fora do funil e aparecem na legenda.
- **Novos leads:** contatos cujo primeiro contato (CTT-15) ocorreu no período.
- **Origem da conversa:** gravada na abertura do protocolo; resposta a disparo da Central de Disparos = campanha; resposta a confirmação/lembrete/notificação = automação; resposta ao link/botão de lista = Lista Inteligente.
- Indicadores comparam com o **período anterior** de mesmo tamanho.

### Módulo: Agenda de Serviços (AGD) — modelo Business (em construção)
**Premissas:** o agendamento ocorre **prioritariamente em Conversas e Atendimentos** (requisição via Copilot ou pergunta direta ao Copilot). O **módulo Agenda de Serviços tem foco no gestor e nos supervisores** e o acesso é por **permissionamento**; nele as mesmas ações podem ser feitas e há **Relatórios** (a IA de Agendamento do módulo foi retirada). Dois modelos: **Business** (em construção) e **Health** (a definir).

| ID | Recurso / processo | Status |
|----|--------------------|--------|
| AGD-01 | Página central: filtros do painel, painel geral, filtros dos cards, cards das agendas e botão Relatórios | Em validação (mockup) |
| AGD-02 | Painel geral: agendas ativas, ocupado, **confirmados** (botão de visualizar com o detalhamento), livre, agendamentos do dia, ocupação futura, ocupação histórica (12 meses), receita prevista | Em validação (mockup) |
| AGD-03 | Card da agenda: nome, profissional, tipo, local, disponíveis, ocupadas, serviços disponíveis e ações (por permissão) | Em validação (mockup) |
| AGD-04 | ~~IA de Agendamento~~ · **retirada**; substituída por **Relatórios** (AGD-11) | Removido |
| AGD-05 | Visualizar agenda: dia, semana, mês (livres/ocupados por dia), data específica, setas | Em validação (mockup) |
| AGD-06 | Ações na visualização: agendar, confirmar, cancelar, transferir/reagendar, bloquear horário, bloquear agenda, cancelar em lote, pausar, encerrar | Em validação (mockup) |
| AGD-07 | Criar/configurar agenda: nome, **um ou mais profissionais**, gestores, tipo, local, serviços, grade de horários, encaixes, prioridade de serviço, vigência, publicar | Em validação (mockup) |
| AGD-08 | Confirmação e Lembretes (confirmação por WhatsApp e lembretes por WhatsApp, Telegram e e-mail) | Em validação (mockup) |
| AGD-09 | Fila Confirmações e Lembretes (respostas Reagendar/Cancelar) | Em validação (mockup) |
| AGD-10 | Notificações ao profissional da agenda (novo agendamento, vigência e demais alertas) | Em validação (mockup) |
| AGD-11 | Relatórios: ocupação, previsão de receita, histórico de ocupação e confirmações | Em validação (mockup) |
| AGD-12 | Acesso ao módulo por permissionamento (gestores e supervisores) | Em validação (mockup) |
| AGD-13 | Agenda com vários profissionais: no agendamento escolhe-se o profissional; cada horário fica com um único profissional | Em validação (mockup) |
| AGD-14 | Validação de conflito ao criar/configurar agenda: o mesmo profissional não pode estar em agendas diferentes no mesmo horário | Em validação (mockup) |

---

## 2. Detalhamento validado

### CONV-01 · Logar e deslogar da plataforma
- **Login:** e-mail e senha (2FA opcional). No login o agente **informa o ramal** em que vai se logar; o ramal SIP é registrado nesse momento. Agente entra como **Disponível**.
- **Logout:** com conversas abertas, a plataforma pergunta o destino: manter com o agente, devolver à fila ou enviar para pendentes.
- Login/logout (com ramal) ficam registrados para relatórios de jornada.

### CONV-02 · Agente solicitar pausa
- Seletor de status ao lado do nome do agente: **Disponível / Pausa**, com motivo (almoço, intervalo, treinamento, feedback…).
- Em pausa: cronômetro visível; não recebe novas distribuições; continua atendendo as conversas que já são dele.
- Supervisor configura motivos, tempo máximo por motivo e se a pausa exige aprovação.

### CONV-03 · Iniciar uma conversa
Três pontos de entrada:
1. **Durante uma ligação:** o agente clica em **+** e inicia uma conversa pelo canal escolhido.
2. **Detalhes do contato / cabeçalho da conversa:** botão de iniciar conversa com o contato aberto.
3. **Contato fora de fila:** botão **Iniciar** ao lado do botão de busca em **Filas de atendimento** (MK-02). O agente escolhe:
   - **Ligação:** tipo (SIP ou WhatsApp Call) → buscar ou cadastrar contato → se WhatsApp Call, envia **template de autorização** e aguarda a autorização → dispara a ligação.
   - **Conversa:** buscar contato ou cadastrar novo (**nome e celular obrigatórios**) → canal → template → fila → aguarda o retorno do contato ou segue com a conversa.

Regra de janela (WhatsApp e canais com janela):
- **Janela de 24h aberta:** mensagem livre.
- **Janela fechada:** escolher **template** e **fila**, e **aguardar o consentimento/resposta** do contato para continuar com mensagens livres.

Ao iniciar: novo protocolo, conversa em **Minhas Conversas**, registro "Conversa iniciada por…".

### CONV-04 · Aceitar uma conversa
- Vale para filas **não distribuídas** (ver CONV-08): a conversa chega na aba **Entrada** e **só é aceita pelo botão verde ✓**. Responder direto **não** aceita a conversa (campo de resposta bloqueado até o aceite).
- Ao aceitar: atribuída ao agente, vai para **Minhas Conversas**, zera não lidas, aceite registrado no histórico de transferências.
- O mesmo botão vale para **Assumir** (conversa com a IA) e **Retomar** (pendente).

### CONV-05 · Iniciar conversa com contato que já tem atendimento em andamento
- Ao tentar iniciar, aviso: "Este contato já está em atendimento com [agente] na fila [X]".
- Opções: **abrir a conversa existente**, **solicitar transferência** ou **assumir** (assumir apenas com permissão de supervisor).
- Nunca há dois protocolos abertos em paralelo para o mesmo contato.
- Na aba Histórico, protocolo "Aberto" mostra **Assumir** (de outro agente) ou **Transferir** (meu).

### CONV-06 · Conversa com contato inativo
- **Conversa inativa:** durante um atendimento, se o contato para de responder, após o prazo definido em Configurações a conversa vai para a aba **Inativos**.
- **Retorno do contato:** quando o contato responde, a conversa **volta automaticamente para o agente**; se o agente estiver offline, **retorna para a fila de entrada**.
- **Régua de provocação:** em Inativos o contato pode receber **mensagens pré-configuradas em intervalos definidos**. Evolução futura: régua gerenciada por um **agente de IA**.
- **Contato inativo (cadastro):** sem atividade pelo prazo de Configurações (ex.: 30 dias) → status Inativo; volta a **Ativo automaticamente** quando inicia uma conversa; mudança registrada no histórico de status.

### CONV-07 · Conversa com agente inativo
- Agente sem responder por X minutos, ou deslogado/pausado/offline → alerta ao supervisor.
- Após tempo limite configurável, as conversas voltam para a fila de origem e são redistribuídas.
- **Pendências do agente** continuam com ele; **pendências públicas** ficam liberadas para a fila.

### CONV-08 · Distribuição automática
- **Sem aceite:** na distribuição automática o agente **não aceita nem recusa** — a conversa cai direto em **Minhas Conversas**.
- **Quem recebe:** apenas agentes **Disponíveis** que pertencem a um **grupo habilitado para distribuição** e têm acesso à fila e ao canal.
- **O que é distribuído:** cada **fila** e cada **canal** é configurado como distribuído ou não. Filas/canais não distribuídos usam a aba Entrada + aceite manual (CONV-04).
- **Critério:** menor número de conversas abertas (respeitando o limite de simultâneas do agente); empate → quem está há mais tempo sem receber.
- **Prioridade:** conversas que batem regras de prioridade (ex.: tag IA + urgência, contato VIP) furam a fila.
- **Sem agente disponível:** a conversa aguarda na fila.

### CONV-09 · Fila preferencial
- Campo **Fila preferencial** na aba **Informações** (Detalhes do contato) e no **card completo** do contato.
- **Receptivo:** quando o contato entra em contato, **não passa por bot nem IA** — vai direto para a fila preferencial.
- **Sem agentes disponíveis:** a conversa **fica aguardando na mesma fila**, sem nenhuma mudança automática.
- **Ativo:** ao iniciar conversa, a fila preferencial vem pré-selecionada.
- **Futuro:** após um tempo de espera configurável, uma IA pode iniciar o atendimento.

### CONV-10 · Gerente de contas nomeado (conta nomeada)
- Ligação ou conversa de conta nomeada é **sempre direcionada ao gerente de contas**, direto, **sem bot ou IA**.
- **Conta nomeada tem precedência sobre fila preferencial:** se o contato tem as duas, a conversa vai para o **gerente de contas**.
- **Conversa — gerente:**
  - **Offline:** vai para o **supervisor/administrador** ou para a **fila** (definido em configuração).
  - **Em pausa ou ocupado:** o contato recebe uma **mensagem configurável** e a conversa vai para **Minhas Conversas** do gerente.
- **Ligação:** toca primeiro no ramal do gerente; se ele não atender, toca na fila. Chamada **abandonada ou não atendida** gera aviso ao gerente na **Central de Alertas e Notificações** (sino).
- **Atribuição protegida:** agente que atende uma conta nomeada de outro gerente **não pode alterar** o gerente de contas, **exceto se tiver permissão** para isso (definido no permissionamento).
- Cards de Flow criados para conta nomeada têm sempre o **gerente de contas como responsável** (ver CONV-31).

### CONV-11 · Transferir conversa para um agente ou fila
- Botão **Transferir** (⇄) no cabeçalho → modal com destino **Agente / Fila / Canal** + observação opcional.
- **Agente:** lista mostra o status de cada agente (disponível, pausa, offline). A conversa vai direto para **Minhas Conversas** do destino, que é notificado no sino.
- **Fila:** se a fila é distribuída, segue a distribuição automática; se não, aguarda na Entrada.
- Observação visível para quem recebe; tudo vai para o **Histórico de transferências**.
- Só aparecem destinos com acesso ao canal da conversa. Conta nomeada: transferir não muda o gerente de contas.

### CONV-12 · Transferir conversa para pendente
- Botão **Enviar para pendentes** (🏳) → "A pendência é de quem?": **Do agente** (só ele retoma) ou **Pública** (qualquer agente da fila retoma) + observação.
- Campo opcional **Lembrar em** (data/hora) que gera alerta no sino.
- Aba **Pendentes** com filtro Todas / Do agente / Públicas e escopo Todos / Meus.
- Retomada pelo **✓ verde**. Se a janela de 24h fechou, a retomada exige template.

### CONV-13 · Transferir conversa de canal
- No modal de transferência, opção **Canal**: outro canal do contato (ex.: WhatsApp Recepção → WhatsApp Convênios, ou WhatsApp → e-mail).
- Mantém o **mesmo protocolo** e o histórico na timeline; registro "Canal alterado de X para Y".
- Só lista canais em que o contato tem identificador. Se o canal de destino exige janela e ela está fechada, envia template.

### CONV-14 · Encaminhar um contato
- **+ → Enviar contato** → busca na base de Contatos e envia o **card do contato** (nome e telefone) na conversa; quem recebe pode salvar.

### CONV-15 · Encaminhar uma mensagem
- Ao passar o mouse na mensagem → ícone **Encaminhar** → escolher uma ou mais conversas abertas.
- A mensagem chega marcada como **"Encaminhada"**, com mídia/anexo preservados; respeita a regra de janela de 24h do destino.

### CONV-16 · Ligação SIP
- **Início:** botão **Ligar** no cabeçalho da conversa, botão **Iniciar → Ligação** em Filas (MK-02), botão **Ligar** nos **cards dos Flows** e no **card completo do contato** (MK-11). Disca pelo **ramal logado** (CONV-01); o agente escolhe o número (celular, fixo, corporativo).
- **Barra de chamada:** cronômetro, mudo, espera, teclado (DTMF), transferir (agente, ramal ou fila), **+** (CONV-19) e encerrar.
- **Gravação:** conforme configuração, com aviso ao contato.
- **Ao encerrar:** abre a **tela de motivo de encerramento**, a mesma usada em todos os canais (ver CONV-38). Registro na timeline com duração, agente e gravação.
- **Protocolo:** ligação e mensagens trocadas durante ela ficam no **mesmo protocolo**.

### CONV-17 · Ligação WhatsApp Call
- Só para contatos com WhatsApp. Se o contato já autorizou ligações, liga direto; se não, envia o **template de autorização** e aguarda a resposta (status "Aguardando autorização").
- Mesmos pontos de início, barra de chamada e registro da ligação SIP.
- **Ao encerrar:** mesma **tela de motivo de encerramento** padrão.

### CONV-18 · Atender ligação vinda da URA
- Ligação entra → URA → opção escolhida define a fila → toca nos agentes disponíveis da fila (ou no gerente de contas, CONV-10).
- **Tela de atendimento:** a ligação atendida abre em **Conversas e Atendimentos**, com a **barra de chamada** no topo da conversa.
- **Identificação do contato:** a plataforma busca o contato pelo número e, se registrado, exibe em **Detalhes do contato**. A busca também pode usar **dados informados na ligação** (CPF, celular). Número desconhecido → pré-cadastro com o telefone.
- **Triagem de voz (agente de voz/IA):** durante a triagem, dados do cadastro podem ser coletados para montar a **requisição**. O agente de voz pode **disparar uma mensagem/template de WhatsApp** para o contato que está ligando, pedindo um documento (ex.: pedido médico). O documento recebido é analisado (OCR) e inserido na requisição (ex.: nos procedimentos). O agente humano recebe a ligação já com a requisição pré-preenchida.
- Não atendida → próximo agente/fila. Abandonada → registro e alerta no sino.
- **Ao encerrar:** tela de motivo de encerramento padrão.

### CONV-19 · Enviar mensagem por canal de texto durante uma ligação
- **+** na barra de chamada (MK-06) → escolher canal → regra de janela da CONV-03 (mensagem livre ou template).
- A mensagem entra no **mesmo protocolo** da ligação. Uso típico: preparo de exame, endereço, link de pagamento, pedir foto do pedido médico.

### CONV-45 · Painel da ligação do PABX e identificação do contato (v2.6.0)
**Escopo:** vale **somente** para ligações recebidas pelo **PABX integrado**. Ligações iniciadas pelo agente (SIP ou WhatsApp Call) seguem a barra de chamada da CONV-16/17.

**Painel da ligação** (substitui o indicador "Servidor de produção ativo", que foi **retirado** da barra superior). Fica sempre no topo, visível em qualquer módulo. **Sem ligação** mostra o estado ocioso ("Ramal 1042 · Aguardando ligação · PABX"); **em ligação** mostra os elementos abaixo. No mockup, o botão **Simular ligação** do estado ocioso dispara três cenários de ligação recebida (na plataforma real a ligação chega do PABX). Visual limpo, com borda e faixa na cor da marca, sem cores de alerta:
- **Número de entrada (bina)** e **canal de entrada** (PABX · Central e ramal);
- **Tempo da ligação** (cronômetro);
- **Sintetizador animado**: barras em movimento que dão a sensação de voz em curso (não processa nem reproduz voz); congelam quando a ligação termina;
- **Teclado**: abre um teclado numérico para **enviar tons (DTMF)** ou **fazer uma ligação de consulta** (número ou ramal) sem encerrar o atendimento;
- **Transferir**: mesma tela da CONV-11 (agente, fila ou canal), com observação;
- **Desligar**: botão vermelho, o único elemento de cor forte.

**Ao atender:** a plataforma posiciona o agente em **Conversas e Atendimentos**, abre a conversa da ligação e mostra o contato em **Detalhes do contato** (aba Informações). A ligação e as mensagens trocadas nela ficam no mesmo protocolo (CONV-16, CONV-19).

**Identificação do contato** (chaves, nesta ordem):
1. **Telefone ou celular** (número de origem, bina);
2. **CPF** informado ao agente de voz;
3. **Nome** informado ao agente de voz (só vincula sozinho se houver um único contato com o nome; havendo mais de um, trata como não identificado).
O registro da conversa informa por qual chave o contato foi identificado.

**Contato não identificado** (nenhuma chave encontrou cadastro):
- A plataforma **cria um novo contato** com o número de origem e os dados coletados pelo agente de voz (nome e CPF, quando houver): origem Prospecção, relacionamento Cliente Potencial, categoria Contato Frio, 1º contato, gerente de contas = quem atendeu; o histórico registra a criação pela ligação do PABX;
- Aparece um aviso na conversa com duas opções ao agente:
  - **Seguir com o novo contato**: mantém o cadastro criado;
  - **Buscar contato cadastrado**: pesquisa por telefone, celular, nome ou CPF e **Vincular**; a ligação passa ao contato escolhido e o **cadastro provisório é descartado**; o vínculo fica registrado no protocolo.
- A busca só retorna o que o usuário pode ver (PRM-R4/R10).

**Configuração:** Configurações › Canais › Voz e chatbot web › **PABX integrado**: liga o painel, abertura automática de Detalhes do contato, cada chave de identificação, criação de novo contato e busca para vincular. Integração com o PABX (SIP) em Configurações › Integrações.

**Permissão:** **Atender ligações do PABX** (conv.pabx), no grupo Conversas e atendimento do catálogo (seção 11.4). Está nos perfis Master, Administrador, Gerente, Supervisor e Agente; não está em Agente (consulta), Profissional de agenda nem Analista. Sem a permissão, o usuário não recebe nem atende ligações do PABX.

### CONV-46 · Encerramento obrigatório da ligação do PABX (v2.6.0)
- A ligação termina por **dois caminhos**: o **agente** clica em Desligar ou o **contato** desliga. Nos dois casos o painel congela (tempo final e sintetizador parado, faixa vermelha, texto "Encerrada · preencha o motivo") e abre imediatamente o modal **Motivo de encerramento da ligação** (tela padrão da CONV-38, com motivos válidos para o canal de voz).
- O modal é **obrigatório e não pode ser fechado**: não há Cancelar, e clicar fora ou Esc não fecham. O agente só sai preenchendo o **motivo** (tag de conversão e observação são opcionais). Sem motivo, o botão **Encerrar e liberar o ramal** avisa e não conclui.
- **Ramal ocupado até o fim:** enquanto a ligação estiver aberta ou o motivo pendente, o agente **não recebe outra ligação nem faz outra** no ramal e não executa nenhuma outra operação (o modal cobre a plataforma). Tentativas mostram o aviso "Preencha o motivo de encerramento para liberar o ramal".
- Ao confirmar: protocolo encerrado (registro "Atendimento encerrado por… · Motivo… · Conversão…" e resposta rápida do motivo, se houver), painel some, ramal liberado e a próxima conversa da fila é aberta.
- Ligação da URA e demais ligações iniciadas pelo agente mantêm o encerramento da CONV-16/17/38, sem a trava de ramal.

### CONV-20 · Enviar arquivos, documentos e anexos
- Clipe 📎 → **Documento**, **Foto ou vídeo** ou **Orientações de preparo** (biblioteca de PDFs da empresa).
- Pré-visualização antes do envio, com legenda opcional. Formatos e tamanhos validados conforme o limite de cada canal.
- Arquivos recebidos podem ser **arrastados para a requisição** (OCR). Todo arquivo enviado/recebido aparece em **Arquivos e documentos** do contato.

### CONV-21 · Enviar foto
- Pelo clipe (arquivo do computador) ou pela câmera 📷 (captura pela webcam). Pré-visualização e legenda antes de enviar.

### CONV-22 · Gravar vídeo e áudio
- **Áudio:** microfone 🎙 → gravação com cronômetro, pausar, cancelar e ouvir antes de enviar. Chega ao contato como áudio nativo do canal.
- **Vídeo:** câmera 📷 → gravação pela webcam, com limite de duração por canal e pré-visualização.

### CONV-23 · Enviar card de mídia
- **+ → Cards de mídia**: biblioteca de cards prontos (imagem, título, texto e botão/link). Ex.: catálogo de serviços, endereço e mapa, preparo de exame, tabela de preços.
- Cards cadastrados em Configurações. No WhatsApp vão como mensagem interativa; nos outros canais, como imagem + texto.

### CONV-24 · Enviar resposta rápida
- Raio ⚡ → lista de respostas da empresa (filtradas pela fila), com busca. Atalho: digitar **/** no campo de mensagem.
- A resposta é **inserida no campo** para o agente revisar antes de enviar. Aceita variáveis ({nome}, {protocolo}).

### CONV-25 · Gerenciar minhas respostas rápidas
- Marcador 🔖 → lista pessoal + **Criar resposta**, editar e excluir. Só o agente vê.
- Proposta: supervisor pode promover uma resposta pessoal para resposta da empresa.

### CONV-26 · Responder um item marcado
- No WhatsApp (e canais que suportam), **contato ou agente** podem responder marcando uma mensagem anterior da conversa.
- **Agente:** passa o mouse na mensagem → **Responder** → a mensagem aparece citada acima do campo ("Respondendo: …") e chega ao contato como resposta àquela mensagem.
- **Contato:** quando o contato marca uma mensagem, a plataforma exibe a citação no balão recebido, para o agente saber a que ele se refere.
- Exemplo: o agente pediu nome, CPF e altura; o contato marcou "CPF" e perguntou se é o CPF do paciente.

### CONV-27 · Status de leitura e entrega
- ✓ enviada · ✓✓ entregue · ✓✓ azul lida · ⚠ falha com **Reenviar**. Ao passar o mouse, horário de cada status.
- Canais sem confirmação de leitura mostram só "enviada".

### CONV-41 · Enviar e-mail a partir de uma conversa ou ligação
- **Onde:** Detalhes do contato → **+** → **Enviar e-mail** (junto de Iniciar conversa, Tarefa/Flow e Incluir requisição). Disponível em conversa de qualquer canal e durante ligação.
- **Composer:** De (caixa compartilhada da fila ou e-mail do agente), Para (e-mail do contato pré-preenchido, escolhendo pessoal ou corporativo), Cc, Assunto, corpo com Copilot, anexos (inclusive arquivos já trocados na conversa) e assinatura.
- **Registro:** o e-mail entra no **protocolo em andamento** e na linha do tempo do contato; não abre novo atendimento. Respostas chegam na fila **Meus E-mails** vinculadas ao contato (EML-01).

### CONV-28 · Acionar o Copilot (consultas, orçamentos, agendamentos e listas inteligentes)
- **Objetivo:** abreviar, auxiliar, acelerar e automatizar ao máximo o trabalho do agente humano.
- **Onde:** botão ✨ **Copilot** no campo de mensagem → painel flutuante com **Pergunte à IA** e botões de ação rápida.
- **O Copilot identifica se a conversa tem requisição e ajusta as opções:**
  - **Sem requisição (consultas rápidas):** o Copilot procura na conversa a informação necessária (convênio, especialidade, médico, procedimento…) e já traz para o agente; se não encontrar, abre um campo para o agente informar a variável.
  - **Com requisição:** o Copilot usa os dados da requisição para estruturar as pesquisas e montar as respostas para o agente e as mensagens para o cliente.
- **Tela de confirmação:** antes de responder, o Copilot mostra o que identificou (ex.: "Convênio: Unimed Nacional · Unifácil") para o agente **confirmar ou editar**.
- **Botões de ação rápida:**
  - **Pergunte à IA:** pergunta livre à base de conhecimento.
  - **Convênios atendidos:** busca na conversa a referência do convênio/plano, valida com o agente (editável) e monta a resposta pronta para enviar ao paciente.
  - **Especialidades atendidas:** mesmo fluxo dos convênios.
  - **Médicos atendidos:** mesmo fluxo dos convênios.
  - **Disponibilidade:** identifica (ou pergunta ao agente) se a busca é por **médico, especialidade ou procedimento** e traz os horários.
  - **Orçamento:** procura na conversa o que o contato deseja orçar (produto, serviço ou procedimento) ou o agente informa; monta itens, valores, formas de pagamento e o **PDF do orçamento**, e oferece criar card no Flow.
  - **Agendar** (habilitado nas configurações do Copilot — alguns clientes não agendam pela plataforma): parte de uma disponibilidade informada e aprovada; coleta os dados cadastrais, valida coberturas e conclui o agendamento.
  - **Cobertura de procedimentos:** valida procedimentos x convênio/plano.
  - **Cancelar agendamento:** busca as agendas do paciente e exibe para o agente cancelar.
  - **Reagendar:** busca as agendas do paciente e exibe para o agente reagendar.
  - **Lista inteligente:** sugere uma lista ativa compatível com o perfil do contato (ou monta com os itens da requisição) e prepara a mensagem com o link da landpage.
- **Sugestão espontânea** ("Copilot sugere") acima do campo, com **Usar resposta** ou dispensar.

### CONV-29 · Enviar respostas do Copilot para o contato
- A resposta aparece na conversa como **rascunho tracejado "só você vê"**, com o rótulo da ação e as **fontes** consultadas.
- Botões: **Descartar**, **Editar** (leva o texto para o campo de mensagem) e **Enviar ao cliente** (envia como mensagem do agente, com o anexo, ex.: PDF do orçamento).
- Nada é enviado ao contato sem a ação do agente.
- **Pergunte à IA (Business, v2.3.0):** a resposta é **publicada só na linha do tempo** para o agente, sem botão de envio e **nunca vai direto ao contato**. Quem quiser usar o texto copia ou refaz a mensagem no campo de resposta.

### CONV-30 · Buscar novas opções de resposta do Copilot
- No rascunho, botão **Nova opção** gera outra versão; navegação ‹ 1/3 › entre as versões.
- Ajustes rápidos: **mais curta**, **mais formal**, **mais empática**, e campo para instruir ("inclua o endereço").

### CONV-42 · Usar respostas do Copilot para novas buscas, ações e validações
- **Toda mensagem enviada por intermédio da IA mantém na timeline, visíveis só para o agente, os botões de ação** — **Nova busca**, **Agendar** e **Confirmar** — além dos atalhos do tipo da resposta. O contato vê apenas o texto.
- Ações por tipo de resposta:
  - **Disponibilidade:** clicar em um horário reserva a vaga (reserva temporária) e segue para **Agendar**.
  - **Agendar → Confirmar (validar agendamento):** confirma na Agenda de Serviços, grava na requisição, prepara a confirmação para o contato e registra "Validado por [agente]".
  - **Orçamento → Confirmar (validar orçamento):** confere preços, regras e cobertura; marca o orçamento como enviado/aprovado e atualiza o card do Flow.
  - **Cobertura / Convênios / Especialidades / Médicos:** atalhos como "Orçar itens não cobertos (particular)" e "Ver disponibilidade".
- **Nova busca / Continuar a partir desta resposta:** usa a resposta como contexto para nova pergunta (ex.: "e se for na Unidade Sul?", "e no plano Amil 500?").
- Quando o contato aceita na conversa ("pode agendar", "aprovado"), o Copilot sugere **Confirmar**. A validação é sempre do agente.

### CONV-31 · Iniciar um Flow manualmente
- **Onde:** botão **Criar Flow** no cabeçalho da conversa, **+ → Tarefa/Flow** em Detalhes do contato, ou **+ Flow** na aba Flows.
- **Modal:** Tipo (**Oportunidade** ou **Processo**), Funil, Título (sugerido: tag da IA + nome do contato), Etapa, Valor previsto, Responsável e data prevista.
- **Responsável:** em conta nomeada, **sempre o gerente de contas**, mesmo quando outro agente cria o card; o histórico do card registra **"Criado por [agente]"**. Sem conta nomeada, o responsável padrão é o agente.
- O card fica vinculado ao **contato**, à **empresa** e ao **protocolo**; registro "Flow criado no funil X" na conversa; aparece na aba **Flows** do contato e no módulo Flows.
- **Duplicidade:** se o contato já tem card aberto no mesmo funil, a plataforma avisa e oferece abrir o card existente.

### CONV-32 · Iniciar um Flow pelo motivo de encerramento
- Cada **motivo de encerramento** pode ter uma regra configurada "inicia Flow" (tipo, funil, etapa e responsável). Ex.: "Orçamento enviado" → Oportunidade em "Proposta enviada"; "Sem retorno do cliente" → Processo de reativação.
- Ao encerrar, a tela de encerramento mostra a **prévia do card** para o agente ajustar ou confirmar (pular só se a regra permitir).
- A **tag de conversão** pode mover um card existente (ex.: "Venda concluída" → etapa Ganho).

### CONV-33 · Iniciar um Flow pela requisição
- Ao **salvar a requisição** (com Agenda de Serviços habilitada, ela é consumida automaticamente) ou **gerar orçamento** (Negócios), abre o modal **Criar card no Flow** já preenchido: título, funil indicado, etapa (salvar → Qualificação; orçamento → Proposta enviada) e valor = total da requisição.
- A requisição e o orçamento ficam anexados ao card.
- Se a requisição já tem card, a plataforma **atualiza** valor e etapa em vez de criar outro.

### CONV-34 · Iniciar um Flow pelo Copilot
- O Copilot **sugere criar um Flow** quando identifica uma oportunidade (ex.: empresa com 520 colaboradores pedindo plano empresarial), com botão **Criar Flow**.
- Após a ação **Orçamento** e no **Confirmar orçamento** (CONV-42), o Copilot cria ou atualiza o card.
- O Copilot pré-preenche funil, etapa, valor estimado e um **resumo da conversa** na descrição; o agente confirma antes de criar.

### CONV-35 · Criar requisição para uma conversa em andamento
- **Onde:** aba **Requisições** em Detalhes do contato (o painel expande para preenchimento confortável) ou **+ → Incluir requisição**. Também pode chegar pronta da triagem (ver REQ-SAÚDE).
- **Modelo:** **não há seletor**. O tipo de organização (**Saúde** ou **Negócios**), definido na ativação, determina o modelo da requisição (ver ORG-TIPO). Negócios: ver pendência REQ-NEGÓCIOS.
- **Saúde — preenchimento:**
  1. **Copiar informações do contato? Sim/Não.** Campos coletados pela IA na triagem ficam com selo **IA** e não são sobrescritos.
  2. **Paciente:** nome, celular, nascimento, idade, CPF, sexo, altura, peso.
  3. **Convênio:** convênio, plano, nº da carteirinha.
  4. **Procedimentos:** modo **Laboratório** (exames por código TUSS) ou **Outras modalidades** (modalidade, especialidade, médico, código TUSS, nome, valor). Cada código é validado (✓ / ✗) com sugestão de código quando não há cobertura; total calculado.
  5. **Documentos:** anexar ou **arrastar arquivo da conversa**; OCR com percentual de confiança; alerta de **divergência** (ex.: lateralidade) com **Comparar** e aplicar correção.
  6. **Preferências** de agenda: unidade de atendimento (só quando a Agenda de Serviços tiver mais de uma unidade cadastrada), médico, data, dias da semana, período (ou "sem preferência").
  7. **Salvar** e **Editar** (não existe rascunho). Se a **Agenda de Serviços estiver habilitada**, a requisição salva é **consumida automaticamente** por ela.
- Exibe os **indicadores visuais da REQ-SAÚDE**. Ao salvar, abre o modal de card no Flow (CONV-33).
- **Histórico:** um contato pode ter várias requisições; cada protocolo tem **uma requisição ativa** e as anteriores ficam no histórico.

### CONV-43 · Salvamento automático da requisição
> **Substituído em 2026-12-01 (v2.1.0):** a requisição volta a ter **Editar** e **Salvar** no rodapé, ao lado de **Ações**; a faixa de salvamento automático foi retirada. Se o agente tenta sair da requisição (outra aba, outra conversa ou outro módulo) sem salvar, a plataforma pergunta se deseja **salvar as alterações** (Salvar e sair · Descartar · Continuar editando). O texto abaixo fica como histórico.
- **Padrão do sistema** (definido em 2026-11-28): toda requisição é salva automaticamente; **não há chave para desligar** nem modo manual.
- Faixa fixa no topo da requisição com o status **"Salvo automaticamente às HH:MM"**.
- Cada alteração (campos, itens, quantidades, documentos, preferências, copiar dados do contato) é salva na hora; a requisição fica sempre editável e os botões **Editar** e **Salvar** somem.
  - **Business:** o primeiro salvamento com ao menos um item **cria o Flow** no funil da categoria (CPB-27); os seguintes **atualizam o valor**. As **Ações** (Orçamento Inteligente, Orçamento, Aprovar orçamento) continuam no rodapé.
  - **Saúde:** com a Agenda de Serviços habilitada, ela consome a **versão mais recente** da requisição.

### CONV-36 · Taguear uma conversa
- Ícone 🏷 no cabeçalho → lista de **tags da conversa** (configuradas em Configurações), marcar/desmarcar várias.
- As tags aparecem como selos no cabeçalho e podem ser usadas no **filtro avançado** da fila.
- **Três tipos de tag:**
  - **Tag da IA:** classificação automática do assunto. A IA **só usa tags cadastradas no sistema** — definidas pelo cliente ou a partir de uma **lista padrão editável** pelo cliente. **A IA não cria tags.** O agente pode corrigir a tag aplicada.
  - **Tag da conversa:** marcação do protocolo atual (ex.: Urgente, Aguardando autorização).
  - **Tag do contato:** permanente, fica no cadastro (ex.: VIP, Convênio Unimed) — gerida em Detalhes do contato.
- A **tag de conversão** é escolhida no encerramento (CONV-38).

### CONV-37 · Consultar histórico do contato (timeline e índice)
- **Timeline única** do contato na área da conversa, com **quebra por protocolo** mostrando: nº do protocolo, data, status, **motivo de encerramento** e **tag de conversão** (tag do motivo de encerramento).
- **Índice de histórico:** aba **Histórico** em Detalhes do contato lista os protocolos (canal, data, agente, status). Clicar **rola a timeline até o protocolo** e o destaca.
- Protocolo **Aberto** mostra **Assumir** (de outro agente) ou **Transferir** (meu).
- **Busca por palavra** dentro do histórico do contato.
- **Card completo → Conversas e atividades:** linha do tempo com conversas, mudanças de status, e-mails, Flows e atividades, com filtros Todas / Programadas / Realizadas / Coletadas dos módulos, e **Incluir atividade**.

### CONV-38 · Encerrar uma conversa
- Botão **✕ Encerrar atendimento** no cabeçalho → **tela padrão de encerramento** (a mesma para todos os canais, inclusive ligações):
  - **Motivo de encerramento** (obrigatório, lista configurada). Cada motivo é **associado aos canais** em que pode ser usado (WhatsApp, Telegram, Instagram, ligação, e-mail…); a tela mostra só os motivos do canal da conversa. Há **motivos próprios para e-mail**;
  - **Tag de conversão** (complementa o motivo; ex.: Agendamento realizado, Orçamento aprovado, Venda concluída, Sem conversão) — o agente **só escolhe da lista**;
  - **Observação** opcional;
  - **Prévia do card no Flow**, quando o motivo tiver regra de Flow (CONV-32).
- Ao confirmar: protocolo fechado, registro "Encerrado por [agente] · Motivo · Conversão" na timeline (aparece na quebra do protocolo, CONV-37), conversa vai para **Encerrados** (escopo Todos / Meus) e a próxima conversa da fila é aberta.
- **Conversa encerrada não pode ser reaberta.** Se o contato voltar a falar, abre-se um **novo protocolo**.
- **Resposta rápida pós-encerramento:** cada motivo de encerramento pode ter uma **resposta rápida vinculada**, enviada ao contato logo após o encerramento. Se a **janela estiver fechada**, a mensagem **não é enviada** e a conversa é encerrada normalmente.
- **Pesquisa de satisfação:** configurada e vinculada ao **motivo de encerramento** e/ou à **tag de conversão**.
- **Tags de conversão:** criadas **somente em Configurações**, por usuário **master** ou **administrador com permissão**.

### CONV-39 · Encerrar conversa na fila de entrada
- Na aba **Entrada**, o agente pode encerrar **sem aceitar** a conversa (ex.: spam, contato por engano, mensagem duplicada, conversa já resolvida em outro canal).
- Exige **motivo** (lista própria para encerramento na entrada) e registra "Encerrada na entrada por [agente]".
- Não envia pesquisa de satisfação. Ação restrita a perfis com permissão.

### CONV-40 · Encerrar conversas em lote em uma fila
- Na fila, **modo seleção** (caixas nos cards), com **Selecionar todas** ou **Selecionar filtradas**.
- **Encerrar selecionadas** → motivo único, tag de conversão opcional e **mensagem de encerramento** opcional enviada a cada contato (respeitando a janela de 24h/template).
- Confirmação mostrando a **quantidade** de conversas; cada protocolo recebe o registro individual.
- Restrito a **supervisores/administradores** (permissionamento).


### CTT-01 · Listar contatos e empresas
- Módulo **Contatos & Empresas** com alternância **Contatos / Empresas**.
- **Contatos (colunas):** nome (com foto e selos de 1º contato e Telegram), celular, status, origem, relacionamento, gerente de contas, empresa e convênio, seguidas das colunas Ações e 👁 (abaixo).
- **Empresas (colunas):** nome, razão social, CNPJ, gerente de contas, status, relacionamento e ação **Ver card completo**.
- Clicar na linha abre o card completo. Rodapé com a contagem exibida.
- **Coluna Ações (ícones):** **Ligar**, **Enviar e-mail**, **Iniciar conversa** e **Criar Flow** — executados direto da lista, sem abrir o card.
- **Nova coluna ao lado:** apenas o ícone 👁 **Visualizar card completo**.
- **Empresas:** mesma estrutura, com ações **Ligar** e **Enviar e-mail** (telefone e e-mail da empresa) e **Criar Flow**, mais a coluna 👁.
- Ordenar por coluna e paginação (ou rolagem contínua) para bases grandes.

### CTT-02 · Visualizar em lista ou em cards
- Alternância **Lista / Cards**. O card mostra foto, nome, empresa, status, relacionamento, origem, selos, gerente e convênio, com botão para o card completo.

### CTT-03 · Buscar
- Busca instantânea: contatos por **nome, CPF, celular ou e-mail**; empresas por **nome, razão social ou CNPJ**.

### CTT-04 · Filtrar contatos
- Filtros combináveis: **convênio, origem, relacionamento, categoria, primeiro contato e status**, com **Limpar filtros**.
- Em organização de **Negócios** (ORG-TIPO), o filtro de convênio não aparece.

### CTT-05 · Filtrar empresas
- Filtros: **gerente de contas, relacionamento e status**, com **Limpar filtros**.

### CTT-06 · Adicionar contato
- **Adicionar cadastro → Contato:** nome completo e celular (**obrigatórios**), e-mail, origem, relacionamento (padrão **Paciente**) e gerente de contas.
- Entra com status **Ativo** e categoria **Contato Frio**; histórico registra "Cadastro criado manualmente por [usuário]".
- **Checagem de duplicidade** por celular, CPF ou e-mail **individual** (e-mail coletivo pode repetir), com aviso e opção de abrir o cadastro existente.

### CTT-07 · Adicionar empresa
- **Adicionar cadastro → Empresa:** nome, razão social, CNPJ, relacionamento (padrão **Cliente Potencial**) e gerente de contas.
- Validação do CNPJ e checagem de duplicidade.

### CTT-26 · Editar e salvar cadastro
- O card completo abre em **modo visualização** (campos travados). **Editar** libera os campos; **Salvar** ou **Cancelar**.
- Campos automáticos (idade, redes coletadas dos canais, status por inatividade) seguem as regras próprias.
- **Histórico de alterações** do cadastro (quem alterou, o quê e quando).

### CTT-27 · Ações em lote e importação/exportação
- **Ações em lote** na lista: atribuir gerente de contas, aplicar tag, adicionar a uma lista inteligente.
- **Importar** contatos por planilha e **exportar** (restrito por permissão).

### CTT-08 · Card completo do contato — cabeçalho, ações e informações gerais
- **Cabeçalho:** foto, selo de consentimento, nome, selos (primeiro contato, status, origem, relacionamento, Telegram) e botões **Iniciar conversa**, **Ligar**, **Enviar e-mail**, **Criar Flow**.
- **Navegação por seções:** Informações gerais, Qualificação, Saúde, Profissional, Redes sociais, Flows, Conversas e atividades, Documentos.
- **Informações gerais:** celular, e-mail (com **tipo Individual ou Coletivo** — EML-05), CPF, data de nascimento, gerente de contas, fila preferencial e observações.

### CTT-09 · Qualificação do contato
- **Status:** Ativo, Inativo, Perdido, Encerrado, Cancelado.
- **Origem:** Prospecção, Indicação, Orgânico, Campanha, Base de clientes.
- **Categoria:** Contato frio, Interessado, Qualificado, Oportunidade, Cliente, Parceiro/Fornecedor.
- **Relacionamento:** Cliente potencial, Cliente, Paciente potencial, Paciente, Parceiro, Fornecedor, Prestador. Regra: **Paciente potencial** = pediu informação; **Paciente** = agendou um procedimento ou foi criado por um usuário.
- Listas configuráveis em Configurações.

### CTT-10 · Dados de saúde (só organização Saúde)
- Convênio, plano, sexo, peso, altura e **idade calculada** pela data de nascimento (não editável).

### CTT-11 · Dados profissionais
- Atividade profissional (Empregado, Autônomo, Empreendedor, MEI, Estagiário, Estudante, Aposentado, Desempregado), empresa (com **Ver card** da empresa), cargo, celular, telefone e e-mail corporativos.
- O bloco de mobilidade (atividade de aplicativo, plataformas e veículo) foi **retirado**.

### CTT-12 · Redes sociais e canais
- WhatsApp, LinkedIn, Facebook, Instagram, Telegram e TikTok. Preenchidos **automaticamente** (selo "Automático") quando o contato fala por esse canal.
- **Selo do Telegram:** aparece em todas as telas em que o contato aparece **somente depois que a plataforma valida que o canal Telegram está ativo** para aquele contato.

### CTT-13 · Foto do contato
- Ícone de câmera na foto para enviar imagem; sem foto, mostra as iniciais.
- Usa automaticamente a **foto de perfil do WhatsApp ou do Instagram** quando o canal e a privacidade do contato permitirem.

### CTT-14 · Consentimento de mensagens promocionais (LGPD)
- Selo no topo: verde com data e canal quando há consentimento; cinza quando não há.
- Registrado **automaticamente** quando o contato aceita receber mensagens no WhatsApp ou no chatbot; pode ser **registrado ou revogado manualmente**.
- Só contatos com consentimento entram em campanhas de promoção e reativação.

### CTT-15 · Tag de primeiro contato
- Todo primeiro contato recebe o selo **★ Primeiro contato**. Sai na **segunda interação** ou quando o usuário remove. A data do primeiro contato continua nos relatórios e no histórico.

### CTT-16 · Status automático e histórico de status
- Sem atividade pelo prazo de Configurações (ex.: 30 dias) → **Inativo**; volta a **Ativo** quando o contato inicia uma conversa.
- **Perdido** ou **Cancelado** travam o status: a partir daí ele **não muda mais automaticamente**, só por intervenção do agente (inclusive quando o contato volta a conversar).
- Cada mudança fica na linha do tempo com de → para e motivo.

### CTT-17 · Tags do contato
- Tags permanentes (ex.: VIP, Convênio Unimed, Contrato coletivo), escolhidas de uma lista criada em **Configurações › Tags de contatos**.

### CTT-18 · Gerente de contas e fila preferencial
- Regras já validadas em CONV-09 e CONV-10: conta nomeada direciona conversas e ligações ao gerente; fila preferencial direciona sem bot/IA; alterar gerente só com permissão.


### CTT-19 · Flows vinculados
- Seção **Flows vinculados** no card do contato e no da empresa: cada card mostra tipo (Oportunidade ou Processo), funil, situação (em andamento ou atrasado), título, descrição, etapa, responsável, data e valor.
- Botões **Visualizar card** (abre o card do Flow, com **Voltar ao contato**), **Ligar** e **Novo flow**.

### CTT-20 · Linha do tempo de conversas e atividades
- Junta tudo o que aconteceu com o contato, do mais recente para o mais antigo: conversas (protocolo, situação, trecho, agente e **Abrir conversa**), mudanças de status, e-mails, Flows, Agenda de Serviços, ligações, atividades lançadas e o primeiro contato.
- Filtros: **Todas**, **Programadas**, **Realizadas** e **Coletadas dos módulos**. Cada item mostra se foi lançado manualmente ou coletado de qual módulo.

### CTT-21 · Incluir atividade
- **Tipo:** E-mail, WhatsApp, Telegram, Direct, Ligação, Reunião, Almoço, Evento, Envio de proposta, Atividade de prospecção.
- **Registro:** lançar atividade **realizada** ou **programar**. Campos: descrição, data, hora e responsável.
- **Programada:** **Lembrete** (avisar na hora, 15 min, 1 h ou 1 dia antes) ou **Automação**, só para E-mail, WhatsApp, Telegram e Direct, com a mensagem enviada sozinha na data e hora e registrada na linha do tempo.
- Atividade programada tem o botão **Marcar como realizada**.
- Automação por WhatsApp fora da janela de 24h usa template; mensagem promocional só para contato com consentimento (CTT-14).

### CTT-22 · Documentos
- Seção **Documentos** no contato e na empresa: nome, tipo, data e percentual do OCR; **Adicionar documento** e visualizar.
- Em Detalhes do contato (Conversas), **Arquivos e documentos** junta tudo o que foi enviado e recebido, agrupado por data.
- **Tipos de documento configuráveis**, conforme o tipo de organização (ORG-TIPO):
  - **Saúde:** pedido médico, carteirinha do convênio, laudo, autorização do convênio, termo LGPD, contrato.
  - **Negócios:** proposta, contrato, pedido de compra, nota fiscal, cartão CNPJ, contrato social, termo LGPD.
- **Data de validade com alerta** (ex.: Saúde — pedido médico ou autorização vencidos; Negócios — proposta ou contrato vencendo).
- **Acesso restrito por permissão.**

### CTT-23 · Card completo da empresa
- **Cabeçalho:** nome, status, relacionamento e gerente de contas, com as ações Ligar, Enviar e-mail e Criar Flow.
- **Informações gerais:** nome, razão social, CNPJ, inscrição estadual, inscrição municipal, **porte da empresa** (0 a 10 funcionários, 10 a 20, 20 a 50, 50 a 100, 100 a 200, acima de 200, acima de 1000), telefone, e-mail (com **tipo Individual ou Coletivo** — EML-05), endereço e gerente de contas.
- **Qualificação:** status (Ativa ou Inativa) e relacionamento (Cliente potencial, Cliente, Parceiro, Prestador, Fornecedor).
- **Redes sociais:** site, LinkedIn, Instagram e Facebook. **Flows vinculados** e **Documentos**.
- Seção **Contatos da empresa** (lista dos contatos vinculados, com atalho para cada card) e **linha do tempo da empresa**, que soma as atividades de todos os contatos dela.

### CTT-24 · Navegar entre contato e empresa
- No card do contato, o campo Empresa tem **Ver card**, que abre o card da empresa com **Voltar ao contato**.
- Se a empresa ainda não existir, oferece **Cadastrar empresa** ali mesmo, já com o nome preenchido, em vez de só avisar.

### PRD-01 · Listar produtos e serviços
- Abas **Produtos**, **Serviços** e **Políticas de desconto e formas de pagamento**.
- Indicadores no topo: itens ativos, categorias, **estoque baixo** (ou vagas baixas) e descontinuados.
- **Colunas:** foto, código/SKU, nome, categoria, família, descrição, **Valor Padrão**, estoque (ou vagas), arquivos por tipo, cross-selling e ações. Clicar na linha abre o cadastro.

### PRD-02 · Buscar e filtrar
- Busca por **nome ou SKU**; filtros por **categoria**, **família** e **status** (Ativos, Descontinuados, Todos).

### PRD-03 · Cadastrar e editar produto
- **Novo produto** abre o cadastro lateral: foto, SKU, nome, categoria, família, descrição, **Valor Padrão** e estoque (unidades).
- **Obrigatórios:** SKU, nome e categoria. O **SKU é único** (a plataforma bloqueia repetido).

- **Valor Padrão:** preço de referência do item; descontos (PRD-10), formas de pagamento (PRD-09) e condições das listas e orçamentos partem dele.
- **Por que "Padrão":** no modo **Saúde**, o mesmo item terá **valores das tabelas de cobertura** (por convênio e plano) e da **tabela padrão de particulares**. O Valor Padrão é o valor de referência do cadastro e não se confunde com esses valores de tabela, que serão definidos no módulo Agenda de Serviços (Saúde).

### PRD-04 · Cadastrar e editar serviço
- Mesmos campos, com o **Valor Padrão** (por unidade do serviço).
- **Posição de estoque em vagas é opcional:** o uso é configurável. Ativada, vazio = **ilimitado** (ex.: telemedicina); desativada, o campo não aparece.

### PRD-05 · Arquivos do item
- Quatro tipos: **Fotos**, **Vídeos**, **Manuais técnicos** e **Apresentação comercial**, com contagem por tipo na lista.
- Os arquivos ficam disponíveis para envio nas conversas e para as landpages das Listas Inteligentes.

### PRD-06 · Cross-selling
- No cadastro, buscar por SKU ou nome e **vincular itens sugeridos** junto com este. Usado nas Listas Inteligentes ("quem leva, também leva").
- O **Copilot só usa o cross-selling quando estiver programado para isso** (configuração do Copilot).

### PRD-07 · Estoque e vagas
- **Uso configurável:** o cliente decide se usa posição de estoque, separadamente para **produtos** e para **serviços**. Desativada, o campo, a coluna, o indicador e o alerta de estoque baixo não aparecem.
- Ativada: estoque em unidades (produtos) ou vagas (serviços); selo **Baixo** ao chegar no limite (padrão 10, **configurável por item**).
- Baixa automática quando um pedido é confirmado; integração com o sistema de estoque/ERP do cliente.

### PRD-08 · Descontinuar, reativar e excluir
- **Descontinuar** tira o item das ofertas sem apagar o histórico (aparece esmaecido); **Reativar** devolve.
- **Excluir** com confirmação. Só é permitido excluir item sem pedidos ou orçamentos; nos demais, apenas descontinuar.

### PRD-09 · Regras de formas de pagamento
- Cada regra: nome, formas aceitas (Pix, boleto, cartão de crédito, cartão de débito), faixa de valor do pedido (mínimo e máximo), parcelas sem juros, parcelas com juros e taxa, valor mínimo da parcela, categoria (ou todas) e ativa/inativa.
- No orçamento aparecem só as formas cujas regras valem para o valor e as categorias do pedido.
- **Desconto por forma de pagamento** (ex.: 5% no Pix).

### PRD-10 · Políticas de desconto
- **Por valor do pedido:** percentual por faixa de valor (mínimo e máximo).
- **Por categoria ou família:** percentual sobre os itens daquela categoria ou família.
- Cada política: nome, percentual, **validade (de/até)** e ativa/inativa.
- **Desconto manual do agente** com teto por perfil; acima do teto, exige **aprovação do supervisor**.

### PRD-11 · Combinação de descontos
- Quando mais de uma política vale para o pedido: **Aplicar o maior** ou **Somar** até um **teto configurável** (15% no mockup).

### PRD-12 · Simulador de pedido
- Informa itens/quantidades ou valor do pedido e mostra descontos aplicados, valor final e formas de pagamento disponíveis (parcelas com e sem juros, parcela mínima).
- Serve para testar as regras antes de ativar. O **Copilot e o orçamento usam as mesmas regras**.

### FLW-01 · Tela Flows
- Abas **Oportunidades**, **Processos** e **Minhas tarefas**; botão **Novo flow** sempre visível.
- **Oportunidade** = venda com valor, em um funil. **Processo** = trabalho operacional em etapas, sem valor (ex.: onboarding, credenciamento, reativação).

### FLW-02 · Kanban de oportunidades
- Seletor de **funil**; colunas = etapas do funil (padrão: Novo lead, Qualificação, Proposta enviada, Negociação, Ganho, Perdido), com contagem.
- **Indicadores:** em andamento, previsto de fechamento no mês (Proposta + Negociação), fechado no mês e no ano, perdido no mês e no ano, atividades pendentes, em atraso.
- Escopo **Minhas oportunidades / Global** e período **de/até**. A visão **Global** exige **permissão específica** do usuário.

### FLW-03 · Card da oportunidade
- Título, contato, empresa, convênio (Saúde) ou "Particular", valor, selo **Atrasado**, responsável e nº de pendências.
- **Botão de ações no canto superior direito** do card: **Ligar**, **Iniciar conversa** e **Enviar e-mail**. Clicar no card abre o card completo.

### FLW-04 · Mover oportunidade de etapa e % de evolução
- Arrastar entre colunas ou trocar a etapa no card completo; cada mudança vai para a linha do tempo.
- **Trava do checklist:** card com checklist na etapa só muda de etapa com **todos os itens marcados como realizados**, **exceto** quando a movimentação é para **Ganho** ou **Perdido**. Futuro: um **agente de IA** valida se os requisitos foram de fato cumpridos.
- **Ganho** ou **Perdido** encerram o card (sai do cálculo de atraso). **Perdido** exige **motivo da perda** (lista configurável).
- **% de evolução por etapa:** cada etapa de cada funil carrega um percentual de evolução (ex.: Novo lead 10%, Qualificação 25%, Proposta 50%, Negociação 75%, Ganho 100%). Permite relatórios e gráficos de **funil de vendas unificado** (visão única de todos os funis) com filtro por funil.

### FLW-05 · Kanban de processos
- Seletor de **processo** (ou todos); um quadro por modelo de processo, com etapas numeradas e coluna **Encerrados**.
- **Indicadores:** em andamento, atividades pendentes, em atraso, finalizados, finalizados com pendência, cancelados.
- Período: 7, 30, 90 dias, este ano, todo o período ou **de/até**.
- O card só pode ser arrastado para etapas do **seu próprio processo**.
- **Checklist por etapa** configurável, com a mesma trava das oportunidades: só muda de etapa com o checklist concluído (exceções na FLW-06).

### FLW-06 · Avançar e encerrar processo
- **Concluir etapa** avança para a próxima; arrastar também permite voltar uma etapa.
- O processo termina como **Encerrado**, **Encerrado com pendência** ou **Cancelado**.
- Card com checklist pendente só sai da etapa quando é **encerrado com pendência** ou **cancelado**.
- **Cancelado** exige **motivo de cancelamento** (lista configurável). Tudo registrado na linha do tempo.

### FLW-07 · Card completo do flow
- **Cabeçalho:** tipo e funil (ou processo), título, contato e empresa (com atalho para o card completo de cada um), convênio, **% de evolução da etapa** e o **botão de ações** da FLW-03 (Ligar, Iniciar conversa, Enviar e-mail).
- **Resumo:** valor (só oportunidade), status (Em andamento / Atrasado), responsável e etapa (seletor na oportunidade; etapa atual + **Concluir etapa** no processo).
- **Cadência ou tarefa atribuída** (próxima atividade programada ou próximo item pendente do checklist) e **Observações**.
- **Bloco "Requisição e agendamento"** (oportunidade ou processo):
  - Quando o flow nasce de uma **requisição** (ou de uma conversa com requisição), o card puxa as **informações da requisição** e os **arquivos recebidos e enviados** na conversa.
  - **Saúde:** acesso simplificado ao **resultado da conversão em agendamento**, com as informações completas dos **procedimentos e serviços agendados**.
- Rodapé: **Editar**, **Iniciar conversa** e **Voltar** (quando aberto a partir de outro card ou de Minhas tarefas).

### FLW-08 · Checklist da etapa
- Itens padrão vindos da configuração da etapa, com **prazo** e selo **Atrasado**. Contador de concluídos (ex.: 2/3). **Decisão de 2026-12-02 (D-02):** o checklist **não tem atribuição manual nem prazo individual**. Cada item é atribuído **automaticamente** ao usuário do flow e aos usuários e grupos atribuídos à **etapa**. Por ora só existe o **alerta de atraso da etapa** (sem prazos por item).
- **Concluir um item** abre um modal com **informações** e **anexos**, ambos opcionais. **Clicar em um item concluído** mostra essas informações (com data e hora) e permite reabrir o item. Tudo vai para a linha do tempo; a conclusão de todos os itens **padrão** libera a mudança de etapa (FLW-04/05).
- Botão **Item Personalizado de Check List** (antes, novo item): o item é **sempre pessoal** do agente que o cria, sem atribuição a terceiros, e **não impede** o andamento do card entre as etapas (FLW-22).
- **Atribuição automática:** quem está atribuído à etapa (usuários e grupos) recebe **notificação** e vê os itens em **Minhas tarefas** (FLW-15). O alerta de atraso vai pela **etapa**, não por item. Em Configurações › Flows (FLW-19) a etapa define os usuários e grupos atribuídos; o responsável por item e o prazo por item saem.

### FLW-09 · Incluir ou programar atividade
- **Tipos:** WhatsApp, Telegram, Direct, Facebook, Ligação, E-mail, Conference call, Video conference (Meet, Zoom, Teams), Reunião presencial, Evento, Envio de proposta.
- **Canal/conta**, **Programar** ou **Realizada**, data e hora; **usuários e grupos** que recebem o alerta; tipo de tarefa **simples** ou **com aprovação**.
- **WhatsApp:** template e envio imediato ou programado. **Texto sugerido pela IA** no formato de cada canal, editável. **Anexos**.
- Mesmas regras da CTT-21: fora da janela de 24h usa template; mensagem promocional só com consentimento.

### FLW-11 · Linha do tempo e origem
- Criação, etapas, checklist, atividades, conversas iniciadas, edições e encerramento, do mais recente ao mais antigo; clicar numa atividade abre o detalhe.
- **Origem do flow:** manual (por quem), agente de IA (com o motivo) ou automação (ex.: ao fechar a oportunidade vinculada).

### FLW-12 · Iniciar conversa a partir do flow
- Canal, template (WhatsApp) e fila; a conversa abre em **Minhas Conversas** com "Conversa iniciada a partir do flow X" e o protocolo é registrado no flow.
- Segue a regra de janela (CONV-03) e o aviso de atendimento em andamento (CONV-05).

### FLW-15 · Minhas tarefas
- **Filtro/botão "Atribuídas"**: separa as tarefas **atribuídas a mim** (por outro usuário ou por checklist/atividade de flow) das **criadas por mim**.
- **Colunas:** **Atrasadas/Vencidas** · **Hoje** · **Esta semana** · **Próxima semana** · **Mês** · **Todos**.
- **Card da tarefa:**
  1. Primeira linha: a **atividade/tarefa** a realizar, com a caixa para **marcar como realizada**;
  2. **Tag Flow** (quando originada por um flow);
  3. **Nome do funil**;
  4. **Título do card do flow**;
  5. **Atribuído por** (quem atribuiu a tarefa ou criou o card que a gerou), com data e horário;
  6. **Nome do contato/cliente** com botão **Visualizar card do contato**;
  7. Botão **Visualizar card do flow**.
- Ao fechar o card do flow ou do contato aberto a partir de uma tarefa, a plataforma **volta para Minhas tarefas**.
- Mantidos do mockup: exibição abertas/todas, período e filtros (funil, empresa, contato, responsável, convênio, status), sem filtro de unidade (MK-40).

### FLW-10 · Visualizar, concluir ou aprovar atividade
- Detalhe da atividade: tipo, canal, data, status, usuários atribuídos, template, texto e anexos.
- Botão **Concluir** ou **Aprovar e concluir** (tarefa com aprovação); registra quem e quando.

### FLW-13 · Editar flow
- Título, contato, responsável, funil (ou processo), valor (oportunidade), etapa, prazo (processo) e observações.
- Conta nomeada: responsável é o gerente de contas; trocar só com permissão (CONV-10). Troca de etapa pela edição respeita a trava do checklist (FLW-04/05). Registro "Cadastro do flow atualizado".

### FLW-14 · Novo flow pelo módulo
- Tipo (Oportunidade ou Processo), funil ou processo, título, contato (empresa vem do contato), valor (oportunidade), etapa inicial, usuários/grupos atribuídos, observações e documentos.
- Mesmas regras da CONV-31: responsável em conta nomeada, aviso de duplicidade no mesmo funil, origem "manual por [usuário]".

### FLW-16 · Nova tarefa
- Atividade (mesmos tipos da FLW-09), data e hora, contato (opcional), empresa (preenchida pelo contato), detalhes e usuário atribuído.
- Sem contato = **tarefa pessoal/interna**. Tarefa atribuída a outro usuário gera notificação e entra em **Atribuídas** para ele.

### FLW-17 · Finalizar e reabrir tarefa
- Marcar como realizada abre campo de **observação** (opcional); a tarefa pode ser **reaberta**.
- Tarefa vinda de checklist ou atividade de flow atualiza o item no flow e a linha do tempo.

### FLW-18 · Automações entre flows
- **Oportunidade ganha** pode iniciar um **processo** (ex.: onboarding) com o mesmo contato e empresa.
- Outras origens automáticas: motivo de encerramento e tag de conversão (CONV-32), requisição (CONV-33), Copilot e agente de IA (CONV-34). A origem fica registrada no flow (FLW-11).

### FLW-19 · Configurações de Flows
- **Funis:** nome, etapas (ordem, cor, **% de evolução**, checklist da etapa sem responsável nem prazo por item; usuários e grupos atribuídos à etapa).
- **Modelos de processo:** etapas, responsável padrão e checklist por etapa.
- **Motivos de perda e de cancelamento** em oportunidades **e** processos (etapas obrigatórias Fechado/Finalizado 100%, Perdido e Cancelado; v2.4.0); **grupos de usuários**; **regras de automação** (FLW-18); **permissões** (visão Global, alterar responsável).

### FLW-20 · Minhas agendas
- Botão seletor **Minhas agendas** ao lado de **Minhas tarefas** em Flows.
- Mostra os agendamentos vinculados ao usuário nas agendas em que ele é **profissional atribuído** (AGD-13): chips para escolher a agenda e alternância **Só os meus agendamentos / Agenda completa**.
- Indicadores rápidos: meus agendamentos hoje, próximos 7 dias e próximo atendimento.
- A agenda é exibida **da mesma forma que na Agenda de Serviços** ao abrir o card da agenda (visões Dia/Semana/Mês, navegação, Hoje), com os **mesmos botões de ação** (agendar, confirmar, cancelar, reagendar, bloquear, cancelar em lote, pausar, encerrar), cada um **liberado ou não por permissionamento**. Não tem Configurar nem volta para a lista de agendas.
- Ao agendar por aqui, o profissional já vem selecionado como o próprio usuário.

### LST-01 · Listar listas
- Card por lista: status (**Rascunho**, **Agendada**, **Enviada**, **Expirada** quando passa a validade), canal, validade, nome, nº de itens e de cross-sell, miniaturas; enviadas mostram enviados, acessos ao link e pedidos.
- Ações: **Ver landpage**, **Editar** (ou **Duplicar** se enviada) e **Ver disparo**. Busca e filtro por status e canal.

### LST-02 · Dados da lista
- **Nome interno** (só a equipe vê), **título da landpage** e **mensagem de apresentação** (o cliente vê) e **oferta válida até**.
- Após a validade, a landpage mostra **"Oferta encerrada"** e oferece falar com a equipe.
- Na criação/edição: botões **Cancelar e voltar** (descarta as alterações após confirmação), Visualizar landpage, Salvar rascunho e Disparar lista.

### LST-03 · Itens da oferta
- Produtos e serviços **ativos** do catálogo; por item, **% de desconto** (até 90%) e **condição especial** opcional; preço **de/por** calculado.
- Desconto acima do teto do perfil (PRD-10) exige **aprovação do supervisor** antes do disparo. Com estoque ativado, mostra saldo e aviso de estoque baixo.

### LST-04 · Cross-selling na landpage
- O card de cross-selling tem **dois blocos**:
  - **Produtos/Serviços associados:** mostra os itens vinculados como cross-selling no cadastro dos produtos e serviços da oferta (PRD-06), para marcar um a um ou **Incluir todos**;
  - **Incluir produtos:** campo de **busca** (nome ou SKU) para incluir **qualquer produto ou serviço cadastrado**.
- Os itens vão a preço cheio e o cliente pode adicioná-los na landpage.

### LST-15 · Forma de pagamento
- Bloco **Forma de pagamento** na construção da lista: **Usar regras de pagamento** (PRD-09, conforme o valor do pedido) ou **Escolher formas** (PIX/TED com desconto à vista, boleto e cartão de crédito com parcelas sem juros, cartão de débito), com prévia para o total atual.
- Na landpage, as formas aparecem **abaixo do total da oferta** e se ajustam quando o cliente muda as quantidades. Oferta expirada ou encerrada não mostra o bloco.

### LST-05 · Público
- Filtros de **contatos** (categoria, relacionamento, convênio em Saúde, gerente de contas, tags, situação profissional) e de **empresas** (categoria, gerente, **porte da empresa** do cadastro — CTT-23), combináveis, com contagem; sem filtros = toda a base.
- Só entram contatos com **consentimento** (CTT-14), com contagem de quem ficou de fora; **Perdido** e **Cancelado** excluídos por padrão.

### LST-06 · Canal e envio
- **WhatsApp Oficial** e **Telegram** (mensagem com botão) ou **E-mail** (link); prévia, **link público** copiável e **agendamento** opcional.
- No WhatsApp, envio por **template aprovado** de marketing.

### LST-14 · Design da lista
- Bloco **Design da lista** na construção, dividido em 4 blocos (na landpage, nesta ordem):
  1. **Título:** cor do fundo, **degradê** do fundo (liga/desliga + cor final), cor da frase de **validade**, cor do **título** e cor da **apresentação**, com prévia.
  2. **Produtos e serviços:** fundo da área e cor do preço.
  3. **Total e botão "Quero esta oferta":** fundo da faixa, cor do total, cor e texto do botão.
  4. **Cross-selling:** fundo da área, título da seção (editável) e cor; os quadros do cross-selling têm **50% do tamanho** dos quadros dos produtos da lista.
- **Restaurar padrão** volta às cores da marca.

### LST-07 · Salvar rascunho e disparar
- **Salvar rascunho** exige só o nome. **Disparar lista** exige nome, ao menos um item e público com contatos; mostra resumo (contatos, canal, agendamento) antes de confirmar e registra na **Central de Disparos** como campanha de Promoção.
- **Envio individual:** a lista também pode ser enviada a **um contato** como orçamento/proposta, a partir da conversa, do card do contato ou do card do flow; não passa pela Central de Disparos e fica no protocolo e na linha do tempo do contato.

### LST-08 · Lista enviada
- Não pode ser editada (não muda uma proposta já recebida); **Duplicar** cria cópia em rascunho.
- **Encerrar oferta** antes da validade: a landpage passa a mostrar "Oferta encerrada".

### LST-09 · Landpage do cliente
- Título com o design escolhido, produtos com preço de/por, condição e quantidade, total, **Quero esta oferta**, cross-selling (cliente pode adicionar itens) e **Baixar PDF**.
- No envio individual, personalizada com o **nome do cliente**. Layout responsivo para celular.

### LST-10 · Chat da landpage
- **Falar com meu gerente de contas** (regras da CONV-10) ou **Entrar na fila de atendimento**; a conversa chega com o **contexto da lista** (oferta e itens escolhidos).

### LST-11 · Pedido "Quero esta oferta"
- Vai para o gerente de contas ou para a fila e **cria ou atualiza um card de oportunidade** no Flow (Proposta enviada/Negociação) com itens, quantidades e valor.
- O agente segue pelo Copilot (orçamento, formas de pagamento, Confirmar — CONV-42). Em Saúde, procedimentos seguem para agendamento na Agenda de Serviços.

### LST-12 · Métricas e acompanhamento
- Enviados, acessos ao link e pedidos; **Ver disparo** abre a campanha na Central de Disparos.
- Taxa de conversão (pedidos/acessos), valor total pedido e itens mais escolhidos (inclusive cross-selling).

### LST-13 · Listas no Copilot
- A ação **Lista inteligente** (CONV-28) sugere uma lista ativa compatível com o perfil do contato ou monta uma com os itens da requisição/orçamento, no design padrão, e prepara a mensagem com o link para o agente revisar e enviar.

### DSP-01 · Filtros do painel
- Canal (Todos, WhatsApp, Telegram, E-mail) e período (7, 30, 90 dias, Tudo ou de/até, com Limpar datas); valem para cards e tabelas. Filtros por **categoria** e **responsável**.

### DSP-02 · Métricas por canal
- Card de **campanhas ativas** (em envio e agendadas, por canal) e um card por canal: disparados, entregues, lidas (abertas no e-mail), cliques no CTA e, em WhatsApp/Telegram, falhas e sem resposta, com % sobre o disparado.
- WhatsApp/Telegram: **respostas → conversões** (agendamentos e oportunidades criados das respostas). **Custo do período** por canal.

### DSP-03 · Campanhas ativas e encerradas
- Tabelas com campanha (categoria e tipo), canal, contatos, fonte (Interno: plataforma/Flows · Externo: planilha/integração), criação, responsável, status (Ativa, Agendada, Pausada, Encerrada) e **Detalhes**. Busca pelo nome e ordenação por coluna.

### DSP-04 · Detalhe da campanha
- Funil Disparados → Entregues → Lidas → Cliques → Respostas → Conversões, com %.
- **Pausar/Retomar**, **Encerrar** (com confirmação, irreversível), **Duplicar** (assistente preenchido) e **Exportar CSV** (só com permissão — dados pessoais/LGPD).

### DSP-05 · Contatos da campanha
- Contato, e-mail, celular, categoria, relacionamento e situação (entrega, leitura, clique, resposta, falha com motivo); busca, filtros por situação e paginação.
- Clicar no contato abre o card; em quem respondeu, abre a conversa. **Reenviar para as falhas** temporárias.

### DSP-09 · Passo 3 · Mensagem — e-mail (definido)
- **Seletor no topo do passo** (botão-filtro **Básico | Avançado**) que direciona o fluxo de montagem do e-mail:
  - **Básico:** começar de um modelo, **assunto**, **corpo** em texto, variáveis e bloco de **assinatura do e-mail** (nome, cargo, empresa, telefone, logo opcional — padrão vem da caixa/usuário e pode ser editado).
  - **Avançado (HTML):** três formas de começar — **modelo pronto**, **editor visual por blocos** (cabeçalho com logo, imagem/banner, texto, botão, duas colunas, cards de produto do catálogo, **oferta da Lista Inteligente**, divisor, redes sociais, rodapé) ou **importar HTML** (com alerta do que os programas de e-mail não suportam).
- **Elementos:** botões são links rastreados (alimentam "Cliques no CTA"; destino: site, landpage de lista, WhatsApp, agendamento); imagens hospedadas pela plataforma com **texto alternativo** obrigatório; variáveis em qualquer bloco; abertura por pixel (métrica aproximada).
- **Antes de disparar:** prévia computador/celular/modo escuro, enviar teste, versão em texto puro automática, checagem de links, imagens sem texto alternativo, tamanho (~100 KB no Gmail) e descadastro; domínio com SPF, DKIM e DMARC.
- **Bloco "Oferta da lista":** traz produtos, preços de/por e cores da Lista Inteligente (LST-14) para o corpo do e-mail, com o botão "Quero esta oferta" levando à landpage.
- Não suportado no e-mail: formulários, carrinho, contador, vídeo, chat — ficam na landpage.

### DSP-06 · Modelos e rascunhos
- Aba **Criar campanhas**: **Nova campanha**, modelos prontos (reativação, cobrança por integração, cobrança por planilha, confirmação de agendas, NPS, avisos) que preenchem canal, categoria e tipo, e **rascunhos** com data. **Salvar como rascunho** em qualquer passo.

### DSP-07 · Passo 1 · Canal e campanha
- Canal com selo de prontidão (WhatsApp: números verificados e templates Meta; E-mail: domínio verificado; Telegram: só quem já falou com o bot), nome, categoria, validade.
- Tipo **Pontual**, **Recorrente** (semanal, quinzenal, mensal) ou **Permanente** (só cobrança por integração).

### DSP-08 · Passo 2 · Público
- Fontes: **contatos da plataforma** (filtros do cadastro), **contatos de Flows** (tipo, funil, situação), **planilha externa** (validação e mapeamento de origem, categoria, relacionamento) e **integração** (cobrança).
- Fora automaticamente: sem consentimento/opt-out, sem canal válido, recebeu disparo nos últimos 7 dias, **Perdido/Cancelado** por padrão. Público final ao vivo.

### DSP-10 · Passo 4 · Respostas e envio
- Respostas para uma **fila** (sem bot) ou um **agente de IA** específico; **ações automáticas** pela classificação da IA (interesse → oportunidade no Flow; agendar → Agenda de Serviços; sair → remove consentimento; reclamação → fila prioritária; cobrança: negociar → fila Financeiro, já pagou → comprovante).
- E-mail: remetente e descadastro obrigatório. Envio agora ou agendado; opção de **só em horário comercial** (8h–20h, sem domingos e feriados).

### DSP-11 · Passo 5 · Revisão e lançamento
- Resumo, data de **encerramento da campanha**, **checklist** (modelo aprovado, canal saudável, opt-out, horário, alcançáveis, checagens de HTML), **custo estimado** e **Lançar**. Volume acima do limite configurável exige **aprovação do supervisor**.

### DSP-12 · Campanhas das Listas Inteligentes
- Lista disparada vira campanha de **Promoção** com fonte "Lista inteligente"; funil inclui **acessos à landpage** e **pedidos**; **Ver lista** volta à origem.

### ORC-01 · Configurações do Orçamento Inteligente
- **Logotipo da empresa** (exibido no canto superior esquerdo da landpage e do PDF).
- **Validade padrão** em dias a partir do envio; **o agente nunca edita** a validade.
- **Contato que assina:** vem do cadastro do usuário que criou o orçamento (nome, cargo, telefone, WhatsApp, e-mail).
- **Formas de pagamento:** as de **Produtos e Serviços › Políticas de desconto e formas de pagamento** (PRD-09), conforme o valor.
- **Ícone do assistente (chatbot)** ligado/desligado; **notificar quem enviou** na primeira abertura.

### ORC-02 · Categorias de orçamento
- Várias categorias, cada uma com **título**, **mensagem de apresentação** e **design do título** (fundo, degradê, cores do título, apresentação e validade), cor da **faixa do total** e do **botão Quero esta oferta**.
- A categoria usada vem da **categoria da requisição** (CPB-27).

### ORC-03 · Landpage do orçamento
- **Ordem:** logotipo e nº da proposta · título com validade e "Preparada para [contato]" · **itens em linhas** (miniatura da foto, código, nome, qtde, valor unitário, valor total) · subtotal, descontos e **total da oferta** com **Quero esta oferta** · **formas de pagamento** · **dados de quem criou** (nome, cargo, telefone, WhatsApp, e-mail) · ícone do chatbot.
- **Responsiva:** no celular, cada item vira um bloco compacto (miniatura, nome, código e linha qtde · unitário · total); botão em largura total.

### ORC-05 · Rastreio de visualizações — onde a informação fica
- **Card da oportunidade (Flow):** bloco **Orçamentos** com nº, tipo, valor, validade, status (Enviado, Visualizado N vezes, Quero esta oferta, Aprovado) e botão **Visualizações** (lista de data, hora e dispositivo).
- **Conversa:** evento na linha do tempo, visível só para o agente ("Orçamento ORC-… visualizado pelo contato · data/hora").
- **Central de Notificações:** aviso a quem enviou (e ao gerente de contas) na **primeira abertura** e quando o contato clica em Quero esta oferta.
- **Card do contato:** linha do tempo de conversas e atividades (CTT-20).
- **Rascunho do Copilot:** botões **Ver orçamento** e **Visualizações**.
- **Relatório de orçamentos** (ORC-09, sugestão).

### ORC-07 · Orçamento em PDF
- Mesmo conteúdo do orçamento inteligente em arquivo; pode ser enviado **direto ao contato**, sem passar pela fila nem pela Lista Inteligente.
- **Botões com hiperlink no PDF** — viável: PDFs aceitam links clicáveis. **Falar no WhatsApp** usa o link oficial **wa.me** do número da empresa, com a mensagem já preenchida com o nº da proposta (abre o app no celular ou o WhatsApp Web), e **Abrir atendimento** abre o chatbot. A abertura do PDF em si não é rastreável de forma confiável; o rastreio no PDF é feito pelo **clique nesses links**.

### EML-01 · Fila Meus E-mails
- Nova fila **Meus E-mails** em Conversas e Atendimentos, **ao lado de Inativos**. Os e-mails recebidos na caixa do usuário aparecem **automaticamente**, marcando **lidos** e **não lidos**.
- **Filtros da fila:** Recebidos · Enviados · Encerrados; abaixo, lado a lado, os botões **Tags** (com busca), **Conta** e o ícone **Buscar** 🔍 (abre um campo para digitar e buscar no assunto, remetente, destinatários, texto, respostas, tags e nome do contato, dentro do filtro atual); e o filtro **Todos · Não lidos · Lidos**.

### EML-12 · Fluxo das contas coletivas e individuais
- **Coletivas:** chegam pela **Entrada**; ao ser **aceito** ou **distribuído**, o e-mail vai para **Meus E-mails** do usuário. Enquanto o protocolo estiver aberto, todas as respostas do contato chegam **no mesmo protocolo** e os demais usuários **não têm acesso** a ele. Quando o usuário **encerra** o protocolo, novos e-mails dessa conta voltam a chegar pela **Entrada**.
- **Individuais:** chegam direto em **Meus E-mails**; podem ser respondidos e **permanecem em Recebidos** até o protocolo ser encerrado. Depois de encerrado, o e-mail fica visível **somente em Enviados e Encerrados**.

### EML-13 · Novo e-mail
- **De:** escolhe a conta (individual ou coletiva).
- **Para:** digita o e-mail ou o nome; se encontrar o contato, insere e segue para incluir outros destinatários. Campos **Cc** e **Cco**.
- **E-mail não cadastrado:** abre modal com **nome completo, celular e CPF** (nenhum obrigatório para a busca).
  - Sem correspondência: cadastra o **novo contato** com o e-mail e a **tag de relacionamento (obrigatória)**.
  - Com correspondência: o usuário escolhe o contato, o **e-mail é salvo no card** e a tag de relacionamento é **atualizada**.

### EML-14 · Busca por similaridade
- Sempre que um contato é cadastrado ou identificado (novo e-mail, remetente não cadastrado), a plataforma procura **contatos parecidos** (e-mail, CPF, celular, nome parecido) e informa o usuário, com o motivo da semelhança, para **evitar duplicidade**.

### EML-02 · E-mail como chave do contato
- O **e-mail do remetente** é a chave de identificação do contato e aparece em **Detalhes do contato**.

### EML-03 · Remetente não cadastrado
- A plataforma pergunta ao usuário **se deseja salvar o contato**. Se não salvar, o e-mail fica no **histórico** (mensagens enviadas e recebidas e encerrados).

### EML-04 · Salvar o contato
- O usuário preenche os campos; a plataforma **valida se os dados já pertencem a um contato registrado (sem e-mail)** — celular, CPF, nome — e, se sim, **salva o e-mail no contato existente** em vez de criar outro.

### EML-05 · E-mail individual ou coletivo
- No cadastro do **contato** e da **empresa**, o e-mail tem **tipo**: **Individual** (único por contato — a plataforma bloqueia repetir) ou **Coletivo** (ex.: compras@, financeiro@ — pode ser associado a vários contatos).
- E-mail coletivo recebido: a plataforma mostra os contatos associados para o usuário escolher a quem vincular a conversa.

### EML-06 · Encerrar e-mail
- **Encerrar atendimento** pede **motivo de encerramento** e **tag do motivo** (tela padrão da CONV-38, com motivos próprios do canal e-mail); o e-mail sai da fila e vai para **E-mails encerrados**.

### EML-07 · Enviados e encerrados
- Filtro na fila Meus E-mails para ver **E-mails enviados** e **E-mails encerrados**.

### EML-08 · Tags de e-mail
- **Tags de e-mail** (só aparecem quando o canal é e-mail) para taguear e **buscar** e-mails na fila, nos enviados e nos encerrados.
- **Botão de tag do e-mail no cabeçalho**, ao lado do botão de tag da conversa; só aparece (e só pode ser aplicado) quando o canal é e-mail.

### EML-09 · Responder e compor e-mail na conversa
- O e-mail abre na área da conversa como os demais canais: sequência em ordem, assunto, De, Para, Cc e corpo formatado (HTML).
- Campo de resposta vira **editor Básico** (Para, Cc, Cco, assunto "Re:", assinatura, respostas rápidas, anexos), com atalho para o **Avançado** (DSP-09). A resposta sai **pela mesma conta que recebeu**.
- **Novo e-mail** pelo botão **Iniciar** da fila (MK-02) e por Detalhes do contato → + → Enviar e-mail (CONV-41). Rascunho automático e agendamento de envio.

### EML-10 · Anexos, Flows e Copilot no e-mail
- Anexos salvos nos Documentos do contato (com OCR) ou arrastados para a requisição.
- Copilot com **Redigir resposta** pelo histórico do contato e as ações rápidas de sempre.
- Criar flow, transferir e enviar para pendentes como nos outros canais.

### EML-11 · Configurações do canal e-mail
- **Vários canais de e-mail:** um canal por domínio/marca (ex.: "E-mail · Doctorbot" @doctorbot.com.br e "E-mail · Conectant" @conectant.com.br), com nome, domínio, logo, assinatura padrão e usuários com acesso. O canal é identificado pelo **endereço que recebeu** o e-mail e a resposta sai sempre por ele; aparece com selo e nome na fila e na conversa; na Central de Disparos o remetente é escolhido entre canais e contas.
- **Domínio:** verificação de **SPF, DKIM, DMARC** (e **MX** se o recebimento for pela plataforma), status Verificado/Pendente/Com problema com registros para copiar e alerta; domínio de rastreamento de links por canal; recomendação de **subdomínio para disparos em massa**.
- **Contas individuais:** conectadas por usuário em cada domínio (Google, Microsoft ou IMAP/SMTP). Os e-mails vão **direto para Meus E-mails do usuário associado** à conta, com filtro por conta/domínio. Usuário desligado: admin transfere conta e conversas abertas; histórico fica no contato. Status da conexão com alerta.
- **Contas coletivas** (comercial@, suporte@, financeiro@): cadastradas no canal do domínio e associadas a um **canal que entra pela Entrada**. Se a **distribuição automática** estiver habilitada para o canal (CONV-08), o e-mail é distribuído entre os usuários com acesso; se não, aguarda o aceite manual (CONV-04). Em Configurações, cada conta coletiva referencia os **usuários que recebem/visualizam** e **os que podem responder**. Aceito ou distribuído, o e-mail vai para **Meus E-mails** do usuário até ser encerrado (EML-12), seguindo a mesma regra de **motivos de encerramento** (CONV-38/EML-06). A resposta sai pela conta coletiva, com assinatura do grupo ou do agente.
- **Regras gerais:** remetentes ignorados (no-reply, newsletters, domínios bloqueados) só no histórico; proteção contra respostas automáticas; limite de tamanho e tipos de anexo; configurar domínios e contas só master ou admin com permissão.

### AGD-08 · Confirmação e Lembretes
- Bloco **Confirmação e Lembretes** na configuração da agenda.
- **Confirmar agendamentos (sim/não).** Se sim, abre o modal de configuração:
  - canal **somente WhatsApp**;
  - prazo do disparo (um ou outro): **no dia anterior** (define o horário do disparo) ou **por tempo** (minutos antes do compromisso);
  - **template** — obrigatoriamente com os botões **Confirmar, Reagendar e Cancelar**.
- **Configuração de lembretes (sim/não).** Se sim, **Incluir lembrete** (vários por agenda): canal **WhatsApp, Telegram ou E-mail**; prazo **sempre em minutos**; no WhatsApp escolhe o **template**, no Telegram e no e-mail **escreve a mensagem**; Salvar.

### AGD-09 · Fila Confirmações e Lembretes
- Quando o contato responde a uma confirmação com **Reagendar** ou **Cancelar**, a conversa vai para a fila **Confirmações e Lembretes**, distribuída direto para **Minhas Conversas do gerente de contas**.
- Gerente **offline** ou contato **sem gerente de contas nomeado**: vai para a **Entrada** (fila Confirmações e Lembretes) e segue a regra de distribuição ou aceite manual (CONV-04/08).

### AGD-10 · Notificações ao profissional
- Todo novo agendamento envia uma **notificação ao profissional escolhido para aquele horário** (AGD-13).
- Alertas de vigência e demais alertas da agenda vão para os **gestores responsáveis e para o profissional**.

### AGD-11 · Relatórios (substitui a IA de Agendamento)
- **Ocupação da agenda:** por dia e horário, com nome do contato, celular e tag de relacionamento.
- **Previsão de receita:** escolhe a agenda (ou todas) e o período; mostra a receita prevista por dia e por serviço.
- **Histórico de taxa de ocupação:** gráfico de % de ocupação no período escolhido, agrupado por dia, semana ou mês.
- **Confirmações:** escolhe a agenda e o período; lista os contatos agendados com o status da confirmação (confirmado, reagendou, cancelou, sem resposta, aguardando disparo) e a data do disparo.
- Exportar em planilha.

### AGD-12 · Acesso por permissionamento
- O módulo é voltado a **gestores e supervisores**; quem não tem a permissão não acessa a Agenda de Serviços (os agentes agendam pelas Conversas).

- **Exceção:** o profissional sem essa permissão vê e opera **as próprias agendas** em Flows › **Minhas agendas** (FLW-20).

### AGD-13 · Agenda com vários profissionais
- Uma agenda pode ser atribuída a **mais de um profissional** (configuração da agenda, AGD-07; seleção múltipla).
- **No ato do agendamento** de um horário específico, o **profissional é escolhido** entre os da agenda (campo obrigatório quando a agenda tem profissionais). **Cada horário fica atribuído a um único profissional.**
- O profissional aparece no horário (visão Dia, abaixo do contato), no card do agendamento, nos filtros por profissional e nos relatórios.
- Agendamento pelo Copilot ou pelas Conversas segue a mesma regra (no mockup, atribui o primeiro profissional da agenda).
- **Regra definida (2026-11-28):** o horário agendado para um cliente é atribuído a **um único profissional**. **Nunca** é permitido agendar dois profissionais no mesmo horário da agenda: ocupado o horário, ele fica indisponível para os demais profissionais. A capacidade é **por agenda**, não por profissional.

### AGD-14 · Conflito de agendas do mesmo profissional
- Ao **criar ou configurar** uma agenda, a plataforma verifica se algum profissional escolhido **já está em outra agenda com horário sobreposto**.
- Há conflito quando, ao mesmo tempo: o profissional está nas duas agendas; as **vigências se cruzam** (datas ou dias corridos à frente); há **dia da semana em comum** na grade; e as **faixas de horário se sobrepõem** (ex.: 09:00–12:00 e 11:00–14:00). Horários encostados (12:00 fim e 12:00 início) não conflitam.
- Agendas **ativas e pausadas** entram na verificação; **encerradas** não.
- **Aviso na hora**, abaixo da escolha dos profissionais, com a lista dos conflitos (profissional, agenda, dias e faixa). Sem conflito, mostra a confirmação "Sem conflito de horário".
- **Salvar/Publicar é bloqueado** enquanto houver conflito: modal com a lista e o botão **Revisar configuração**. O gestor ajusta a grade, a vigência ou os profissionais.
- **Horários diferentes:** o profissional pode fazer parte de **duas ou mais agendas**, desde que não se sobreponham.

### AGD · Definições do usuário (Business) — base do mockup
- **Página central:** filtro dos painéis · painel geral · filtro dos cards · cards das agendas ativas · botão **Relatórios** (a IA de Agendamento foi retirada em 2026-11-28).
- **Filtros do painel:** agenda, data/período (Hoje, **Amanhã**, 7, 30, 90 dias ou de/até), serviço, profissional.
- **Painel:** Agendas ativas; Total ocupado; **Confirmados** (ao lado de Total ocupado; botão 👁 no canto superior direito abre modal com **Total agendados, Total confirmados, Total reagendados, Total cancelados e Sem resposta**, processados conforme os disparos de confirmação). Cards do painel em formato **compacto e clean**; Total livre; **Agendamentos do dia** (contatos que formalizaram agendamento hoje, independente da data da agenda); **Taxa de ocupação futura** (%); **Taxa de ocupação histórica** (% dos últimos 12 meses); **Receita prevista** (valores dos serviços agendados).
- **Card da agenda:** a linha do aviso de renovação fica **reservada** (em branco quando não há aviso) para todos os cards ficarem iguais e alinhados. Nome, profissional, tipo (online/presencial), local, disponíveis, ocupadas, botão **Serviços disponíveis** e **botão de ação** (visualizar, disponibilidade, agendar, cancelar agendamento, transferir, bloquear horário, pausar agenda, bloquear agenda) — conforme permissionamento.
- **Visualizar:** modo visual com filtro hoje/semana/mês/data específica e setas; no mês, cada dia mostra disponíveis e ocupados e o clique abre o dia. Em dia/semana, botões: agendar, confirmar, cancelar, transferir/reagendar, bloquear horário, bloquear agenda, **cancelar em lote** (dia inteiro), pausar, encerrar.
- **Configuração:** nome; profissionais (opcional, um ou mais usuários do sistema; cada horário agendado fica com um só — AGD-13); **gestores responsáveis** (recebem os alertas); tipo online/presencial; local (nome e endereço opcional); serviços vinculados (vários); **grade de horários** (nome adotado para "slots": janelas com dias da semana, início, fim, duração e intervalo); **encaixe** sim/não com máximo por período (manhã/tarde/noite); **prioridade de serviço por horário** (opcional — botão **Incluir prioridade de serviço por horário da grade** abre a **grade completa** para configurar horário por horário, com **mais de um serviço por horário**); **vigência** por data início/fim (alerta de renovação 5 dias antes, editável pelos admins, para os gestores **e o profissional da agenda**) ou **dias corridos à frente** (ex.: sempre 90 dias); **publicar agenda**.

---

## 2A. Conceitos

### ORG-TIPO · Tipo de organização (Saúde ou Negócios)
- Na **ativação** da conta, informa-se se a organização é de **Saúde** (clínicas e hospitais) ou de **Negócios** (empresas que vendem produtos/serviços, B2B/B2C).
- Essa escolha define o **modelo da requisição**, o **comportamento do Copilot** e o **modelo da agenda** — na prática, duas versões do sistema.
- Não existe seletor Saúde/Negócios nas telas de atendimento.

### REQ-SAÚDE · Conceito da requisição (Health)
**A requisição gera a ação e a informação.** Ela é montada a partir da triagem (bot, IA de texto ou agente de voz) e chega ao agente quando há transbordo. Três níveis de triagem:

| Nível | O que a triagem faz | Como a requisição chega ao agente |
|-------|---------------------|-----------------------------------|
| **1 · Coleta** | Só coleta informações, sem tratamento | Dados informados + pedido médico lido por OCR, **sem nenhuma validação** |
| **2 · Pré-validada** | Valida convênios atendidos, especialidades, médicos e produtos/serviços realizados (**sem** validar cobertura procedimento x convênio ou produto/serviço x convênio) | Procedimentos informados ou extraídos do OCR do pedido médico, com essas validações aplicadas |
| **3 · Validada completa** | Valida tudo, inclusive coberturas | A IA não resolveu o atendimento (dificuldade ou regra de negócio) e houve transbordo |

**Indicadores visuais obrigatórios na requisição:**
- Qualidade e assertividade do **OCR** do pedido médico.
- Procedimento **sem cobertura** no convênio/plano informado, já com o **valor da tabela padrão de particulares**.
- Médico que **não atende a especialidade** ou **não faz parte do corpo clínico**.
- Convênio e/ou plano **não atendido**, já marcando os valores dos procedimentos como **particulares**.
- Procedimento ou especialidade **não realizado/atendido** na clínica.
- **Modalidade não realizada** na clínica.
- Produto ou serviço **não coberto** pelo convênio, com o valor da tabela padrão de particulares.

**Papel do agente:** validar e ajustar os dados da requisição conforme as informações coletadas na conversa transbordada ou na ligação.

**Ligação com o Copilot:** o Copilot lê a requisição para estruturar consultas e respostas (ver CONV-28 e CONV-42).

---

## 3. Propostas em validação

_(Agenda de Serviços Business: AGD-01 a 03 e 05 a 12 em validação no mockup)_

### Pendências para definir depois
- ~~REQ-NEGÓCIOS / Copilot Negócios~~ · definido no módulo **Copilot Business (CPB-01 a 27)** e aplicado na v1.6.0.
- **ORC-09 · Relatório de orçamentos:** confirmar se entra (enviados, abertos, sem abertura, aprovados, valor, por agente e categoria).
- **Agenda de Serviços (Saúde):** tabela de procedimentos (TUSS), tabela padrão de particulares, coberturas por convênio, regras de negócio da clínica e **cadastro das unidades de atendimento** (quando o cliente tiver várias) serão tratados no módulo Agenda de Serviços.
- **MK-21:** confirmar o selo de nível de triagem + motivo do transbordo na requisição.

---

## 4. Configurações relacionadas (para o módulo Configurações)
| Origem | Configuração |
|--------|--------------|
| CONV-01 | Ramais disponíveis por agente; 2FA |
| CONV-02 | Motivos de pausa, tempo máximo por motivo, exigência de aprovação |
| CONV-03 | Templates de WhatsApp (inclusive template de autorização para WhatsApp Call) |
| CONV-06 | Prazo para conversa ir para Inativos; régua de mensagens de provocação (textos e intervalos); prazo para contato ficar inativo (30 dias) |
| CONV-07 | Tempo sem resposta do agente para alerta e para redistribuição |
| CONV-08 | Grupos de agentes habilitados para distribuição; filas distribuídas ou não; canais distribuídos ou não; limite de conversas simultâneas por agente; regras de prioridade |
| CONV-09 | Fila preferencial do contato; (futuro) tempo de espera para IA iniciar atendimento |
| CONV-10 | Destino da conversa quando o gerente está offline (supervisor/adm ou fila); mensagem automática quando o gerente está em pausa/ocupado; permissão (permissionamento) para alterar gerente de contas |
| CONV-41 | Caixas de e-mail compartilhadas por fila; assinaturas |
| CONV-38 / EML-06 | Motivos de encerramento **associados aos canais** (inclusive e-mail) |
| EML-08 | Tags de e-mail |
| EML-05 | Tipo de e-mail (Individual/Coletivo) no cadastro de contato e empresa |
| AGD-08/09/10 | Templates de confirmação (com botões Confirmar, Reagendar, Cancelar) e de lembrete; fila Confirmações e Lembretes; notificações ao profissional |
| AGD-12 | Permissão de acesso ao módulo Agenda de Serviços (gestores e supervisores) |
| EML-11 | Canais de e-mail por domínio; verificação SPF/DKIM/DMARC/MX; domínio de rastreamento; contas individuais por usuário (Google, Microsoft, IMAP/SMTP); contas coletivas com canal de Entrada (distribuição automática opcional) e usuários que visualizam e que respondem; remetentes ignorados; anexos; permissões |
| CONV-16/18 | Gravação de ligações e aviso; URA (menu e filas); agente de voz de triagem (dados coletados, template de pedido de documento) |
| ORG-TIPO | Tipo de organização (Saúde ou Negócios), definido na ativação |
| CONV-35 | Agenda de Serviços habilitada ou não (se habilitada, consome automaticamente as requisições salvas) |
| CONV-36 | Lista de **tags da IA** (padrão fornecida e editável pelo cliente); tags de conversa; tags de contato |
| REQ-SAÚDE | Cadastro de convênios e planos atendidos; especialidades; corpo clínico (médico x especialidade); modalidades e procedimentos realizados; coberturas procedimento x plano e produto/serviço x convênio; **tabela padrão de particulares**; nível de triagem por fila/canal — cadastros e regras de negócio geridos no **módulo Agenda de Serviços** |
| ORC-01/02 | Orçamento Inteligente: logotipo, validade padrão, categorias com design, chatbot, notificação de abertura |
| CPB-27 | Categorias de requisição (funil do Flow e categoria do orçamento) |
| ORG-TIPO (mockup) | Seletor Saúde/Negócios em Configurações › Organização (a cópia nos Detalhes do contato, criada na v1.9.0, foi **retirada na v2.3.0**) |
| CPB-21 | Copilot Business: ações por perfil, base de conhecimento, tom de voz, permissões (agendar, cross-sell, desconto até X%), regras proibidas, integrações ERP/financeiro |
| LST-15 | Formas de pagamento da lista (regras PRD-09 ou escolha manual) |
| CTT-23 | Faixas de porte da empresa |
| CONV-28 | Configurações do Copilot: habilitar **Agendar** (e cancelar/reagendar); ações rápidas visíveis; base de conhecimento |
| CONV-38 | Motivos de encerramento (padrão único para todos os canais, inclusive ligações); **tags de conversão** (criadas só por master ou adm com permissão); **resposta rápida vinculada ao motivo** (enviada após o encerramento se a janela estiver aberta); **pesquisa de satisfação** vinculada ao motivo e/ou à tag de conversão |
| CONV-39 | Motivos de encerramento na fila de entrada; permissão para encerrar sem aceitar |
| CONV-40 | Permissão para encerramento em lote (supervisor/adm) |
| CTT-09 | Listas de status, origem, categoria e relacionamento do contato |
| CTT-14 | Texto e canais de coleta do consentimento de mensagens promocionais |
| CTT-16 | Prazo para o contato ficar inativo; status que travam a mudança automática (Perdido, Cancelado) |
| CTT-17 | Tags de contatos |
| CTT-22 | Tipos de documento (por tipo de organização), regra de validade e alerta, permissões de acesso |
| CTT-27 | Permissões para importar, exportar e ações em lote |
| PRD-03/04 | Categorias e famílias de produtos e serviços |
| PRD-07 | Usar ou não posição de estoque (separado para produtos e para serviços); limite de estoque baixo padrão; integração com ERP/estoque |
| PRD-06 / CONV-28 | Copilot programado para usar cross-selling (sim/não) |
| PRD-09 | Regras de formas de pagamento; desconto por forma de pagamento |
| PRD-10 | Políticas de desconto (valor, categoria/família, validade); teto de desconto manual por perfil e aprovação do supervisor |
| PRD-11 | Combinação de descontos (maior ou somar) e teto da soma |
| FLW-02 | Permissão para a visão Global de oportunidades |
| FLW-04 | % de evolução por etapa de cada funil; motivos de perda; checklist por etapa |
| FLW-05/06 | Checklist por etapa de processo; motivos de cancelamento de processo |
| FLW-08/09 | Grupos de usuários para atribuição; notificações de atribuição e atraso |
| FLW-18/19 | Funis, etapas, modelos de processo, regras de automação entre flows |
| DSP-07/09 | Canais de disparo (números WhatsApp, domínio de e-mail com SPF/DKIM/DMARC, bot Telegram); biblioteca de modelos e imagens; assinaturas de e-mail |
| DSP-08 | Intervalo mínimo entre disparos para o mesmo contato (7 dias); integrações de cobrança |
| DSP-10/11 | Agentes de IA de campanha; horário comercial e feriados; limite de volume que exige aprovação do supervisor; permissão de exportar |

---

## 5. Backlog de customizações do mockup
| ID | Tela / área | Customização | Item | Status |
|----|-------------|--------------|------|--------|
| MK-01 | Topo / perfil do agente | Seletor de status Disponível/Pausa com motivo e cronômetro | CONV-02 | Aplicado no mockup |
| MK-02 | Filas de atendimento (barra de ferramentas) | Botão **Iniciar** ao lado da busca. Abre escolha **Ligação** (SIP / WhatsApp Call → buscar ou cadastrar contato → template de autorização no WhatsApp Call → discar) ou **Conversa** (buscar ou cadastrar contato com nome e celular obrigatórios → canal → template → fila) | CONV-03, 16, 17 | Aplicado no mockup |
| MK-03 | Modal de iniciar conversa | Aviso de contato já em atendimento, com opções abrir / solicitar transferência / assumir | CONV-05 | Aplicado no mockup |
| MK-04 | Tela de login | Campo para informar o ramal no login | CONV-01 | Aplicado no mockup |
| MK-05 | Conversa na aba Entrada | Remover o aceite automático ao responder; campo de resposta bloqueado até clicar no ✓ verde | CONV-04 | Aplicado no mockup |
| MK-06 | Ligação em andamento | Botão **+** para iniciar conversa por canal de texto, com regra de janela 24h / template / consentimento | CONV-03, CONV-19 | Aplicado no mockup |
| MK-07 | Detalhes do contato (aba Informações) | Campo **Fila preferencial** (o card completo já tem) | CONV-09 | Aplicado no mockup |
| MK-08 | Central de Alertas e Notificações (sino) | Alerta de ligação abandonada/não atendida de conta nomeada para o gerente | CONV-10 | Aplicado no mockup |
| MK-09 | Detalhes do contato / card completo | Campo **Gerente de contas** bloqueado para quem não tem permissão; agentes com permissão podem alterar | CONV-10 | Aplicado no mockup |
| MK-10 | Detalhes do contato → menu **+** | Nova ação **Enviar e-mail**, disponível em conversas de qualquer canal e durante ligações | CONV-41 | Aplicado no mockup |
| MK-11 | Cards dos Flows e card completo do contato | Botão **Ligar** (SIP / WhatsApp Call) | CONV-16, 17 | Aplicado no mockup (kanban via botão de ações, v1.2.0) |
| MK-12 | Encerramento de ligação | Ao desligar, abrir a tela padrão de motivo de encerramento | CONV-16, 17, 38 | Aplicado no mockup |
| MK-13 | Conversas — ligação recebida | Barra de chamada no topo da conversa + Detalhes do contato preenchido pela busca (número, CPF ou celular informados) + requisição pré-preenchida pela triagem de voz | CONV-18 | Aplicado no mockup |
| MK-14 | Painel do Copilot | Nova ação rápida **Lista inteligente** (sugere lista ativa ou monta com itens da requisição + link da landpage) | CONV-28 | Aplicado no mockup |
| MK-15 | Rascunho do Copilot | Botão **Nova opção** com navegação ‹ 1/3 ›, ajustes (mais curta, mais formal, mais empática) e campo de instrução | CONV-30 | Aplicado no mockup |
| MK-16 | Respostas do Copilot (rascunho e enviadas) | Barra de ações contextual: reservar horário, **Validar agendamento**, **Validar orçamento**, atalhos de cobertura e **Continuar a partir desta resposta**; botões **Nova busca / Agendar / Confirmar** sempre visíveis (só para o agente) nas mensagens enviadas pela IA | CONV-42 | Aplicado no mockup |
| MK-17 | Painel do Copilot | Ações rápidas atualizadas: Pergunte à IA, Convênios atendidos, Especialidades atendidas, Médicos atendidos, Disponibilidade, Orçamento, Agendar (se habilitado), Cobertura de procedimentos, Cancelar agendamento, Reagendar, Lista inteligente. Opções mudam conforme a conversa tenha ou não requisição | CONV-28 | Aplicado no mockup |
| MK-18 | Painel do Copilot | Tela de confirmação do dado identificado na conversa (convênio, especialidade, médico, procedimento), editável, ou campo para o agente informar | CONV-28 | Aplicado no mockup |
| MK-19 | Cancelar / Reagendar | Lista das agendas do paciente para o agente cancelar ou reagendar | CONV-28 | Aplicado no mockup |
| MK-20 | Requisição (Saúde) | Indicadores visuais: OCR, sem cobertura + valor particular, médico fora da especialidade/corpo clínico, convênio/plano não atendido (valores particulares), procedimento/especialidade não realizado, modalidade não realizada, produto/serviço não coberto + valor particular | REQ-SAÚDE | Aplicado no mockup |
| MK-21 | Requisição (Saúde) | Sugestão: selo do **nível de triagem** (Coleta / Pré-validada / Validada completa) e motivo do transbordo | REQ-SAÚDE | Sugestão — confirmar |
| MK-22 | Detalhes do contato | **Remover o seletor Saúde/Negócios**; o modelo da requisição vem do tipo de organização | ORG-TIPO, CONV-35 | Aplicado no mockup |
| MK-23 | Requisição | Trocar "Salvar rascunho" e "Enviar para a Agenda de Serviços" por **Salvar** e **Editar**; com Agenda de Serviços habilitada, a requisição salva é consumida automaticamente | CONV-35 | Aplicado no mockup |
| MK-24 | Timeline da conversa | Quebra de protocolo com nº, data, status, **motivo de encerramento** e **tag de conversão** | CONV-37 | Aplicado no mockup |
| MK-25 | Histórico do contato | **Busca por palavra** no histórico | CONV-37 | Aplicado no mockup |
| MK-26 | Encerrados | **Remover o botão Reabrir atendimento** (conversa encerrada não reabre) | CONV-38 | Aplicado no mockup |
| MK-27 | Tela de encerramento | Tag de conversão **somente seleção** (remover a criação de tag digitando nome novo) | CONV-38 | Aplicado no mockup |
| MK-28 | Fila de atendimento | **Modo seleção** com caixas nos cards, Selecionar todas/filtradas e **Encerrar selecionadas** (motivo, tag, mensagem opcional, confirmação com quantidade) | CONV-40 | Aplicado no mockup |
| MK-29 | Encerrar na Entrada | Encerramento sem aceitar com **lista própria de motivos** (spam, engano, duplicada…) | CONV-39 | Aplicado no mockup |
| MK-30 | Filas de atendimento (card da conversa) | Card com 3 linhas: **nome do contato**; **última mensagem do contato** (até 2 linhas); **ícone + nome do canal de entrada** | CONV-08 a 12 | Aplicado no mockup |
| MK-31 | Contatos & Empresas (lista) | Coluna **Ações** com ícones Ligar, Enviar e-mail, Iniciar conversa e Criar Flow; nova coluna só com o ícone 👁 Visualizar card completo. Empresas: Ligar, Enviar e-mail e Criar Flow + 👁 | CTT-01 | Aplicado no mockup (v1.2.0) |
| MK-32 | Card completo do contato (Profissional) | **Remover o bloco de mobilidade** (atividade de aplicativo, plataformas e veículo) | CTT-11 | Já atendido (o bloco não existe no mockup) |
| MK-33 | Card completo do contato (Redes sociais) | Trocar a chave manual "Telegram ativo" por **indicação de canal validado**; o selo só aparece após a validação | CTT-12 | Aplicado no mockup (v1.2.0) |
| MK-34 | Card completo da empresa | Seções **Contatos da empresa** (lista com atalho para cada card) e **linha do tempo da empresa** (soma das atividades dos contatos) | CTT-23 | Aplicado no mockup (v1.2.0) |
| MK-35 | Card completo do contato (Profissional) | Quando a empresa não existe, botão **Cadastrar empresa** com o nome já preenchido | CTT-24 | Aplicado no mockup (v1.2.0) |
| MK-36 | Documentos (contato e empresa) | Tipo de documento por lista configurável (Saúde ou Negócios), **data de validade** com alerta de vencimento e indicação de acesso restrito | CTT-22 | Aplicado no mockup (v1.2.0) |
| MK-37 | Incluir atividade (Automação) | Aviso de que WhatsApp fora da janela usa template e de que mensagem promocional exige consentimento | CTT-21 | Aplicado no mockup (v1.2.0) |
| MK-38 | Produtos e Serviços | Posição de estoque **opcional** (configuração separada para produtos e serviços): sem estoque, somem campo, coluna, indicador e selo Baixo; limite de estoque baixo por item | PRD-04, PRD-07 | Aplicado no mockup (v1.2.0) |
| MK-39 | Políticas de desconto e formas de pagamento | Desconto por forma de pagamento; validade (de/até) nas políticas; teto de desconto manual por perfil com aprovação do supervisor; teto da soma configurável | PRD-09, 10, 11 | Aplicado no mockup (v1.2.0) |
| MK-40 | Conversas e Atendimentos (geral) | **Retirar a unidade de negócio**: filtro "Unidades de negócio" da fila, unidade nos dados da conversa, destino "Unidade" na transferência e menção a unidades no perfil do agente e no Copilot, filtro "Unidade" em Minhas tarefas (Flows). Manter só a unidade de atendimento nas preferências de agenda da requisição e na Agenda de Serviços | ORG / CONV-08, 11, 35 | Aplicado no mockup (v1.2.0) |
| MK-41 | Flows (kanban de oportunidades) | Visão Global só com permissão; botão de ações no canto superior direito do card (Ligar, Iniciar conversa, Enviar e-mail); trava de mudança de etapa com checklist pendente (exceto Ganho/Perdido); motivo da perda; % de evolução em cada etapa | FLW-02, 03, 04 | Aplicado no mockup (v1.2.0) |
| MK-42 | Flows (processos) | Trava de mudança de etapa com checklist pendente; encerramento como Encerrado, Encerrado com pendência ou **Cancelado** (substitui "perdido") com motivo de cancelamento; indicador "Cancelados" | FLW-05, 06 | Aplicado no mockup (v1.2.0) |
| MK-43 | Flows (card completo) | Bloco **Requisição e agendamento** (dados da requisição, arquivos recebidos e enviados, resultado do agendamento com procedimentos/serviços em Saúde); botão de ações e % de evolução no cabeçalho; notificação ao atribuído no checklist | FLW-07, 08 | Aplicado no mockup (v1.2.0) |
| MK-44 | Flows (Minhas tarefas) | Filtro **Atribuídas**; colunas Atrasadas/Vencidas, Hoje, Esta semana, Próxima semana, Mês, Todos; novo card da tarefa (tarefa + caixa, tag Flow, funil, título do flow, atribuído por com data/hora, contato com ver card, ver card do flow); fechar card volta para Minhas tarefas | FLW-15 | Aplicado no mockup (v1.2.0) |
| MK-45 | Listas Inteligentes (construção) | Bloco **Design da lista** em 4 blocos (Título com cores, degradê, validade, título e apresentação; Produtos; Total e botão; Cross-selling) e landpage com o design aplicado; cross-selling com quadros a 50% do tamanho, após o total | LST-14 | Aplicado no mockup (prévia v1.3.0) |
| MK-46 | Listas Inteligentes (construção) | Botão **Cancelar e voltar** com confirmação de descarte | LST-02 | Aplicado no mockup (prévia v1.3.0) |
| MK-47 | Listas Inteligentes | Status Expirada, busca e filtro; landpage "Oferta encerrada"; aprovação de desconto acima do teto; saldo de estoque; consentimento e exclusões no público; template de marketing | LST-01 a 06 | Aplicado (v1.3.0) |
| MK-48 | Listas Inteligentes | Envio individual (conversa, card do contato, card do flow); Encerrar oferta; landpage com nome do cliente; contexto da lista no chat; pedido cria/atualiza oportunidade no Flow; métricas de conversão, valor e itens mais escolhidos | LST-07 a 13 | Aplicado (v1.3.0) |
| MK-49 | Central de Disparos (painel) | Filtros por categoria e responsável; custo do período; busca e ordenação nas tabelas; exportar com permissão; abrir card/conversa a partir do contato; reenviar para falhas; trocar {unidade} por {empresa} nos modelos | DSP-01 a 05, 09 | Aplicado (v1.3.0) |
| MK-50 | Central de Disparos (passo 3 · e-mail) | Botão-filtro **Básico / Avançado**; Básico com bloco de **assinatura**; Avançado com modelo pronto, editor por blocos (incl. Oferta da lista) e importar HTML; prévia computador/celular/escuro e checagens | DSP-09 | Aplicado (v1.3.0) |
| MK-51 | Central de Disparos (criar) | Salvar rascunho em qualquer passo; Perdido/Cancelado fora do público; aprovação do supervisor acima do volume; funil de listas com acessos e pedidos e botão Ver lista | DSP-06 a 12 | Aplicado (v1.3.0) |
| MK-52 | Menu e Conversas | **Retirar o módulo Caixa de Correio**; nova fila **Meus E-mails** ao lado de Inativos (lidos/não lidos), filtros Enviados e Encerrados, tags de e-mail e busca | EML-01, 07, 08 | Aplicado (v1.3.0) |
| MK-53 | Conversas (e-mail) | Identificação pelo e-mail; remetente não cadastrado com pergunta "Salvar contato?"; salvar com validação de contato existente e unificação; e-mail coletivo com escolha do contato | EML-02 a 05 | Aplicado (v1.3.0) |
| MK-54 | Cadastros e encerramento | Tipo de e-mail Individual/Coletivo no card do contato e da empresa; motivos de encerramento filtrados pelo canal (com motivos de e-mail) | EML-05, 06, CONV-38 | Aplicado (v1.3.0) |
| MK-55 | Configurações › Canais › E-mail | Canais por domínio (Doctorbot, Conectant); status do domínio; contas individuais por usuário (vão para Meus E-mails); contas coletivas com canal de Entrada (distribuição automática se habilitada; ao responder, vai para Minhas Conversas até o encerramento) e usuários que visualizam/respondem; selo do canal e da conta coletiva na fila e na conversa; filtro por conta em Meus E-mails | EML-11 | Aplicado (v1.3.0) |
| MK-56 | Agenda de Serviços (novo módulo Business) | Página central com filtros, painel de 7 indicadores, cards das agendas com ações, IA de Agendamento conversacional; visualização dia/semana/mês com ações e cancelamento em lote; criação/configuração de agenda | AGD-01 a 07 | Aplicado no mockup (prévia v1.3.0) |
| MK-57 | Conversas (e-mail) | Coletivas: aceite/distribuição leva para Meus E-mails, protocolo exclusivo do usuário e volta à Entrada após encerrar; individuais ficam em Recebidos até encerrar e depois só em Enviados/Encerrados; filtro Todos/Não lidos/Lidos | EML-01, 12 | Aplicado (v1.4.0) |
| MK-58 | Conversas › Novo e-mail | De (conta), Para com contatos e vários destinatários, Cc e Cco; modal de e-mail não cadastrado (nome, celular, CPF) com busca por similaridade, novo contato com relacionamento obrigatório ou salvar e-mail no contato encontrado | EML-13, 14 | Aplicado (v1.4.0) |
| MK-59 | Conversas (e-mail) | Botão de tag do e-mail no cabeçalho, ao lado da tag da conversa, só no canal e-mail | EML-08 | Aplicado (v1.4.0) |
| MK-60 | Fila Meus E-mails | Botões Tags (com busca) e Conta lado a lado abaixo de Recebidos/Enviados/Encerrados | EML-01, 08 | Aplicado (v1.4.0) |
| MK-61 | Agenda de Serviços (painel) | Indicador Confirmados com cancelou/reagendou e sem resposta; filtro Amanhã; cards alinhados (linha de renovação reservada) | AGD-02 | Aplicado (v1.4.0) |
| MK-62 | Agenda de Serviços (configuração) | Prioridade por horário na grade completa, com vários serviços por horário; correção do retorno ao topo ao clicar em ações | AGD-07 | Aplicado (v1.4.0) |
| MK-63 | Agenda de Serviços (configuração) | Bloco Confirmação e Lembretes com modais de confirmação (WhatsApp, prazo, template) e lembretes (canal, minutos, template ou mensagem) | AGD-08 | Aplicado (v1.4.0) |
| MK-64 | Conversas / Agenda de Serviços | Fila Confirmações e Lembretes com exemplos (gerente em Minhas Conversas; sem gerente na Entrada); notificação ao profissional em novo agendamento e alertas | AGD-09, 10 | Aplicado (v1.4.0) |
| MK-65 | Agenda de Serviços | Retirar a IA de Agendamento; botão Relatórios (ocupação, receita, histórico de ocupação com gráfico, confirmações) | AGD-04, 11 | Aplicado (v1.4.0) |
| MK-66 | Agenda de Serviços | Acesso por permissionamento (selo e tela de acesso restrito) | AGD-12 | Aplicado (v1.4.0) |
| MK-67 | Agenda de Serviços (painel) | Card Confirmados com botão 👁 no canto superior direito e modal (agendados, confirmados, reagendados, cancelados, sem resposta) no lugar das linhas; cards do painel menores e mais clean | AGD-02 | Aplicado (v1.4.1) |
| MK-68 | Listas Inteligentes | Bloco Forma de pagamento (regras PRD-09 ou escolha manual) na construção, com prévia; na landpage, formas de pagamento abaixo do total | LST-15 | Aplicado (v1.5.0) |
| MK-69 | Listas Inteligentes (construção) | Cross-selling em dois blocos: Produtos/Serviços associados (com Incluir todos) e Incluir produtos (busca no catálogo) | LST-04 | Aplicado (v1.5.0) |
| MK-70 | Contatos & Empresas (card da empresa) | Campo Porte da empresa (0–10, 10–20, 20–50, 50–100, 100–200, acima de 200, acima de 1000); filtro de porte das Listas usa o cadastro | CTT-23, LST-05 | Aplicado (v1.5.0) |
| MK-71 | Conversas (Copilot, organização Negócios) | Painel de ações rápidas Business (Orçamento Inteligente, Orçamento PDF, Lista Inteligente, Agendar, Cancelar, Reagendar, Fechar pedido), Pergunte à IA nas regras de Configurações | CPB-24 a 26 | Aplicado (v1.6.0) |
| MK-72 | Configurações › Orçamento Inteligente | Logotipo, validade padrão, contato que assina, pagamento, chatbot, notificação; categorias com título, mensagem e design; exemplo | ORC-01, 02 | Aplicado (v1.6.0) |
| MK-73 | Landpage do Orçamento Inteligente | Itens em linhas, total, Quero esta oferta, formas de pagamento, contato criador, chatbot; prévia celular/computador | ORC-03, 04 | Aplicado (v1.6.0) |
| MK-74 | Orçamento PDF | Prévia do PDF com botões clicáveis WhatsApp (wa.me) e atendimento | ORC-07 | Aplicado (v1.6.0) |
| MK-75 | Flow / Conversa / Sino | Bloco Orçamentos no card da oportunidade (enviar e ver visualizações); evento na conversa; notificação na primeira abertura | ORC-05, 06 | Aplicado (v1.6.0) |
| MK-76 | Requisição Business | Volta no modo Negócios, com CPF, data de nascimento, categoria da requisição e rodapé Editar · Salvar · Ações (Orçamento Inteligente, Orçamento, Aprovar orçamento); Flow automático no funil da categoria | CPB-10, 27, ORC-08 | Aplicado (v1.6.0) |
| MK-77 | Configurações | Categorias de requisição (funil e categoria do orçamento) e seletor de tipo de organização para o mockup | CPB-27, ORG-TIPO | Aplicado (v1.6.0) |
| MK-78 | Copilot Business | Botões revisados: Orçamento Inteligente e Orçamento enviam direto ao cliente; Disponibilidade (com modal de serviços sem requisição), Agendar (opção aceita), Lista Inteligente, Sugestão de oferta (cria requisição e Flow ao enviar); saem Cancelar, Reagendar e Fechar pedido | CPB-24, 25, 28 a 30 | Aplicado (v1.7.0) |
| MK-79 | Dashboards › Visão rápida (Business) | Indicadores sem gráfico (Atendimento e Conversão) e quatro evolutivas com Dia/Mês | DSB-01 a 03 | Aplicado (v1.7.0) |
| MK-80 | Dashboards › Atendimento (Business) | Top 10 com Ver todos: agentes, filas, motivos e tags de conversão; origem das conversas | DSB-04, 09 | Aplicado (v1.7.0) |
| MK-81 | Dashboards › Vendas (Business) | Sete indicadores, ranking de fechamentos com valor, funis por quantidade e por valor em faixas de 10% com legenda de perdidas e canceladas | DSB-05 a 08 | Aplicado (v1.7.0) |
| MK-82 | Dashboards › Conversas (Business) | Coluna e resumo de origem da conversa; sem filtro de unidade | DSB-09 | Aplicado (v1.7.0) |
| MK-83 | Fila Meus E-mails | Ícone Buscar ao lado de Tags e Conta, com campo de texto que filtra os e-mails (assunto, remetente, texto, respostas, tags, contato) e contador de resultados | EML-01, 15 | Aplicado (v1.7.2) |
| MK-84 | Agenda de Serviços | Vários profissionais por agenda (chips na configuração); campo Profissional no agendamento; profissional exibido no horário, no card e no filtro; notificação ao profissional escolhido | AGD-07, 10, 13 | Aplicado (v1.8.0) |
| MK-85 | Flows | Seletor Minhas agendas ao lado de Minhas tarefas: agendas em que o usuário é profissional, Só os meus / Agenda completa, indicadores e visualização da agenda com as ações | FLW-20, AGD-12 | Aplicado (v1.8.0) |
| MK-86 | Agenda de Serviços (configuração) | Verificação de conflito de horário do profissional entre agendas: aviso abaixo dos profissionais e bloqueio do salvar com modal; dados do mockup ajustados (Demonstrações em ter/qui) | AGD-14 | Aplicado (v1.8.1) |
| MK-87 | Detalhes do contato | ~~Seletor **Saúde · Business** no cabeçalho~~ · **retirado na v2.3.0** (MK-110); a troca de modo fica em Configurações › Organização | ORG-TIPO, MK-22 | Aplicado (v1.9.0) |
| MK-88 | Requisição Business | Botão **Preferências** (data preferida, dias da semana, período, profissional) com selos de resumo | CPB-31 | Aplicado (v1.9.0) |
| MK-89 | Requisição (Saúde e Business) | **Salvamento automático** como padrão (sem chave desde a v1.9.1) e status "Salvo automaticamente às…"; sem Editar/Salvar quando ligado; Flow criado/atualizado automaticamente no Business | CONV-43 | Aplicado (v1.9.0) |
| MK-90 | Produtos e Serviços | Rótulo **Valor** (produtos) e **Valor unitário** (serviços) passa a ser **Valor Padrão** na lista e no cadastro | PRD-01, 03, 04 | Aplicado (v1.9.2) |
| MK-91 | Marca e menu | Nome **doctorbot** → **doctorsale** (marca, rodapé, links); menu reordenado: Conversas & Atendimentos · Contatos e Empresas · Flows · **Minhas Tarefas** · Produtos e Serviços · Listas Inteligentes · **Agenda de Serviços** · **Cobranças** · Central de Disparos · Dashboards · Configurações | MENU | Aplicado (v2.1.0) |
| MK-92 | Minhas Tarefas (menu) | Acesso rápido que espelha a aba Minhas tarefas do Flows | FLW-15 | Aplicado (v2.1.0) |
| MK-93 | Cobranças | Tela **meramente ilustrativa** (indicadores e tabela de títulos), sem requisitos; só para demonstração | COB-01 | Aplicado (v2.1.0) |
| MK-94 | Chat interno | Ferramenta na parte inferior do menu: conversa entre usuários com texto, áudio, arquivos, fotos, imagens e vídeos | CHT-01 | Aplicado (v2.1.0) |
| MK-95 | Card do contato › Profissional | Botão **Incluir Tag Profissional** como primeiro item, com as tags exibidas ao lado, da esquerda para a direita | CTT-28 | Aplicado (v2.1.0) |
| MK-96 | Card do contato › Qualificação | **Tags do contato** após Relacionamento, com botão **Incluir Tag do Contato** à esquerda e as tags ao lado | CTT-17, CTT-29 | Aplicado (v2.1.0) |
| MK-97 | Card do contato | Botão **Agendar serviço** ao lado de Criar flow, com modal: serviço, profissional, Preferências (as mesmas da requisição) e conversa com a IA; a IA mostra a **opção mais rápida** e a **opção mais vantajosa** (conforme as preferências), cada uma com Agendar, Nova opção e Cancelar | CTT-30 | Aplicado (v2.1.0) |
| MK-98 | Conversas › cabeçalho do contato | **+ Tag Contato** (cor única teal) e, em linha separada, **+ Tag Profissional** (cor única roxa); botões e fontes menores | CTT-28, 29 | Aplicado (v2.1.0) |
| MK-99 | Conversas › Informações do contato | Campo **Atividade** retirado; ordem dos campos igual à do card do contato | CTT-11 | Aplicado (v2.1.0) |
| MK-100 | Requisição | Cabeçalho do contato mantido e preenchido conforme a requisição; dois campos por linha; ícone de **ver card completo** no campo Nome; faixa de salvamento automático retirada; **Editar** e **Salvar** no rodapé ao lado de Ações, com aviso ao sair sem salvar | CONV-35, CONV-44 | Aplicado (v2.1.0) |
| MK-101 | Requisição Business | Blocos **Produtos e Serviços** e **Formas de pagamento** com fundo cinza leve; valor total em azul bem claro | CPB-10 | Aplicado (v2.1.0) |
| MK-102 | Agenda de Serviços | Módulo renomeado de Agenda.IA para **Agenda de Serviços** (menu, título e configurações); botão Health retirado do filtro | AGD | Aplicado (v2.1.0) |
| MK-103 | Agenda de Serviços (visualização) | Ícone de **ver card completo do contato** ao lado do nome do contato no horário agendado | AGD-05 | Aplicado (v2.1.0) |
| MK-104 | Agenda de Serviços (lembretes) | Modal de lembrete mostra o **modelo do template aprovado** escolhido | AGD-08 | Aplicado (v2.1.0) |
| MK-105 | Agenda de Serviços (agendar) | Modais de agendamento usam os **dados da requisição** (contato, serviço e preferências) | AGD-06, CTT-30 | Aplicado (v2.1.0) |
| MK-106 | Flows | Ícone retirado do seletor **Minhas agendas** (fica só o texto) | FLW-20 | Aplicado (v2.1.0) |
| MK-107 | Flows › Minhas tarefas | Três modos de visualização: **cards**, **lista** e **calendário** (mês, com navegação) | FLW-21 | Aplicado (v2.1.0) |
| MK-109 | Central de Cobranças | Página mockup da carteira de clientes (ver COB-01), fora de requisitos e de Configurações | COB-01 | Aplicado (v2.2.0) |
| MK-108 | Marca | Nome do projeto: **DoctorSale** | — | Aplicado (v2.1.0) |
| MK-110 | Conversas · Detalhes do contato | Retirado o seletor **Saúde · Business** (e o selo) do cabeçalho; o modo muda só em Configurações › Organização | ORG-TIPO | Aplicado (v2.3.0) |
| MK-111 | Contatos · card completo | Retirado o ícone do campo **Idade**; os botões de incluir tag (Qualificação e Profissional) passam a abrir o menu acima do painel, marcando e desmarcando tag do contato e tag profissional | CTT, tags (v2.1.0) | Aplicado (v2.3.0) |
| MK-112 | Flows | Filtro **Tag do Flow** (Oportunidade ou Processo) na página principal | FLW-26 | Aplicado (v2.3.0) |
| MK-113 | Card do Flow · cabeçalho | Tipo do flow separado do nome; **Funil:** ou **Processo:** antes do nome; **Evolução:** antes do %; fontes maiores; botão **Ações** maior, no canto direito, abrindo modal (Ligar, Iniciar conversa, Enviar e-mail) | FLW-23 | Aplicado (v2.3.0) |
| MK-114 | Card do Flow · checklist | Sem atribuição de usuário; modal de conclusão com informações e anexos (opcionais); clique no item concluído mostra os dados; botão **Item Personalizado de Check List** (pessoal, não bloqueia a etapa) | FLW-22 | Aplicado (v2.3.0) |
| MK-115 | Card do Flow · campos | **Status do flow** (em andamento ou atrasado) com a **data de conclusão** ao lado da Etapa; campo **Previsão de Fechamento** abaixo | FLW-23 | Aplicado (v2.3.0) |
| MK-116 | Card do Flow · checklist | Botão **Editar**: observações e anexos com data e horário; histórico acessível na linha do tempo depois da mudança de etapa | FLW-24 | Aplicado (v2.3.0) |
| MK-117 | Card do Flow | Botão **Editar requisição** (abre a requisição da conversa em modo edição, CONV-44) e **Editar orçamento** em cada orçamento | FLW-25 | Aplicado (v2.3.0) |
| MK-118 | Minhas Tarefas | Seletor **Minhas tarefas · Minhas agendas**, com a mesma visão de Flows | FLW-20 | Aplicado (v2.3.0) |
| MK-119 | Copilot Business | Ícone em botão de fundo branco do tamanho do enviar; **Pergunte à IA** responde só na linha do tempo | CPB-33, CONV-29 | Aplicado (v2.3.0) |
| MK-120 | Copilot Business | Ações rápidas: orçamentos com validação da requisição, disponibilidade (primeiro horário, nova opção, finalizar), agendar com dados do contato, lista com marcação, sugestão de oferta por histórico | CPB-24 a 32 | Aplicado (v2.3.0) |

---

## 6. Registro de consolidações
| Data | Entrada original | Decisão |
|------|------------------|---------|
| 2026-11-25 | "Enviando uma resposta rápida" + "editando e usando minhas respostas rápidas" | Separados por escopo: CONV-24 (enviar) e CONV-25 (gerenciar). |
| 2026-11-25 | "Iniciando um Flow pelo Copilot" | Mantido só em Flows (CONV-34), com referência no grupo Copilot. |
| 2026-11-26 | Início de ligação SIP / WhatsApp Call pelo botão Iniciar | Fluxo de início descrito em CONV-03 e MK-02; CONV-16/17 detalham a ligação em si. |
| 2026-11-26 | MK-02 original (renomear botão ✓ para "Aceitar conversa") | Substituído pela instrução do usuário: botão Iniciar em Filas de atendimento. |
| 2026-11-26 | Aceite manual (CONV-04) x distribuição automática (CONV-08) | Aceite manual só em filas/canais não distribuídos; distribuídas caem direto em Minhas Conversas. |
| 2026-11-26 | Novo item: botão de enviar e-mail | Criado CONV-41 no grupo Mensagens e conteúdos + MK-10. |
| 2026-11-26 | Novo item: usar respostas do Copilot para novas ações/validações | Criado CONV-42 no grupo Copilot + MK-16. |
| 2026-11-26 | Ação "Cobertura de convênio" do mockup | Substituída por "Convênios atendidos"; cobertura fica em "Cobertura de procedimentos". |
| 2026-11-26 | Conceito da requisição (Health) | Registrado como REQ-SAÚDE na seção Conceitos; CONV-35 detalhará a criação. |
| 2026-11-26 | Responsável do card em conta nomeada | Sempre o gerente de contas; histórico registra o agente criador. Alterar gerente de contas só com permissão (ajuste em CONV-10 e MK-09). |
| 2026-11-26 | Seletor Saúde/Negócios na requisição | Removido: o tipo de organização é definido na ativação (ORG-TIPO) e vale para requisição, Copilot e agenda. |
| 2026-11-26 | Rascunho de requisição | Removido: apenas Salvar e Editar; Agenda de Serviços habilitada consome a requisição automaticamente. |
| 2026-11-26 | Reabrir atendimento (mockup) | Removido: conversa encerrada não reabre; retorno do contato abre novo protocolo. |
| 2026-11-26 | CTT-25 (ações rápidas no card) | Consolidado em CTT-01 (lista) e CTT-08 (card). |
| 2026-11-26 | Bloco de mobilidade em Dados profissionais | Retirado (MK-32). |
| 2026-11-26 | Catálogo de procedimentos e regras de Saúde | Ficam no módulo Agenda de Serviços; Produtos e Serviços vale para Negócios e é complementar em Saúde. |
| 2026-11-26 | Unidade de negócio | Fora da primeira versão: não é usada em conversas, filas, distribuição, transferências, contatos nem filtros. Só existe **unidade de atendimento**, cadastrada na Agenda de Serviços para clientes com várias unidades (MK-40). |
| 2026-11-27 | Caixa de Correio (módulo MAIL) | **Removida.** E-mail vira canal de atendimento na fila **Meus E-mails** (EML); motivos de encerramento passam a ter associação por canal; e-mail do contato ganha tipo Individual/Coletivo. |
| 2026-11-28 | IA de Agendamento no módulo Agenda de Serviços | **Retirada.** O módulo passa a ter foco em gestores/supervisores, com Relatórios; o agendamento dos contatos segue pelas Conversas (Copilot e requisição). |
| 2026-11-28 | Coletivas em Minhas Conversas (EML-11) | Ajustado: coletivas aceitas ou distribuídas vão para **Meus E-mails** do usuário (EML-12). |
| 2026-11-28 | Painel do Copilot Business (CPB) | Botões definidos pelo usuário (Orçamento Inteligente, Orçamento PDF, Lista Inteligente, Agendar, Cancelar, Reagendar, Fechar pedido); consultas de catálogo, estoque, pagamento, comparação, cross-sell e resumo passam para o Pergunte à IA; CPB-03 consolidado em CPB-24/25. |
| 2026-11-28 | Painel do Copilot Business (revisão) | Botões: Orçamento Inteligente, Orçamento, Disponibilidade, Agendar, Lista Inteligente, Sugestão de oferta. Saem Cancelar, Reagendar e Fechar pedido (CPB-26). Orçamentos passam a ser enviados direto ao cliente. |
| 2026-11-28 | Agenda com vários profissionais (AGD-13) | Cada horário agendado para um cliente fica com um único profissional; nunca dois profissionais no mesmo horário. Capacidade por agenda. |
| 2026-11-28 | Profissional em várias agendas (AGD-14) | Permitido só sem sobreposição de horário; o salvar da agenda é bloqueado se houver conflito. |
| 2026-11-28 | Seletor Saúde/Business nos Detalhes do contato (MK-22) | Volta **só no mockup** para validar os processos das duas versões; na plataforma o tipo continua definido na ativação (ORG-TIPO). |
| 2026-11-28 | Salvar e Editar da requisição (CONV-35, CPB-10, MK-23) | Substituídos pelo **salvamento automático** como padrão do sistema (CONV-43). |
| 2026-11-30 | Nome do projeto | Projeto passa a se chamar **DoctorSale** (por alguns minutos o nome foi "Plataforma Doctorbot 2027", substituído no mesmo dia). |
| 2026-11-30 | Fechamento da versão Business | Mockup **v2.0.0 · Business** fechado; documentação com seção 7 (escopo fechado e ponto de retomada da Saúde). |
| 2026-12-01 | Salvamento automático da requisição (CONV-43) | Substituído por **Editar e Salvar** no rodapé com aviso ao sair sem salvar (CONV-44). |
| 2026-12-01 | Agenda.IA | Módulo renomeado para **Agenda de Serviços**. |
| 2026-12-01 | Tags do contato | Duas famílias com cores únicas: **Tag Contato** (teal) e **Tag Profissional** (roxa), ambas configuráveis. |
| 2026-12-01 | Copilot e Configurações | Fechados nas seções 8 e 9 deste documento. |
| 2026-12-02 | Ajustes finais do mockup (v2.3.0) | Aplicados MK-110 a MK-120. Itens que conflitam com regras anteriores estão na seção 10 para decisão item a item. |
| 2026-11-26 | Motivo de encerramento em ligações | Ligações usam a mesma tela padrão de motivo de encerramento dos demais canais (CONV-38). |

---

## 7. Versão fechada · Business e ponto de retomada da Saúde

**Versão:** DoctorSale · mockup **v2.0.0 · Business** · fechada em **2026-11-30**. O mockup abre no modo **Business**; o seletor Saúde/Business segue em Configurações › Organização (só mockup, ORG-TIPO; retirado dos Detalhes do contato na v2.3.0). Esta versão consolida MK-01 a MK-90 e não traz funcionalidade nova em relação à v1.9.2, apenas o novo nome e o selo de versão.

### 7.1 Escopo fechado (Business)
| Área | Itens | Situação |
|------|-------|----------|
| Conversas e Atendimentos | CONV-01 a CONV-43 (Copilot Business em CPB) | Fechado |
| Contatos & Empresas | CTT-01 a CTT-27 | Fechado |
| Produtos e Serviços | PRD-01 a PRD-12 (Valor Padrão, MK-90) | Fechado |
| Flows | FLW-01 a FLW-19 | Fechado |
| Listas Inteligentes | LST-01 a LST-15 | Fechado |
| Central de Disparos | DSP-01 a DSP-12 | Fechado |
| E-mail (fila Meus E-mails) | EML-01 a EML-15 | Fechado |
| Orçamento Inteligente e PDF | ORC-01 a ORC-08 | Fechado |
| Copilot Business | CPB-01 a CPB-30 | Fechado |
| Dashboards Business | DSB-01 a DSB-09 | Fechado |

### 7.2 Pontos ainda em validação dentro do Business (não bloqueiam o fechamento)
- **Agenda de Serviços Business:** AGD-01 a 03 e 05 a 14 e **FLW-20** (Minhas agendas) seguem "Em validação (mockup)"; **CPB-31** (preferências de agenda na requisição) idem.
- **ORC-09:** relatório de orçamentos, apenas sugestão.
- **Lacunas conhecidas entre o documento e o mockup:** campo "Lembrar em" ao enviar para pendentes (CONV-12) e confirmação do "Encerrar selecionadas" (CONV-40) a conferir na tela.

### 7.3 Ponto de retomada da **Saúde** (a partir daqui)
Ao retomar a Saúde, partir do mockup v2.0.0 (alternar para Saúde no seletor) e tratar, nesta ordem sugerida:
1. **MK-21 (pendente de confirmação):** selo do nível de triagem (Coleta, Pré-validada, Validada completa) e motivo do transbordo na requisição Saúde (REQ-SAÚDE).
2. **Copilot Saúde:** revisar o painel de ações (convênios, especialidades, médicos, disponibilidade, orçamento, agendar, cobertura, cancelar, reagendar, lista inteligente) no mesmo padrão da revisão feita no Copilot Business, mais as configurações do Copilot Saúde.
3. **Agenda de Serviços Saúde (modelo Health, a definir):** tabela de procedimentos (TUSS), tabela padrão de particulares, coberturas por convênio e plano, regras de negócio da clínica e **cadastro das unidades de atendimento**.
4. **Valores de tabela em Produtos e Serviços (Saúde):** o **Valor Padrão** (PRD-03) convive com os valores das tabelas de cobertura e de particulares definidos na Agenda de Serviços Saúde.
5. **Requisição Saúde:** confirmar o salvamento automático (CONV-43) e a leitura da Agenda de Serviços habilitada; indicadores visuais (MK-20) já aplicados.
6. **Dashboards Saúde:** versão do módulo para Saúde (com filtro de unidade de atendimento), hoje só Business (DSB).
7. **Demais módulos com variação Saúde:** dados de saúde no contato (CTT-10), documentos (CTT-22), Flows (bloco Requisição e agendamento, FLW-07) e Listas Inteligentes com procedimentos (LST-11).

**Arquivo do mockup fechado:** artifact **DoctorSale** (v2.0.0) e arquivo HTML autônomo enviado em 2026-11-30.

---

## 8. Copilot · comportamento e recursos (fechado em 2026-12-01)

### 8.1 Comportamento comum (Saúde e Business)
- **Onde:** botão ✨ ao lado do Enviar, no campo de resposta; painel com **Pergunte à IA** e botões de ação rápida (CONV-28).
- **Reconhece o contexto:** com **requisição**, usa os dados dela; sem requisição, procura a informação na conversa e, se não achar, pede ao agente.
- **Confirma antes de agir:** mostra o que identificou (convênio, serviço, item) para o agente **confirmar ou editar**.
- **Rascunho "só você vê"** com **fontes**; botões **Descartar · Editar · Enviar ao cliente**; **Nova opção** com ajustes (mais curta, formal, empática); botões **Nova busca · Agendar · Confirmar** nas mensagens enviadas pela IA (CONV-29, 30, 42).
- **Sugestão espontânea** acima do campo, com **Usar resposta** ou dispensar.
- **Regras fixas (CPB-22):** nunca envia sem o agente; preços só do catálogo e das políticas; sempre com fonte; uso registrado na linha do tempo; **limita-se às regras de Configurações**.
- **Agendar e Disponibilidade:** sempre partem dos **dados da requisição** (serviço, preferências e profissional). Sem requisição, o Copilot pede o serviço. A resposta traz **duas opções**: a **mais rápida** (primeiro horário livre) e a **mais vantajosa** (primeiro horário conforme as preferências), cada uma com **Agendar · Nova opção · Cancelar**. O mesmo modelo vale para o botão **Agendar serviço** do card do contato (CTT-30).
- **Fluxos criados pelo Copilot:** orçamento e agendamento criam ou atualizam o card no Flow (CONV-34, ORC-08); a validação final é sempre do agente.

### 8.2 Business (definido e aplicado)
| Botão | O que faz | ID |
|-------|-----------|----|
| Orçamento Inteligente | Monta a landpage com os itens da requisição e envia o link; sem requisição, monta a requisição pela conversa e pede validação do agente; cria/atualiza o Flow | CPB-24 |
| Orçamento (PDF) | Mesmo fluxo, com o PDF de botões clicáveis (texto do envio em validação, D-05) | CPB-25 |
| Disponibilidade | Mais rápida e mais vantajosa (se houver preferências); senão o primeiro horário; enviar, nova opção, finalizar | CPB-28 |
| Agendar | Conclui com os dados do contato; indica o que falta preencher; notifica o profissional | CPB-29 |
| Lista Inteligente | Mostra as listas disponíveis e envia as **marcadas** (não gera Flow no envio) | CPB-32, LST-13 |
| Sugestão de oferta | Até 3 produtos pelo histórico de compra, em texto; o agente insere na requisição se o cliente aceitar | CPB-30 |
| Pergunte à IA | Resposta **só na linha do tempo**, nunca enviada direto ao contato; catálogo, estoque, pagamento, comparação, cross-sell e resumo do cliente, dentro das regras de Configurações | CPB-01 a 08, CONV-29 |

### 8.3 Saúde (definido; revisão do painel fica para a retomada da Saúde)
- **Ações:** Pergunte à IA · Convênios atendidos · Especialidades atendidas · Médicos atendidos · Disponibilidade · Orçamento · Agendar (se habilitado) · Cobertura de procedimentos · Cancelar agendamento · Reagendar · Lista inteligente (CONV-28, MK-17).
- **Requisição REQ-SAÚDE:** três níveis de triagem e indicadores visuais (OCR, sem cobertura, médico fora da especialidade, convênio não atendido, procedimento ou modalidade não realizados) alimentam as respostas do Copilot.
- **Em aberto para a Saúde:** revisar o painel no mesmo padrão do Business (quais botões ficam e quais viram Pergunte à IA), MK-21 e os cadastros da Agenda de Serviços (Saúde).

### 8.4 Configurações do Copilot (CPB-21, CONV-28)
Ações visíveis por perfil · habilitar **Agendar** · usar **cross-sell** (sim/não) · **base de conhecimento** (fontes e documentos) · **tom de voz** · permissões (desconto até X%, aprovação do supervisor) · **regras proibidas** · integrações (ERP, estoque, financeiro) · registro de uso · **métricas** (uso, respostas sem edição, tempo economizado, conversões assistidas — CPB-23).

---

## 9. Configurações · estrutura (reescrita em 2026-12-02, v2.4.0)
A tela inicial é **Primeiros passos**: lista numerada com status (Pendente, Em andamento, Concluído), barra de progresso e botão **Continuar de onde parei**. Cada passo depende só dos anteriores. Decisões C-01 a C-16 em `claude/doctorsale-configuracoes-proposta.md`.

| # | Seção | Conteúdo | Origem |
|---|-------|----------|--------|
| 0 | **Usuário Master** (passo inicial) | Nome, e-mail e celular indicados pelo cliente; sempre existe ao menos 1 Master ativo, não editável nem removível | PRM-R6 |
| 1 | **Sobre a Empresa** | Nome, tipo (Saúde ou Negócios, definido na ativação), logotipo, fuso horário, calendário de feriados, unidades de negócio e departamentos (listas com inativar se em uso) | ORG-TIPO |
| 2 | **Usuários e Acesso** | Perfis (GAP), grupos (um grupo pode ser marcado **Equipe**), usuários (convite, status Convidado, inativar), prévia "O que este usuário vê", regras (seção 11) | PRM |
| 3 | **Canais** | WhatsApp por **Meta Cloud, Gupshup ou Z-API** (campos do PDF técnico; Z-API com selo "Não oficial" e alerta); **Zernio** para Instagram, Facebook, Telegram e **E-mail** (Google, Microsoft, IMAP; individual ou coletiva; sem verificação de domínio); voz e chatbot web. Todo canal tem permite distribuição, fila padrão, status de conexão, Testar conexão e **Quem tem acesso** | EML-11, CONV-03 |
| 4 | **Atendimento** | **Filas** (ID imutável, Quem tem acesso, aceita distribuição), **distribuição** (limite de conversas por usuário **sem limites** por padrão), **horários** (precedência **canal, fila, geral**), **inatividade** (prévia da linha do tempo), **pausas**, **encerramento** (motivos e tags, pesquisa de satisfação), **respostas rápidas** (escopo e variáveis) | CONV-02, 06, 08, 24, 38 |
| 5 | **Templates e mensagens automáticas** | Biblioteca de templates de canal (categoria de negócio e Meta, status de aprovação, onde é usado) e mensagens automáticas (fora do horário, inatividade, saudação) | CONV-03 |
| 6 | **Tags** | Seis tipos: Conversa, Contato, Profissional, E-mail, Flow, IA; inativar, nunca excluir; permissão por tipo | CONV-36 |
| 7 | **Contatos e Empresas** | Origem, **categoria (uma só)**, relacionamento, atividade profissional, gerente de contas, status, porte, tipos de documento e validade, consentimento LGPD, duplicidade | CTT-09, 22 |
| 8 | **Produtos e Serviços** | Categorias e famílias; estoque; **regras de pagamento (criadas aqui)**; políticas e combinação de descontos; teto manual por perfil | PRD-03 a 11 |
| 9 | **Atividades** | Lista padrão de 15 itens com **comportamento** (mensagem por canal, ligação, reunião, tarefa); editar, incluir, excluir só se nunca usada | FLW-09 |
| 10 | **Requisição e Orçamento** | Categorias de requisição (com **Consultar IA**), logotipo, validade, contato que assina, chatbot, notificação | CPB-27, ORC-01, 02 |
| 11 | **Flows** | Funis e processos, etapas com % de evolução (validação), checklist da etapa **sem prazo por item**, alerta de atraso, motivos de **Perdido e Cancelado** em ambos os tipos, start automático, regras | FLW-19 |
| 12 | **Agendas** | Locais, campos obrigatórios do contato para agendar (resolve D-08), templates, antecedência mínima e prazo de cancelamento | AGD-08 a 12 |
| 13 | **Central de Disparos** e **Listas Inteligentes** | Categorias, canais (**WhatsApp na v1; e-mail em massa na fase 2**), modelos, intervalo mínimo (7 dias), horário comercial, limite com aprovação | DSP-07 a 11 |
| 14 | **Copilot e IA** | Itens da seção 8.4 | CPB-21 |
| 15 | **Integrações** | ERP e estoque, financeiro, calendário, SIP | CPB-20 |
| 16 | **Segurança e auditoria** | 2FA por perfil, política de senha, LGPD, registro de auditoria, derrubar sessões | PRM-R7, R8 |

**Regra geral de exclusão (C-07):** item em uso só pode ser **inativado**; **excluir** só se nunca foi usado.
**Sem configuração própria:** Chat interno (permissão de uso) e Central de Cobranças (página mockup).

**Mudança de e-mail (Zernio):** EML-11 passa a: conexão das caixas pela Zernio (Google, Microsoft, IMAP com senha de aplicativo), modelo individual/coletivo e regras de visualizar/responder mantidos, **sem SPF/DKIM/DMARC/MX** no atendimento. Avisos de limite de envio por caixa (cerca de 200 no Gmail, 500 no Workspace, 1.000 no Microsoft) e pausa ao enviar o mesmo texto a mais de 50 destinatários em 1 hora. **Pendente de confirmação na documentação oficial da Zernio:** limites e rastreamento de abertura/clique. DSP-07 e DSP-09 (e-mail em massa, SPF/DKIM, editor Avançado) ficam como **fase 2**. CONV-03: o Telegram passa a ser conectado pela Zernio.

## 10. Divergências do bloco v2.3.0 · decisões de 2026-12-02
| ID | Tema | Decisão | Situação |
|----|------|---------|----------|
| D-01 | Tag do Flow | O flow **tem tags próprias** (etiquetas), incluídas no card e usadas como filtro na página principal (FLW-26). A criação das tags fica em Configurações › Flows | Aplicado (v2.3.1) |
| D-02 | Atribuição do checklist | Itens atribuídos **automaticamente** ao usuário e aos usuários e grupos da etapa; **sem prazos individuais**, só o alerta de atraso da etapa (FLW-08, FLW-19) | Aplicado (v2.3.1); config de etapa na etapa Configurações |
| D-03 | Item personalizado não trava a etapa | Aprovado | Aplicado |
| D-04 | Pergunte à IA só na linha do tempo | Aprovado | Aplicado |
| D-05 | Texto do Orçamento PDF ("link do orçamento inteligente") | Era erro de digitação; envia o PDF | Aplicado |
| D-06 | Orçamento com requisição aberta | Envia direto; validação só quando não há requisição | Aplicado |
| D-07 | Disponibilidade | Mantém **mais rápida** e **mais vantajosa**; a mais vantajosa só existe com preferência preenchida, senão vale o primeiro horário (CPB-28) | Aplicado (v2.3.1) |
| D-08 | Campos obrigatórios para agendar | Definir em Configurações › Agenda de Serviços (tema Configurações). No mockup: nome, celular, e-mail e CPF | Pendente para Configurações |
| D-09 | Sugestão de oferta | Ideia simples: histórico do contato para o agente sugerir algo além do que está sendo cotado (CPB-30) | Aplicado |
| D-10 | Data de conclusão | É a **previsão de fechamento / conclusão da etapa**; o campo Cadência ou tarefa atribuída saiu do card (FLW-23) | Aplicado (v2.3.1) |
| D-11 | % de evolução em processos | Cada etapa tem % definido pelo cliente na configuração (FLW-27) | Aplicado (v2.3.1) |
| D-12 | Editar requisição no card | Abre a requisição em modo edição (CONV-44) | Aplicado |
| D-13 | Lista Inteligente, Minhas agendas, seletor Saúde/Business | Aprovados como aplicados na v2.3.0 | Aplicado |

---

## 11. Permissionamento (definido em 2026-12-02, v2.4.0)

### 11.1 Três camadas
| Camada | Pergunta | Onde |
|--------|----------|------|
| **GAP** (perfil de acesso) | **O que** o usuário pode fazer | Usuários e Acesso › Perfis |
| **Escopo** | **Onde** (canais, filas, grupos) | **Quem tem acesso** no próprio canal e fila; grupos de usuários |
| **Visão** | **Quanto** enxerga dentro do que acessa | Nível por módulo: Sem acesso · Só os meus · Do meu grupo (grupo marcado **Equipe**) · Das minhas filas/canais · Todos |

Permissão efetiva = o que o GAP permite, dentro do escopo. O GAP não lista canais e filas.

### 11.2 Perfis padrão (editáveis)
Master (fixo) · Administrador · Gerente · Supervisor · Agente · Agente (consulta) · Profissional de agenda · Analista (só relatórios) · Financeiro. Teto de desconto manual por perfil.

### 11.3 Regras
| ID | Regra |
|----|-------|
| PRM-R1 | Sem acesso a um **canal**, sem conversas e conteúdos dele, salvo permissão "Ver todos os canais" |
| PRM-R2 | Sem acesso a uma **fila**, sem conversas e conteúdos dela, salvo permissão "Ver todas as filas" |
| PRM-R3 | **E-mails** de outros usuários ligados a contato ou empresa só com a permissão "Ver e-mails de outros usuários"; caixas coletivas seguem quem visualiza e quem responde |
| PRM-R4 | Dado sem permissão **não é exibido no histórico** (nem borrado nem "restrito") |
| PRM-R5 | R4 vale em linha do tempo, busca, notificações, contadores, relatórios, dashboards, exportações e respostas do Copilot/IA |
| PRM-R6 | Ninguém concede permissão que não possui; só o Master altera Master |
| PRM-R7 | Alterações de GAP, grupo e escopo são auditadas; o **uso** de liberação especial também |
| PRM-R8 | Mudança de permissão vale na hora; botão para derrubar sessões |
| PRM-R9 | Usuário inativado perde acesso, mantém histórico; conversas e flows abertos são redistribuídos |
| PRM-R10 | **Dados sensíveis** (CPF, documentos, dados clínicos, valores e margens) têm permissão própria |
| PRM-R11 | **Transferência (decisão A):** o remetente perde a visão do protocolo e mantém só o registro "Transferida por…"; contadores e busca mostram só o acessível |

### 11.4 Catálogo de permissões por módulo
- **Conversas e Atendimento:** encerrar na Fila de Entrada · transferir conversa (para fila, agente ou qualquer) · criar e editar Minhas respostas rápidas · criar Flow manualmente · ver conversas de outros · assumir conversa (inclusive da IA) · encerrar em lote · alterar motivo e tag · iniciar conversa e ligação · **atender ligações do PABX** · usar template fora da janela · alterar gerente de contas · ouvir gravações · baixar anexos · ver todos os canais e filas · gerenciar respostas rápidas da empresa · chat interno · Copilot.
- **Contatos e Empresas:** ver, criar, editar, inativar · importar · exportar · ações em lote · mesclar · **ver dados sensíveis e documentos** · editar consentimento · aplicar tags · **ver e-mails de outros usuários**.
- **E-mail:** acessar caixa coletiva (ver, responder) · enviar como coletiva · gerenciar contas e assinaturas.
- **Flows e Tarefas:** ver Global · alterar responsável · mover etapa · marcar Fechado/Perdido/Cancelado · reabrir · editar valores e orçamento · aplicar tags · criar tarefa para outros · ver Minhas agendas.
- **Produtos e Serviços:** incluir produto ou serviço · visualizar estoque · incluir regra de pagamento · editar e inativar · ajustar estoque · ver custo e margem · políticas de desconto · teto de desconto · aprovar acima do teto · importar e exportar.
- **Requisição e Orçamento:** criar e editar requisição · enviar orçamento · ver de outros · relatório.
- **Listas Inteligentes:** visualizar ativas · criar e disparar · encerrar oferta · editar e duplicar · aprovar acima do limite · ver resultados · exportar.
- **Agendas:** visualizar agendas de outros · criar · editar · visualizar relatórios · acessar o módulo · uma permissão por ação (agendar, confirmar, cancelar, transferir/reagendar, bloquear, cancelar em lote, pausar, encerrar).
- **Central de Disparos:** visualizar módulo · detalhes dos disparos · criar campanhas · aprovar acima do limite · pausar e cancelar · exportar · ver destinatários.
- **Dashboards e Relatórios:** acessar **por página** · visualizar conversas (respeita R1, R2, R4) · exportar · ver valores financeiros.
- **Configurações:** por seção, Sem acesso / Ver / Editar; credenciais de canal são sensíveis.
- **Usuários e Acesso:** criar, editar, inativar · redefinir senha e 2FA · derrubar sessão · gerenciar grupos e GAP · alterar Master (só Master) · ver auditoria.

### 11.5 Prévia "O que este usuário vê"
Tela em Usuários e Acesso que simula, sem trocar de login, canais, filas, conversas, contatos, e-mails e dados sensíveis visíveis a um usuário, demonstrando R1 a R5 e R11.

### 11.6 Mockup v2.4.0 (backlog)
| ID | Tela | Customização | Status |
|----|------|--------------|--------|
| MK-121 | Configurações | Primeiros passos com barra de progresso e "Continuar de onde parei"; menu na ordem dos 16 passos | Aplicado (v2.4.0) |
| MK-122 | Sobre a Empresa | Dados, unidades, departamentos e feriados | Aplicado (v2.4.0) |
| MK-123 | Usuários e Acesso | Perfis (matriz módulo × ação com visão), grupos (Equipe), usuários, prévia, regras R1 a R11 | Aplicado (v2.4.0) |
| MK-124 | Canais | WhatsApp Meta/Gupshup/Z-API, Zernio (redes, Telegram, E-mail), voz e chatbot, Quem tem acesso | Aplicado (v2.4.0) |
| MK-125 | Atendimento | Filas, distribuição, horários (canal, fila, geral), inatividade, pausas, encerramento, respostas rápidas | Aplicado (v2.4.0) |
| MK-126 | Templates e Tags | Biblioteca e mensagens automáticas; seis tipos de tag | Aplicado (v2.4.0) |
| MK-127 | Contatos, Produtos e Atividades | Listas, regras de pagamento, 15 atividades com comportamento | Aplicado (v2.4.0) |
| MK-128 | Requisição, Flows e Agendas | Categorias com Consultar IA; etapas com % e checklist; motivos Perdido e Cancelado; campos obrigatórios de agenda | Aplicado (v2.4.0) |
| MK-129 | Disparos, Copilot, Integrações | Configurações das seções 13 a 15 | Aplicado (v2.4.0) |
| MK-130 | Segurança e auditoria | 2FA, senha, LGPD, auditoria | Aplicado (v2.4.0) |
| MK-131 | Barra superior · painel da ligação | Indicador \"Servidor de produção ativo\" **retirado**; no lugar, painel da ligação do PABX: bina, canal de entrada, tempo, sintetizador animado, teclado, transferir e desligar) | Aplicado (v2.6.1) |
| MK-132 | Conversas · identificação | Ao atender, abre a conversa com Detalhes do contato; chaves telefone/celular, CPF e nome; não identificado cria novo contato e oferece **Seguir com o novo** ou **Buscar contato cadastrado** e vincular | Aplicado (v2.5.0) |
| MK-133 | Configurações › Canais › Voz | Bloco **PABX integrado** (painel, abertura automática, chaves de identificação, novo contato, busca) | Aplicado (v2.5.0) |
| MK-134 | Encerramento da ligação | Modal de motivo obrigatório e não fechável, após Desligar ou desligamento pelo contato; ramal só é liberado depois de preencher | Aplicado (v2.6.0) |
| MK-135 | Ramal | Bloqueio de nova ligação enquanto há ligação aberta ou motivo pendente | Aplicado (v2.6.0) |
| MK-136 | Usuários e Acesso | Nova permissão **Atender ligações do PABX** (Conversas e atendimento) nos perfis Master, Administrador, Gerente, Supervisor e Agente | Aplicado (v2.6.0) |

### 11.7 Em aberto
- **Zernio (decidido em 2026-12-02):** o MVP segue com as **limitações atuais** do e-mail pela Zernio (limites de envio por caixa, sem rastreamento de abertura e clique, e-mail em massa fora). **Uma alternativa será implementada quando o MVP for para produção**, antes do desenvolvimento do disparo de e-mail em massa (fase 2). Os valores de limite exibidos na tela do canal são estimativas e devem ser conferidos na documentação oficial na revisão para produção.
- **FLW-19:** funis com checklist da etapa **sem responsável nem prazo por item**; motivos de **Perdido e Cancelado** em oportunidades e processos (substitui o texto anterior).
