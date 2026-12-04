# DoctorSale · Configurações · proposta de estrutura e permissionamento (2026-12-02)

Status: **decidido em 2026-12-02** (C-01 a C-16 respondidos pelo usuário) e **aplicado no mockup v2.4.0**. Requisitos consolidados na seção 9 e 11 de `doctorsale-recursos-e-configuracoes.md`. Legenda: ✔ = item pedido por você · ➕ = sugestão minha · ⚠ = divergência ou dúvida (seção 5).

---

## 1. Ordem proposta (cronologia de implantação)

A tela inicial de Configurações passa a ter um **"Primeiros passos"**: lista numerada com status (Pendente, Em andamento, Concluído) e botão **Continuar de onde parei**. A ordem abaixo é a do menu e a do assistente. Cada passo só depende dos anteriores.

| # | Seção | Por que nesta posição |
|---|-------|-----------------------|
| 0 | **Usuário Master** (passo inicial, fora do menu) | Nome, e-mail e celular indicados pelo cliente. Sem ele nada é configurado |
| 1 | **Sobre a Empresa** ✔ | Nome, tipo (Saúde/Negócios), unidades de negócio, departamentos ➕ logotipo, fuso horário, feriados |
| 2 | **Usuários e Acesso** ✔ (movido para cá ⚠) | Perfis de acesso (GAP), grupos e usuários. Canais, filas e flows precisam de usuários e grupos para atribuir |
| 3 | **Canais** ✔ | Cada canal já nasce com "quem acessa" (grupos) e "permite distribuição" |
| 4 | **Atendimento** ✔ | Filas, distribuição, horários, inatividade, pausas, encerramento, respostas rápidas |
| 5 | **Templates e mensagens automáticas** ✔ | Depende de canais (aprovação por número) e é usado por inatividade, agenda e disparos |
| 6 | **Tags** ✔ | Usadas por conversas, contatos, e-mail, flows e IA |
| 7 | **Contatos e Empresas** ✔ | Listas e regras do cadastro |
| 8 | **Produtos e Serviços** ✔ | Catálogo, estoque, pagamento e descontos |
| 9 | **Atividades** ✔ | Usadas por flows e tarefas |
| 10 | **Requisição e Orçamento** ✔ | Categoria de requisição precisa existir antes do Flow |
| 11 | **Flows** ✔ | Depende de requisição, usuários, grupos, motivos de encerramento e tags |
| 12 | **Agendas** ✔ | Depende de usuários (profissionais), serviços e templates |
| 13 | **Central de Disparos** ✔ e **Listas Inteligentes** ➕ | Depende de canais, templates e produtos |
| 14 | **Copilot e IA** ➕ | Itens já previstos na seção 8.4 dos requisitos |
| 15 | **Integrações** ➕ | ERP e estoque, financeiro, calendário, SIP |
| 16 | **Segurança, privacidade e auditoria** ➕ | 2FA, senha, LGPD, registro de auditoria |

Mudanças em relação à sua ordem: (a) **Usuários e Acesso sobe para o passo 2**; (b) **Tags sobem** (são pré-requisito de conversas, contatos e flows); (c) entram **Copilot e IA, Integrações e Segurança e auditoria**, que já estão no mapa da seção 9 dos requisitos mas ficaram fora da sua lista; (d) Atividades, Requisição e Flows mantêm a sua sequência.

---

## 2. Conteúdo de cada seção (lacunas e sugestões)

### 1 · Sobre a Empresa
- ✔ Nome, unidades de negócio, departamentos. ➕ Tipo de organização (Saúde/Negócios, definido na ativação e não editável), logotipo, **fuso horário** e **calendário de feriados** (usado por horário de funcionamento, disparos e agenda).
- ➕ **Unidade de negócio e departamento servem de escopo**: filas, agendas, grupos e dados podem ser limitados por unidade (ver seção 3.3).

### 3 · Canais
- ✔ WhatsApp via **Meta Cloud**, **Gupshup** e **Z-API** conforme o PDF. ✔ **Zernio** para Instagram, Facebook, Telegram e E-mail (decidido em 2026-12-02, ver C-03 e C-04).
- **E-mail de atendimento via Zernio (decidido):** "Conectar conta" com Google, Microsoft ou IMAP (senha de aplicativo); tipo **Individual** ou **Coletiva**; para coletiva: canal de Entrada, distribuição automática opcional, quem visualiza, quem responde e remetentes ignorados (lógica da DoctorSale). **Sai a verificação de domínio** (SPF/DKIM/DMARC/MX) do e-mail de atendimento. Avisos na tela do canal: limite diário de envio por caixa (cerca de 200 no Gmail, 500 no Google Workspace, 1.000 no Microsoft) e pausa ao enviar o mesmo texto para mais de 50 destinatários em 1 hora. Rastreamento de abertura/clique e envio agendado ficam **fora até confirmação** na documentação oficial da Zernio.
- **Disparo de e-mail em massa: fase 2.** Fica fora da primeira versão; o disparo por WhatsApp segue normal.
- Campos por provedor (do PDF): **Z-API**: nome, Instance ID, Instance Token, Client Token, QR Code. **Gupshup**: nome, API Key, App Name/ID, número de origem, WABA ID/Partner Token (condicional). **Meta**: manual ou Embedded Signup, Access Token, Phone Number ID, WABA ID, App ID/Secret, versão da Graph API, Verify Token. Credenciais **sempre mascaradas** e nunca expostas ao navegador.
- Campos comuns a todo canal ✔ **permite distribuição automática** ➕ nome, provedor, número ou conta, fila padrão, **status de conexão** (conectado, indisponível, verificar), última mensagem e último erro, URL de webhook gerada pela plataforma, botão **Testar conexão**, **Quem tem acesso** (grupos e usuários), horário próprio (avançado).
- ➕ **Aviso de risco no Z-API** (dispositivo vinculado, sem templates nem janela oficial, risco maior para operação clínica), conforme o PDF. Sugiro um selo "Não oficial" no canal.
- ➕ Chamadas de voz (WhatsApp Call, SIP/ramais, URA, gravação) continuam como já definido em CONV-16 a 18.

### 4 · Atendimento
- ✔ **Filas:** nome, canais associados, status, **ID da fila** (gerado, imutável, para integrações), aceita distribuição. ➕ prioridade, limite de simultâneas da fila, grupos que atendem a fila, horário próprio (avançado).
- ✔ **Distribuição automática:** liga/desliga e máximo de conversas por usuário. Só distribui se o agente está abaixo do limite, o canal permite, a fila permite e o usuário pertence a um grupo habilitado. ➕ critério (rodízio ou menos ocupado), ignorar agente em **pausa ou offline**, preferência pelo **gerente da conta** (CONV-10), redistribuição por tempo sem resposta (CONV-07) ⚠.
- ✔ **Conversas inativas:** fila Inativos, até 3 mensagens com intervalos, encerramento após X tempo, mensagem de encerramento, motivo e tag, opção de encerrar só dentro do horário. ➕ mostrar uma **prévia da linha do tempo** (ex.: 30 min, mensagem 1; 2 h, mensagem 2; 24 h, encerra).
- ✔ **Horário de funcionamento:** geral por dia da semana; avançado por canal e por fila; mensagem de fora do horário em cada nível. ➕ **precedência: fila, depois canal, depois geral** ⚠, exceções e feriados.
- ✔ **Pausas/status do agente:** online/offline padrão; pausas com nome e tempo; para a distribuição; mede o tempo em pausa. ➕ tempo máximo com **alerta ao supervisor**, exigência de aprovação (CONV-02) e **relatório de produtividade** (tempo logado, em pausa, em atendimento).
- ✔ **Motivos de encerramento e tags:** criar, editar, inativar (nunca excluir); tag marca **dispara pesquisa de satisfação**. ➕ vínculo com canal (CONV-38), **tag de conversão** que inicia flow (CONV-32), configuração da **pesquisa de satisfação** (mensagem, escala, prazo de resposta).
- ✔ **Respostas rápidas** (categorias, texto com emojis, anexo imagem/documento/vídeo, prévia, busca por `/nome`). ➕ **variáveis** ({primeiro_nome}, {agente}), **escopo de uso** (empresa, fila ou unidade) e ✔ "Minhas respostas rápidas" (pessoais) por permissão. Fora da janela de 24 h do WhatsApp a resposta rápida de texto livre é bloqueada e oferece template.

### 5 · Templates e mensagens automáticas ✔
Proponho **duas bibliotecas** para ficar fácil de entender:
1. **Templates de canal** (precisam de aprovação no WhatsApp): categoria de negócio (Confirmação de agenda, Lembrete, Cobrança, Orçamento, Boas-vindas, Autorização de ligação, Pesquisa de satisfação, Disparo promocional) e categoria Meta (Marketing, Utilidade, Autenticação). Campos: nome, número/conta, idioma, **variáveis a partir de um catálogo** ({nome}, {data}, {hora}, {profissional}…), mídia, botões (ex.: Confirmar, Reagendar, Cancelar), **status de aprovação** (rascunho, em análise, aprovado, rejeitado, pausado), **onde é usado** (impede inativar o que está em uso), prévia e envio de teste.
2. **Mensagens automáticas** (texto sem aprovação): fora do horário, régua de inatividade, encerramento por inatividade, saudação. Listadas junto das seções que as usam, mas editadas aqui.
- Filtros por categoria, canal, status e uso. Duplicar, inativar, histórico de versões.

### 6 · Tags ✔
Seis tipos: Conversa, Contato, Profissional, E-mail, Flow, IA. Campos: nome, cor, tipo, ativa, ➕ **quem pode aplicar** (permissão por tipo). Inativar, nunca excluir. A **Tag da IA** é lista padrão editável e a IA não cria tags (regra CONV-36). A **Tag do Flow** é a criada na v2.3.1.

### 7 · Contatos e Empresas
- ✔ Origem, categoria, relacionamento, atividade profissional, relacionamento da empresa, **gerente da conta (sim/não)** para o usuário do primeiro atendimento.
- ➕ Já previstos e não listados: status do contato, porte da empresa, tipos de documento e validade, **consentimento LGPD**, regras de duplicidade (CPF/CNPJ, celular, e-mail) ⚠ "Categoria" aparece duas vezes na sua lista.

### 8 · Produtos e Serviços
✔ Categorias e famílias (criar, editar, inativar). ➕ usar estoque (produtos e serviços separados), limite de estoque baixo, **regras de pagamento** (você citou a permissão "incluir nova regra de pagamento" ⚠ onde é criada), políticas e combinação de descontos, **teto de desconto manual por perfil** (liga com o GAP). Saúde: TUSS e convênios no módulo Agenda.

### 9 · Atividades ✔
Lista padrão atualizada com os 15 itens que você enviou ⚠. ➕ Cada atividade tem um **comportamento**: mensagem por canal, ligação, reunião (presencial ou online, liga à agenda), tarefa simples. É isso que define o que o FLW-09 faz (template no WhatsApp, local da reunião etc.).

### 10 · Requisição e Orçamento ✔
Categorias de requisição com **botão Consultar IA** (sugere a categoria). ➕ já previstos: logotipo, validade padrão do orçamento, contato que assina, notificação de abertura.

### 11 · Flows ✔
Roteiro: criar Flow, tipo, nome, **categoria de requisição**, etapas com **% de evolução (oportunidades e processos)**, checklist por etapa, etapas obrigatórias, motivos, prazos, alertas, usuários e grupos, start automático.
- Etapas obrigatórias: oportunidade (**Fechado 100%**, Perdido, Cancelado); processo (**Finalizado 100%**, Perdido, Cancelado). Motivos de perda e de cancelamento em **ambos** os tipos ⚠ (a versão atual do requisito só tinha perda para oportunidade e cancelamento para processo).
- Regra de movimentação: só avança com o checklist padrão completo; Fechado/Finalizado, Perdido e Cancelado podem "pular" etapas.
- ✔ Start automático: por motivo e tag de encerramento, por fila, por requisição, por IA. Sempre valida se já existe flow manual para a mesma requisição.
- ➕ Etapa: **prazo máximo em dias**, alerta de atraso e de vencendo no dia (Central de Notificações), usuários e grupos atribuídos. ➕ validação: % crescente, sem etapas duplicadas, pelo menos uma etapa de evolução.
- ⚠ **Prazo por item do checklist** (seu texto) **conflita** com a decisão de hoje às 00:37 (D-02: sem prazos individuais, só alerta de atraso da etapa).
- ➕ Tags do Flow (lista) e permissão de aplicá-las.

### 12 · Agendas ✔
Locais presenciais (nome e endereço), locais online (ferramenta), **campos obrigatórios do contato para agendar** (resolve D-07; sugestão inicial: nome, celular, e-mail e CPF, com Saúde podendo exigir também data de nascimento e convênio). ➕ já previstos: templates de confirmação e de lembrete, fila Confirmações e Lembretes, notificações ao profissional. ➕ novos: **antecedência mínima para agendar** e **prazo mínimo para cancelar sem penalidade**.

### 13 · Central de Disparos ✔ e Listas Inteligentes ➕
Categoria de disparo (criar, editar, inativar). ➕ canais de disparo (**WhatsApp na primeira versão; e-mail em massa e assinaturas de disparo na fase 2**), biblioteca de modelos e imagens, intervalo mínimo entre disparos para o mesmo contato (7 dias), horário comercial e feriados, limite de volume com aprovação do supervisor.

### 2 · Usuários e Acesso
Ver seção 3 (modelo completo). ✔ Cadastro de usuário: nome, e-mail, celular, cargo, nascimento, GAP, status. ➕ foto, ramal padrão, **grupos**, unidade e departamento, **status Convidado** (e-mail enviado, ainda sem senha), data do último acesso, **2FA obrigatório** por perfil.

---

## 3. Permissionamento · modelo proposto

### 3.1 Três camadas, cada uma com uma pergunta
| Camada | Pergunta que responde | Onde se configura |
|--------|-----------------------|-------------------|
| **GAP** (grupo de acesso e permissionamento) | **O que** o usuário pode fazer? | Usuários e Acesso › Perfis de acesso |
| **Escopo de dados** | **Onde** e **de quem** ele pode ver? (canais, filas, unidades, agendas, carteira) | No próprio canal e fila (**"Quem tem acesso"**: grupos e usuários), e nos grupos de usuários |
| **Visão** | Quanto ele enxerga dentro do que acessa? | Nível por módulo (3.2) |

Efeito prático: **permissão efetiva = o que o GAP permite, dentro do escopo de dados**. O GAP não lista canais e filas (senão cada nova fila exigiria editar todos os perfis). Quem cria um canal ou fila escolhe quem acessa.

### 3.2 Níveis de visão (para Conversas, Contatos, Flows, Tarefas, Agendas, Listas, Disparos, Relatórios)
**Sem acesso · Só os meus · Do meu grupo · Das minhas filas/canais · Todos (da organização)**. As ações (criar, editar etc.) são marcadas à parte como sim/não.

### 3.3 Perfis padrão (modelos editáveis)
Master (fixo, não editável, nunca removível; sempre existe pelo menos 1 ativo) · Administrador · Gerente · Supervisor · Agente · Agente (consulta) · Profissional de agenda · Analista (só relatórios) · Financeiro/Cobrança ➕. O cliente edita ou cria os seus a partir deles.

### 3.4 Regras de permissionamento (suas 3 + complementares ➕)
| ID | Regra | |
|----|-------|---|
| PRM-R1 | Usuário **sem acesso a um canal** não vê conversas e conteúdos desse canal, **salvo** liberação por permissão ("Ver todos os canais") | ✔ |
| PRM-R2 | Usuário **sem acesso a uma fila** não vê conversas e conteúdos dessa fila, **salvo** liberação por permissão ("Ver todas as filas") | ✔ |
| PRM-R3 | **E-mails** de outros usuários vinculados a um contato ou empresa só aparecem com a permissão "Ver e-mails de outros usuários". Caixas coletivas seguem a lista de quem visualiza e quem responde | ✔ |
| PRM-R4 | Dado sem permissão **não é exibido no histórico** (nem borrado nem "restrito": simplesmente não aparece) | ✔ |
| PRM-R5 | A regra R4 vale em **todos os lugares**: linha do tempo do contato e do flow, **busca**, notificações, contadores e totais, relatórios e dashboards, exportações, resumos e respostas do **Copilot/IA** (a IA só usa o que o usuário pode ver) | ➕ |
| PRM-R6 | Ninguém concede permissão que **não possui**; só o Master concede tudo e altera Master | ➕ |
| PRM-R7 | Alteração de GAP, grupo, escopo ou liberação especial é **auditada** (quem, quando, antes e depois). O **uso** de uma liberação especial (ex.: ler fila sem vínculo) também registra acesso | ➕ |
| PRM-R8 | Mudança de permissão vale **imediatamente** (sem novo login); botão para derrubar sessões | ➕ |
| PRM-R9 | Usuário inativado: perde acesso, **mantém o histórico** e suas conversas e flows abertos são redistribuídos ou devolvidos à fila | ➕ |
| PRM-R10 | **Dados sensíveis** (CPF, documentos, dados clínicos/triagem na Saúde, valores e margens) têm permissão própria, separada da permissão de ver o contato | ➕ |
| PRM-R11 | Transferência para fila ou agente **sem acesso do remetente** é permitida; após transferir, o remetente perde a visão da conversa, mantendo no histórico apenas o registro "Transferida por…" ⚠ | ➕ |

### 3.5 Catálogo de permissões por módulo
✔ = você pediu · ➕ = sugestão. A coluna **Visão** indica onde se aplica o nível da seção 3.2.

**Conversas e Atendimento** (Visão: Só as minhas / Minhas filas / Todas)
- ✔ Encerrar na Fila de Entrada
- ✔ Transferir conversa ➕ com destino: para fila, para agente, para qualquer
- ✔ Criar e editar Minhas Respostas Rápidas
- ✔ Criar Flow manualmente
- ➕ Ver conversas de outros agentes (supervisão, sem interferir)
- ➕ Assumir conversa de outro agente (CONV-05) · Assumir conversa da IA
- ➕ Encerrar em lote (CONV-40) · Alterar motivo e tag após encerrar
- ➕ Iniciar conversa e ligação ativa · Usar template fora da janela
- ➕ Alterar gerente de contas (CONV-10)
- ➕ Ouvir gravações · Baixar anexos e transcrições
- ➕ **Ver todos os canais** e **Ver todas as filas** (liberações das regras R1 e R2)
- ➕ Gerenciar respostas rápidas da empresa
- ➕ Usar Chat interno · Usar Copilot e cada ação rápida

**Contatos e Empresas** (Visão: Meus / Meu grupo / Todos)
- ➕ Ver, criar, editar, inativar (sem excluir) · Importar · Exportar · Ações em lote · Mesclar duplicados
- ➕ Ver dados sensíveis e documentos (CTT-22) · Editar consentimento LGPD · Aplicar tags de contato e profissionais
- ➕ **Ver e-mails de outros usuários** (regra R3)

**E-mail** ➕: acessar caixa coletiva (ver / responder), enviar como caixa coletiva, ver e-mails de outros usuários, gerenciar contas e assinaturas.

**Flows e Tarefas** (Visão: Meus / Meu grupo / Global (FLW-02))
- ➕ Ver Global · Alterar responsável · Mover etapa · Marcar Fechado/Perdido/Cancelado · Reabrir flow encerrado · Editar valores e orçamento do flow · Aplicar tags do flow · Criar tarefa para outros · Ver Minhas agendas

**Produtos e Serviços**
- ✔ Incluir novo produto ou serviço · ✔ Botão de visualizar estoque · ✔ Incluir nova regra de pagamento
- ➕ Editar e inativar · Ajustar estoque · Ver custo e margem · Criar políticas de desconto · **Teto de desconto manual (%)** por perfil (PRD-10) · **Aprovar desconto acima do teto** · Importar e exportar

**Requisição e Orçamento** ➕: criar e editar requisição, enviar orçamento, ver orçamentos de outros, relatório de orçamentos.

**Listas Inteligentes**
- ✔ Visualizar listas ativas · ✔ Criar e disparar · ✔ Encerrar oferta
- ➕ Editar e duplicar · Aprovar disparo acima do limite · Ver resultados e pedidos · Exportar

**Agendas** (Visão: Minhas / Todas)
- ✔ Visualizar agendas de outros agentes · ✔ Criar novas agendas · ✔ Editar agendas · ✔ Visualizar relatórios
- ➕ Acessar o módulo (AGD-12) · **uma permissão por ação**: agendar, confirmar, cancelar, transferir/reagendar, bloquear horário, bloquear agenda, cancelar em lote, pausar, encerrar (AGD-06) · Ser profissional atribuído (Minhas agendas)

**Central de Disparos**
- ✔ Visualizar módulo · ✔ Visualizar detalhes dos disparos · ✔ Criar campanhas
- ➕ Aprovar campanha acima do limite · Pausar e cancelar campanha · Exportar · Ver lista de destinatários · Gerenciar agentes de IA de campanha

**Dashboards e Relatórios** (Visão: Meus / Meu grupo / Todos)
- ✔ Acessar páginas ➕ **por página** (Atendimento, Vendas e Flows, Agenda, Disparos, Produtividade e pausas, Copilot e IA)
- ✔ Visualizar conversas (drill-down, sempre respeitando R1, R2 e R4)
- ➕ Exportar · **Ver valores financeiros** (receita, margens) separado de ver quantidades

**Configurações** ➕ (cada seção: Sem acesso / Ver / Editar)
- ✔ **Criar motivo de encerramento** (e tags do motivo) · Criar tags por tipo · Gerenciar canais e credenciais (sensível) · Gerenciar filas e distribuição · Gerenciar flows · Gerenciar templates · Integrações · Segurança

**Usuários e Acesso** ➕: criar, editar e inativar usuário · redefinir senha e 2FA · derrubar sessão · gerenciar grupos · gerenciar GAP · alterar Master (só Master) · ver auditoria.

---

## 4. Itens do mockup a construir (quando validado)
Seção **Configurações** completa com "Primeiros passos", as 17 seções acima, **editor de perfil de acesso** (matriz módulo × ação com nível de visão), **grupos e usuários**, **"Quem tem acesso"** em canal e fila, **prévia "o que este usuário vê"** (simulação, sem trocar de login) e demais telas com dados fictícios. Documentação: novas seções 9 e 11 e registro das divergências.

---

## 5. Decisões (2026-12-02)
| ID | Ponto | Decisão |
|----|-------|---------|
| C-01 | Modelo em 3 camadas (GAP, escopo no canal/fila/grupo, nível de visão) | **Aprovado** |
| C-02 | Usuários e Acesso no passo 2 | **Aprovado** (passo 2 da ordem) |
| C-03 | E-mail via Zernio × E-mail atual do mockup (EML-11) | **Decidido:** conexão das caixas pela Zernio (Google, Microsoft, IMAP); modelo individual/coletivo e regras de acesso mantidos; **sai a verificação de domínio**; **disparo de e-mail em massa na fase 2**. **Decisão posterior (2026-12-02):** o MVP segue com as limitações da Zernio; uma alternativa será implementada na passagem do MVP para produção |
| C-04 | Telegram pela Zernio | **Decidido:** mesmo tratamento do e-mail. Atualiza CONV-03 |
| C-05 | Prazo por item do checklist × D-02 | **Mantido D-02:** sem prazo por item, só alerta de atraso da etapa |
| C-06 | Perdido e Cancelado em oportunidade e processo | **Aprovado** (atualiza FLW-19) |
| C-07 | Excluir × inativar | **Aprovado:** inativa se estiver em uso; exclui só se nunca foi usado |
| C-08 | Lista de atividades (15 itens) | **Aprovado**, cada item com comportamento; permite editar, incluir e excluir (excluir só se nunca usada) |
| C-09 | Limite de conversas por usuário | **Sem limites** por padrão (limite opcional, global com exceção por usuário) |
| C-10 | Precedência do horário | **Canal, depois fila, depois geral** (a sugestão original era fila primeiro; vale a decisão do usuário) |
| C-11 | Regra de pagamento | **Criada em Configurações › Produtos e Serviços**; a permissão controla o acesso |
| C-12 | Após transferir (R11) | **Opção A:** o remetente perde a visão do protocolo e mantém só o registro "Transferida por…"; contadores e busca mostram só o acessível |
| C-13 | "Categoria" duplicada em Contatos | **Uma só** (categoria do contato) |
| C-14 | Visão "do meu grupo" | **Aprovado:** o grupo marcado como "Equipe" define a visão |
| C-15 | Dados sensíveis | **Aprovado:** permissão própria |
| C-16 | Z-API | **Só alerta**, com selo "Não oficial" |
