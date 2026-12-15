# DoctorSale · decisões adotadas por delegação

**Data:** 2026-12-08  
**Autoridade:** direção delegou explicitamente ao coordenador, nesta conversa, a decisão dos pontos faltantes e a preparação da aplicação.  
**Escopo desta revisão:** semântica funcional local, permissões de módulos e estados de campanha.  
**Limite:** este registro não aprova hosting, contas, credenciais, custos, tratamento de dados reais, integrações externas ou deploy. Não altera nem reclassifica as fontes normativas; preserva nelas os rótulos originais.

## Princípios de decisão

1. Menor privilégio: novas permissões começam negadas, exceto no perfil Master; ações sensíveis ficam em chaves separadas.
2. Saúde: o catálogo genérico não passa a armazenar procedimentos ou dados clínicos; esses pertencem à Agenda de Serviços conforme REC §8.
3. Dinheiro: cálculos locais são em centavos inteiros, determinísticos e apresentados como simulação; não processam cobrança.
4. Envio externo permanece indisponível até existir integração autorizada e comprovada. Uma simulação local nunca é contabilizada como mensagem enviada.
5. Arquivos locais usam volume privado e autenticação; dados reais e uso de produção ficam bloqueados até retenção, varredura antimalware, backup e storage de produção aprovados.

## Produtos e Serviços · PRD

Estas decisões operacionalizam PRD-01–12 (REC §8, marcados Validado) sem declarar implementação antecipadamente.

| Tema | Decisão do coordenador | Efeito |
|---|---|---|
| Catálogo e Saúde | Produtos e serviços genéricos atendem Negócios e itens não clínicos. Procedimentos, convênios e regras clínicas ficam na Agenda de Serviços. | Separação de domínio e minimização de dados. |
| Permissões | Adotar `products.view`, `products.create`, `products.edit`, `products.inactivate`, `products.stock.view`, `products.stock.adjust`, `products.categories.manage`, `products.files.manage`, `products.cost.view`, `products.payment.manage`, `products.discount.manage`, `products.discount.approve` e `products.export`. | Acesso por ação; negar por padrão. `products.cost.view` separa custo/margem do preço público. Master mantém controle integral; nenhuma função herda permissões implicitamente. |
| Perfil Supervisor | A aprovação de exceção acima do teto de desconto cabe a usuário com `products.discount.approve`; o nome do perfil não concede permissão por si só. | Evita atribuição implícita por título de cargo. |
| Estoque | Estoque é opcional por produto físico, controlado por unidade inteira. Serviço não usa estoque físico: usa capacidade inteira ou ilimitada (`null`). Saldo não pode ficar negativo. Ajustes manuais exigem motivo e trilha de auditoria. | Resolve BL-04 sem misturar unidades físicas e vagas. |
| Estoque baixo | Limite é configurado por item; padrão zero. Alerta quando saldo disponível é menor ou igual ao limite configurado. | Sem limite inventado de 10; zero evita alerta até que a organização configure um. |
| SKU e valores | Em produto, SKU é obrigatório conforme REC §8.3/PRD-03; em serviço, é opcional. Quando informado, deve seguir o formato aceito e ser único por organização. Valores são BRL em centavos inteiros; `valor padrão` é preço de tabela atual e não se altera por desconto ou negociação. | Esta clarificação corrige a linha anterior, que dizia SKU opcional para ambos e contrariava o requisito aprovado de produto. Evita ponto flutuante e mantém desconto no orçamento/pedido. |
| Categorias e famílias | Ambos pertencem à organização; famílias pertencem a uma categoria. Registros usados são inativados; só registros nunca usados podem ser excluídos, conforme C-07. | Histórico não perde referências. |
| Pagamento (C-11) | Regras são da organização, configuradas em Produtos e Serviços, opcionais por categoria e com uma regra padrão. Cada regra declara método, faixa, parcelas, taxa, juros, parcela mínima e aplicabilidade. Taxa é percentual único sobre o principal. Sem juros, dividir o total em parcelas iguais. Com juros, usar taxa mensal efetiva e fórmula de amortização Price; arredondar cada parcela para centavos e ajustar a última para fechar o total. Simulador não cobra nem promete aprovação. | Resolve o escopo global/categoria sem criar regra por item e torna o cálculo reproduzível. |
| Descontos e combinação | Política padrão seleciona o maior desconto elegível. Soma só ocorre quando explicitamente habilitada; total nunca excede 100%. Limite manual por perfil é separado. Exceção acima do limite requer `products.discount.approve` e registro de auditoria. | Padrão conservador contra acumulação acidental. |
| Ciclo de vida | Item sem uso pode ser excluído; item referenciado é inativado e pode ser reativado. Itens enviados em ofertas/orçamentos não são apagados. | Aplica C-07 e PRD-08. |
| Arquivos | Para uso local sintético, armazenar fora da pasta pública em volume persistente privado, com nome aleatório, associação à organização, leitura autenticada e autorização `products.files.manage`; validar extensão, MIME detectado e tamanho máximo de 20 MiB. Nunca servir caminho físico nem URL pública. Dados reais e uso de produção ficam bloqueados até retenção, varredura antimalware, backup e storage de produção aprovados. | Permite testar PRD-05 localmente sem abrir mídia ao público; preserva os gates operacionais. |
| Cross-selling | Relações são direcionadas, entre itens ativos da mesma organização; sugestão nunca altera preço ou oferta automaticamente. | PRD-06 sem efeito financeiro implícito. |

## Emenda local · PRD-07 estoque configurável · 2026-12-09

- REC §8.7 e o HTML v2.6.1 (PS.useEst) definem configuração organizacional separada para posição de estoque de produtos e capacidade de serviços; no mockup ambos iniciam ligados. Persistir as duas opções por organização, com default `true`, e ocultar coluna, campos, indicadores e alertas quando a opção daquele tipo estiver desligada. Desligar não apaga os saldos/capacidades existentes.
- O limite de alerta padrão é **10**, conforme requisito Validado e mockup; esse padrão alimenta novos itens e pode ser sobrescrito por item. Esta emenda substitui a decisão anterior nesta tabela de usar zero como padrão, que contrariava o requisito Validado e a referência visual. Não inferir nem alterar automaticamente um limite já configurado por item.
- Nenhuma venda/pedido é aplicada ao saldo nesta fatia: o runtime ainda não tem confirmação de pedido nem integração ERP. Não simular baixa; registrar essa parte de PRD-07 como dependência ainda aberta.

## Listas Inteligentes e Disparos · LST/DSP

Estas decisões operacionalizam LST-01–15 e DSP-01–12 (REC §1, marcados Validado) apenas no ambiente local, sem provedor.

| Tema | Decisão do coordenador | Efeito |
|---|---|---|
| Permissões | Adotar `lst.view`, `lst.manage`, `lst.publish`; `dsp.view`, `dsp.manage`, `dsp.launch`, `dsp.pause`, `dsp.end`, `dsp.report`, `dsp.approve_volume`, `dsp.recipients.view`. Negar por padrão; aprovações explícitas e auditoria. | Ações distintas; não inferir envio a partir de criação de campanha. |
| Estados | Lista: `draft`, `scheduled`, `published`, `paused`, `ended`, `cancelled`. Campanha: `draft`, `scheduled`, `simulated`, `paused`, `ended`, `cancelled`, `failed`. Transições são auditadas e idempotentes. | `simulated` é estado final de uma execução local sem integração e nunca aparece como enviada/entregue. |
| Envio local | Botão de disparo no ambiente sem provedor apenas calcula e registra uma simulação, mostrando claramente “não enviado”. Sem campanha real, chamadas, webhooks ou custo. | Restringe execução ao modo local. |
| Público | Consentimento de marketing válido é obrigatório para público promocional. Aplicar exclusões de descadastrados, contatos inativos/duplicados e janela mínima de 7 dias por contato e canal, como PROP §2 item 13. | Sem consentimento, destinatário é excluído e contado de forma agregada. Nenhum conteúdo sensível entra na audiência. |
| Métricas | Contar somente fatos persistidos: simulação, abertura, clique, resposta e conversão ficam em categorias distintas. Sem evento de provedor, entregue/lida/clique fica zero/não disponível, nunca estimado. | Impede métricas fictícias. |
| Lista publicada | Uma lista com publicação registrada não é editada; duplicar para nova edição, conforme LST-08. Ofertas públicas usam identificador aleatório não enumerável, expiração e apenas campos explicitamente públicos. | Links locais não são promovidos como publicação externa. |
| Dependências ausentes | Sem catálogo, uma lista pode ser salva como rascunho sem itens; publicação exige itens ativos. Pedido “Quero esta oferta”, Flow, PDF, Copilot e envio externo ficam indisponíveis até seus módulos/gates existirem. | Sem placeholders que indiquem sucesso. |
| Fase de e-mail | E-mail em massa continua fora da primeira versão conforme C-03; Telegram, WhatsApp e demais provedores seguem `not_configured` até autorização e configuração. | Nenhum envio externo nesta execução. |

### Aditivo local · ciclo de campanha sem envio · 2026-12-09

Para tornar o módulo utilizável no ambiente local sem afirmar envio real:

1. `contact_marketing_consent_events.collection_channel` continua indicando **onde** o consentimento foi coletado, não o canal de destino. Um evento promocional `granted` é suficiente apenas para formar um **candidato de simulação local**; isso não prova autorização para qualquer envio externo.
2. A lista de candidatos da simulação pode guardar referências tenant-safe a contatos, sempre marcada como `simulated_not_sent`. A tela de destinatários só pode revelar campos mínimos com `dsp.recipients.view` e `contact.read`; sem `contact.sensitive.read`, nenhum dado sensível. Nenhum estado/outcome de entrega é criado.
3. A janela de sete dias é aplicada entre simulações locais ao mesmo contato/canal para exercitar a regra de frequência sem representar uma mensagem recebida. Esse registro local **não** substitui eventos reais de envio nem prova o cumprimento de janela em produção.
4. Campanhas permitem rascunho, edição, duplicação e agendamento como metadado. `scheduled` não executa tarefa em segundo plano e a interface explicita que não haverá disparo automático. O usuário só inicia uma execução local pelo botão “Simular disparo — não enviado”.
5. O lançamento local grava a fotografia de candidatos e o fato `simulated`; não há chamadas de provedor. `audienceSize` conta apenas candidatos da simulação, nunca mensagens enviadas. Entregue/lida/clique/resposta/conversão/custo seguem indisponíveis.
6. WhatsApp pode ser usado para simulação de candidatos com contato ativo e consentimento promocional vigente. Telegram fica bloqueado até ser possível provar a condição do produto (o contato já falou com o bot); e-mail em massa permanece na fase 2 conforme C-03.

Estas regras são locais e não reclassificam CTT-14, DSP ou qualquer estado dos documentos de produto. Envio externo continua gated por canal, provedor, consentimento e observabilidade comprováveis.

## Estados ainda não decididos por este documento

Permanecem gates para operação real, pois não podem ser resolvidos apenas com regra de código local: pessoa responsável técnica/operacional; empresa jurídica e owner de negócio; hosting e domínio; IdP e credenciais; algoritmo final de senha; política de retenção e LGPD; backups/RPO/RTO; provedor e contas externas; custos; aceite formal do produto; integridade do runtime após incidente; uso de dados reais; publicação/deploy. Esses gates devem continuar visíveis em `PROJECT_STATE.md` e no roadmap.

As divergências de identidade, Agenda de Saúde, roteamento, protocolo, variáveis e requisitos marcados “Em validação” só serão alteradas quando este documento ou um adendo registrar uma decisão específica. O HTML de referência permanece intocado.

## Decisões adicionais para desbloquear módulos dependentes

Esta seção é adendo à delegação explícita da direção. Os rótulos das fontes seguem inalterados; “incluir no escopo de implementação” é a decisão nova, sem reescrever o estado histórico.

| Tema / fonte | Decisão do coordenador | Limite de implementação |
|---|---|---|
| Matriz geral BL-01 / PRM-R1–R11 | Expandir a matriz por ação; negação padrão; manter separação entre permissão, escopo e visão. Adotar PRM-R5 (filtrar totais/buscas/notificações/exportações), R6 (não conceder o que o próprio ator não tem; só Master altera Master), R7 (auditar alteração e leitura excepcional), R8 (recalcular autorização em cada requisição e revogação de sessão administrativa), R9 (inativação revoga acesso; itens abertos ficam na fila para reatribuição), R10 (dados sensíveis separados) e R11/C-12 (remetente perde visão após transferência). | Explicita as sugestões para implementação por delegação, mantendo sua autoria/status original nas fontes. |
| Perfis REC §11.2 / DV-02 | Usar os nove perfis nomeados na REC como base editável, com “Supervisor” como rótulo canônico; Master imutável e pelo menos um Master ativo. Perfis existentes recebem mapeamento de permissões por migration auditável, sem ampliar acesso silenciosamente. | Migração precisa preservar perfis customizados e ser validada em banco descartável. |
| D-02 / FLW-08 | C-05 prevalece: checklist obrigatório por etapa, sem prazo nem atribuição individual nos itens; atraso pertence à etapa/modelo. | Não adicionar prazo individual. |
| BL-03 / CONV-09/10 | Prioridade: gerente de conta ativo e autorizado; senão fila preferencial se compatível com canal; senão fila padrão do canal. Se gerente estiver offline, conversa aguarda na fila compatível e não é entregue a outro gerente sem regra explícita. Preferência incompatível é registrada como não aplicada e cai na fila padrão. | Nunca transferir silenciosamente entre canais nem contornar escopo. |
| BL-06 / CTT-15 | “Interação” é uma conversa inbound distinta. Mensagens adicionais na mesma conversa, saídas e atividades internas não contam como nova interação. | Ratifica a interpretação já usada localmente e encerra a ambiguidade. |
| BL-11 / `{protocolo}` | Protocolo público curto no formato `DS-AAAA-XXXXXX`, com sufixo aleatório Base32 de seis caracteres, único por organização, gerado com aleatoriedade criptográfica e colisão verificada. UUID interno nunca é exposto como substituto. | Criar a migração e backfill antes de interpolar em mensagens; sem números reais no log. |
| CONV-10 / gerente de contas | Permissão própria `contact.manager.edit`, independente de `contact.write`; Master/Admin podem recebê-la no modelo inicial, os demais perfis começam sem ela. | A atribuição segue tenant e visibilidade; alterações são auditadas. |
| C-08 / FLW-09 comportamentos | Atividade mantém comportamento configurável como metadado; criação local não executa chamadas, mensagens, reunião externa nem texto de IA. Tarefas locais podem ser concluídas manualmente. | Execução de canal, anexos e IA depende de gates próprios. |
| FLW-18 automações | Automação local entre estados internos pode ser ativada por administrador e é idempotente/auditada. Novas regras iniciam desligadas e exigem prévia do efeito. Nenhuma regra executa envio externo, uso de IA, desconto, cancelamento ou ação clínica automática. | Sem aprovação humana de cada transição interna; ações externas/sensíveis permanecem bloqueadas. |
| CONV-43/44 e CPB-10 | Editar e Salvar, com aviso ao sair de alterações não salvas. Aplicar à requisição Business e Saúde. | Sem autosave oculto. |
| D-08 / AGD-01–14 Business | Incluir no plano de implementação as partes não substituídas; AGD-04 (IA de Agendamento) permanece removido. “Em validação (mockup)” continua sendo o rótulo da fonte, mas a direção delegou a decisão de incluir o restante no escopo local. | Sem comunicação externa ou integração de calendário; confirmar fidelidade visual em QA antes do aceite. |
| Campos obrigatórios de agenda / D-08 | Business exige nome e telefone; e-mail é opcional. Saúde exige nome e telefone, com nascimento e convênio somente quando a configuração daquele serviço exigir. CPF não é requisito padrão de agendamento; coletar somente se uma operação de cobrança autorizada vier a exigir. | Saúde continua usando dados sintéticos; acesso a campos de saúde exige permissão sensível. |
| Saúde / CTT-10 P-12 | Peso e altura podem existir como campos opcionais, somente em organização Saúde, separados sob `contact.sensitive.read`, usando kg e cm. Não entram em busca, logs ou relatórios agregados sem permissão própria. | Não coletar dados reais nesta execução. |
| Agenda Saúde / REC §7.3 | Criar catálogo local configurável de procedimentos, profissionais, unidades e cobertura manual; não semear códigos apresentados como TUSS oficial. Cobertura tem estados “não verificada”, “requer confirmação manual” ou “confirmada manualmente”; não alegar validação automática. Preço particular só existe quando configurado pela organização. | TUSS oficial, cobertura real e autorização do plano permanecem bloqueados por fontes oficiais/integração e revisão clínica. |
| MK-21, ORC-09 e CPB-20/31 | Permanecem fora da implementação até critérios específicos; MK-21 envolve classificação de triagem, ORC-09 relatório e CPB-20/31 IA/preferências ainda sem definição suficiente. | Preservar como proposta/pendente/em validação; nenhuma inferência clínica ou chamada a modelo. |
| CHT-01 / chat interno | Incluir chat interno básico de texto entre usuários cadastrados como escopo de implementação local, com permissões e visibilidade explícitas. | Arquivos, áudio, vídeos e conteúdo de paciente ficam fora até controles de mídia/privacidade. |
| Variáveis de resposta rápida | Aceitar `{nome}`, `{primeiro_nome}` e `{agente}`; `{protocolo}` usa o ID curto definido acima. Variáveis desconhecidas ficam literais e são mostradas na prévia. | Não inserir dados sensíveis sem autorização para o campo. |
| Pesquisa de satisfação / CONV-38 | Incluir pesquisa local configurável vinculada a motivo/tag: texto, escala inteira de 0–10 e prazo de resposta de 24 horas por padrão. | Sem envio externo até provedor autorizado; modo local rotulado como simulação. |

| CONV-12 · pendências locais | Implementar o estado Pendentes sem envio externo. Usar a permissão existente `conv.transfer`, pois REC §11.4 não define permissão própria para pendenciar; manter `DSB-01` contando apenas `status='fila'`; deixar “Lembrar em”, alerta no sino e opção de pendência no logout para fatias próprias; retomada com janela fechada permanece bloqueada sem criar/enviar template. | Visibilidade “Do agente” restrita ao autor. “Pública” abre para quem já pode ver o protocolo pela fila, canal, tenant e nível de visão `conv.view` (inclusive o limite Só os meus); não ignora GAP/escopos existentes. Observação opcional limitada e tratada como dado potencialmente sensível; nunca registrar seu texto em logs/auditoria. Esta decisão organiza a implementação local sem alterar os rótulos de REC/PROP. |
| `conv.transfer` · perfis padrão | Como decisão local para permitir o fluxo operacional sem grant manual impossível de descobrir, conceder `conv.transfer` aos perfis padrão Master, Agente e Supervisão. `Agente (consulta)` continua sem a permissão; perfis customizados seguem opt-in explícito. | Atualização aditiva e auditável para organizações existentes e para as próximas chamadas de `access_create_default_profiles`; provar fresh/upgrade e autorizações de transferência/pendência. Não mudar níveis de visão, canais, filas nem o rótulo REC/PROP. |

## Aditivo de segurança · 2026-12-09

A revisão independente `task_883c0607fe88` / `ctx_864836bd1fc6` encontrou bypasses de escopo nas rotas de grupos e usuários além do bypass de permissões já coberto por PRM-R6. Como decisão de implementação local, gestores não-Master só podem conceder permissões e nível de visão que eles próprios possuem; atribuir a usuário/grupo novo canal, fila ou grupo só pode ocorrer dentro dos recursos que o gestor já consegue acessar. Vínculos invisíveis preexistentes podem ser removidos ou mantidos, mas não ampliados por um gestor sem acesso correspondente. Master mantém controle integral. Esta decisão operacionaliza menor privilégio sem reclassificar os rótulos PRM-R1/R2/R6 nas fontes normativas. Validação em QA sintético isolado; nenhum escopo/tenant pode ser ampliado por efeito colateral.

## Decisões operacionais não delegáveis por código

A autorização cobre decisões de escopo funcional e implementação local. Não escolhe pessoa jurídica, responsável técnico humano ou responsável clínico; não define interpretação legal de retenção/LGPD, fornecedor de hosting/IdP, valores de contrato, orçamento, contas, credenciais ou autorização para enviar dados a terceiros. Esses gates ficam abertos até existir informação e autorização operacional específica. O objetivo de “tudo pronto” não transforma uma simulação local em operação de produção.

## Aditivo local · Chat Interno · 2026-12-09

CHT-01 continua com o estado da fonte **Aplicado (v2.1.0)**; este aditivo autoriza somente a implementação local da conversa básica de texto já indicada na tabela de decisões adicionais. A sugestão ➕ “Usar Chat interno” em PROP §3.2 mantém seu rótulo e não é promovida a requisito aprovado.

| Tema | Decisão local | Limite |
|---|---|---|
| Permissão | Nome técnico `conv.chat`, rótulo no catálogo “Usar chat interno ➕”. Negação por padrão; Master recebe a permissão nos perfis atuais e futuros. Master pode concedê-la a outros perfis sob R6 (não concede o que não possui). Para aparecer como participante e enviar/ler, ambos os usuários ativos precisam da permissão. | Nome e concessão inicial são decisões locais, sem reclassificar a proposta normativa. |
| Escopo e visibilidade | Chat direto 1:1 entre usuários ativos da mesma organização. Mensagens e threads só são visíveis aos dois participantes; Master e supervisores não têm leitura excepcional nesta fatia. | Sem grupos, mensagens externas, presença ou status de leitura. |
| Conteúdo e ciclo local | Texto puro até 2.000 caracteres, persistente, sem edição ou remoção nesta fatia; envio idempotente. Não armazenar mensagem em log e auditar apenas ator/ação/objeto sem conteúdo. | Áudio, arquivos, fotos/imagens e vídeo ficam fora. Política de retenção, exclusão e auditoria de leitura para operação real permanece gate de produção. |
| Interface | Controle “Chat interno” na parte inferior do menu conforme MK-94; carrega ao abrir/trocar de usuário e após envio, sem polling. | Não exibir contatos, dados de saúde, badges ou presença fictícios. Nenhuma integração externa. |

## Aditivo local · correções da revisão DSP/LST · 2026-12-09

As correções abaixo preservam LST/DSP e seus estados de fonte. Aplicam-se somente ao backend local sintético; não abrem envio externo nem resolvem a prontidão de produção.

| Tema | Decisão local | Limite |
|---|---|---|
| Filtro de status de público | `audience.statuses` delimita as linhas contadas na prévia diagnóstica. Um candidato de simulação precisa também estar `Ativo`, ter o último consentimento promocional `granted` e passar o cooldown local. Selecionar somente status não ativo produz zero candidatos e explica as exclusões. | O filtro não permite campanhas a contatos inativos/perdidos. |
| Lista de destinatários | A API local pode mostrar nome, telefone mascarado, categoria, canal e estado simulado sob `dsp.recipients.view` + `contact.read`; omite o campo `relationship`, que pode revelar contexto de Saúde como “Paciente”. | Sem e-mail, telefone completo, CPF, dados clínicos ou relação com paciente. |
| Publicação da lista | A ação local grava snapshot privado e imutável. Não há rota pública/landpage nesta fatia; portanto não se devolve token nem se apresenta link utilizável. `validUntil` limita simulação. Qualquer futura rota pública deve exigir token não enumerável e aplicar a validade antes de servir o snapshot. | LST-06/09 e requisitos de landpage continuam incompletos. |
| Repetição de lançamento | `POST /api/dsp/launch` exige `clientRequestId` UUID estável por tentativa. Repetição do mesmo payload retorna a campanha já simulada; reutilização da chave com payload distinto dá conflito. | O botão normal da interface pode usar criação de rascunho + simular; nenhuma chamada envia mensagem. |
| Referências e retenção | Candidatos guardam apenas referência tenant-safe a contato, sem cópia de dados pessoais. Exclusão do contato é bloqueada enquanto houver candidato referenciado; não haverá expurgo automático antes de política de retenção aprovada. | Retenção/remoção e uso de dados reais permanecem gates de produção. |

## Aditivo local · Flows e tarefas · 2026-12-09

Esta decisão habilita a implementação **local** das partes FLW com fonte `Validado` ou `Aplicado`; não promove estados das fontes, nem inclui FLW-20/22/24/25 ou AGD/Copilot/execução externa. O módulo continua parcial enquanto qualquer item aprovado não estiver implementado e validado.

| Tema | Decisão de implementação local | Limites |
|---|---|---|
| Acesso e visão (REC FLW-02; PROP §3.2/3.5) | Chaves `flow.view`, `flow.view_group`, `flow.view_global`, `flow.create`, `flow.edit`, `flow.assign`, `flow.move`, `flow.close`, `flow.config.manage`, `flow.task.manage`, `flow.task.assign` e `flow.value.view`. Negação por padrão; somente Master recebe as novas chaves por padrão. Um perfil só recebe acesso por concessão explícita; o serviço aplica tenant + proprietário, grupo compartilhado ou visão global. | Rótulos de permissão proposta `➕` permanecem como na fonte; isto é a matriz local de execução. Só `flow.view_global` amplia a visão além do grupo e exige autorização própria. Valores de oportunidade só são retornados com `flow.value.view`; contagens não revelam soma monetária. |
| Atribuição | Fluxo novo fica atribuído ao ator por padrão. Atribuir ou trocar para outros usuários/grupos exige `flow.assign`; destino deve estar ativo, pertencer ao tenant e ter vínculo válido de grupo. | Não redistribuir automaticamente fluxos de usuário inativado; manter histórico e exigir ação autorizada. |
| Funis e processos | Configuração tenant-scoped; etapas com ordem e percentual inteiro 0–100 não decrescente; oportunidades e processos têm seus próprios estados terminais obrigatórios, incluindo Ganho/Perdido/Cancelado e Finalizado/Perdido/Cancelado. Motivo de perda/cancelamento obrigatório e tenant-scoped. | Não criar categorias, unidades ou regras clínicas por inferência. Não permitir mover entre modelos/funis pela simples troca de etapa. |
| Checklist e linha do tempo | Checklist padrão vem da etapa, sem dono nem prazo individual; concluir todos os itens padrão é condição de avanço. Exceções aprovadas: oportunidade pode ir a Ganho/Perdido; processo pode encerrar com pendência ou cancelar. Atributos opcionais são texto simples, sem anexos nesta fatia. Registra eventos imutáveis de criação, edição, etapa, checklist e encerramento. | D-02/C-05 prevalecem. Arquivos e documentos ficam gated por BL-07; observação não deve receber conteúdo real de Saúde. |
| Tarefas locais | Suportar tarefa interna pessoal ou associada a Flow, com data, atribuído, descrição e estado; conclusão aceita observação opcional e pode ser reaberta via `flow.task.manage`. Atribuir a outra pessoa exige `flow.task.assign`. | Nenhum canal, envio, chamada, IA, aprovação, notificação externa ou automação nesta primeira fatia. Atividades por canal continuam GATED (BL-08/10). |
| Saúde/Negócios | Flow guarda referência de contato e empresa, sem copiar atributos clínicos; convênio e outros campos sensíveis só podem ser lidos/retornados se `contact.sensitive.read`. Não armazenar anexos nem dados de pacientes em campos de tarefa. | Dados exclusivamente sintéticos; Agenda de Saúde, procedimentos, cobertura, integrações e dados reais continuam sujeitos aos gates próprios. |

Os estados de `recursos-e-configuracoes.md` e `proposta-configuracoes-e-permissoes.md` não são alterados por esta implementação local. O comportamento não coberto acima deve permanecer ausente ou gated, nunca simular sucesso.

## Aditivo local · Dashboards Business · 2026-12-09

Decisões delegadas para desbloquear a implementação local dos requisitos DSB-01 a DSB-09. A fonte do produto conserva os status **Validado**, **Proposta**, **Em validação** e **Pendente** tal como publicados. As escolhas abaixo regem somente o runtime local e não aprovam operação real, Dashboard Saúde ou integrações.

| Tema | Decisão local de implementação | Limite |
|---|---|---|
| Acesso ao módulo | Chave `dashboard.view`, negada por padrão e concedida por padrão apenas ao Master. A API retorna 403 e o menu oculta Dashboards sem essa chave. Dashboards Business só aparece para organização `negocios`; Saúde recebe 404 até existir decisão própria. | A chave local resolve o gate técnico G0; não reescreve a proposta de granularidade por página em PROP §3.5. |
| Visão e filtros | Todos os agregados respeitam tenant e a mesma visão de canal/fila/agente que o usuário tem nas telas de origem. Filtros de período, fila, canal e agente são aplicados no servidor; não há filtro de unidade. Intervalos usam UTC, são inclusivos no início e exclusivos no fim, e a UI identifica UTC. | Um filtro solicitado nunca amplia a visão permitida. Páginas e drill-down não usam consulta paralela que revele conversas fora do escopo. |
| Tempo no atendimento | **TME** = média de `accepted_at - opened_at`, sobre conversas aceitas no período. **TMR** = média entre a primeira mensagem inbound do cliente e a primeira mensagem outbound posterior do agente, por conversa e no período da inbound. **TMA** = média de `closed_at - accepted_at` entre conversas encerradas no período. Valores sem observações elegíveis são indisponíveis, não zero; UI mostra unidade e denominador. | São definições locais para executar DSB-01; não alteram o inventário nem declaram a proposta/fórmula como aprovação de produto. Sem evento necessário, não calcular por aproximação. |
| Estados de Atendimento | “Total de entradas” conta conversas distintas por `opened_at`; “encerrados” conta as distintas cujo `closed_at` cai no período; “pendentes” significa estado atual `fila`. “Encerrados por inatividade”, “inativos” como aba operacional, e contadores de e-mail ficam indisponíveis até existirem fatos/tabelas explícitos. | Não derivar inatividade pelo tempo desde a última mensagem, status do contato ou nome textual do motivo. Chat interno nunca entra nos agregados. |
| Evolutivas | Eventos são agrupados em UTC: entrada por `opened_at`, atendimento por `accepted_at`, encerramento por `closed_at`; período diário/mensal segue o instante do evento. Comparação com período anterior usa intervalo imediatamente anterior de mesma duração, marcada como comparação. | Regra comparativa e agrupamento continuam com status Proposta na fonte; são escolhas locais reversíveis. Sem timezone da organização no banco, nunca rotular UTC como hora local. |
| Novos leads e receita | Localmente, novo lead usa `contacts.first_contact_at` no período. Receita gerada soma o valor atual de oportunidades criadas no período; receita fechada soma oportunidades `won` encerradas no período. O relatório exibe que a receita gerada usa valor atual, pois não há snapshot histórico de valores. | A regra de novos leads continua Proposta na fonte. Valores só aparecem com `flow.value.view`; sem isso, as chaves monetárias são omitidas por completo. Fatos sem Flow aceito permanecem indisponíveis. |
| Rankings e funil | DSB-04 ordena agentes por quantidade de conversas encerradas no período; DSB-06 ordena por valor total `won`, desempate por quantidade e nome. Top 10 tem opção Ver todos. Funil por faixa aplica o percentual da etapa; faixas incluem oportunidades abertas ou ganhas, e perdidas/canceladas ficam na legenda. | As fórmulas de faixa do funil e critérios dos rankings continuam Proposta/pendentes na fonte; estas escolhas valem para a primeira implementação local. Valor exige `flow.value.view`. |
| Indicadores dependentes de fatos ausentes | Exibir estado “Indisponível — módulo/dado ainda não disponível”, com causa clara, para agenda, e-mails, conversão/receita de listas, tags de conversão e origem sem evento persistido. | Nunca preencher com zero, heurística, mock ou sucesso sintético. LST-11, Agenda, E-mail, BL-05 e origem de conversa continuam necessários para os respectivos indicadores. |

Esta decisão permite iniciar somente as fatias cujo dado de origem e autorização existem. A aceitação DSB exige Flows aceito antes das telas de Vendas e não fecha o gate de Dashboards Saúde nem a prontidão global de produção.

## Aditivo local · página pública mínima de ofertas LST · 2026-12-14

| Tema | Decisão técnica local delegada | Limite |
|---|---|---|
| Origem e roteamento | Servir `/oferta` no mesmo frontend/origem já configurado; a API não ganha porta pública nem domínio novo. O token fica no fragmento da URL e sai do histórico antes de qualquer requisição; a página o envia como Bearer para `/api/public/lst/offer`, sem cookie. | Requer que o domínio público do frontend esteja corretamente configurado no hosting; esta decisão não valida DNS, TLS, proxy ou EasyPanel. |
| Emissão e revogação | Emissão explícita por `lst.publish`, somente para lista publicada vigente; token aleatório de 256 bits, hash SHA-256 no banco, retorno uma vez. Nova emissão revoga a anterior na mesma transação; encerramento e validade impedem servir. | Não compartilhar/enviar automaticamente. Nenhum token é escrito em logs, auditoria, query string ou referrer. |
| Dados e cache | Retornar somente o payload já aprovado como snapshot público (título, apresentação, validade, canal, itens e valores); consulta SQL estreita com `SECURITY DEFINER`, resposta `no-store`, robots noindex e CSP same-origin. | Sem dados de contato/tenant, pedido/contratação, chat, PDF, métricas ou envio. Página mínima não conclui LST-09 nem libera primeiro cliente. |

### Refinamento local · autorização e origem dos indicadores DSB · 2026-12-09

Este refinamento resolve os pontos de implementação levantados em `artifacts/coordination/production-loop-20261209/reviews/dashboard-schema-readiness.md`. Mantém os status da fonte do produto e vale somente para o runtime local.

| Bloco | Autorização além de `dashboard.view` | Semântica local |
|---|---|---|
| DSB-01, DSB-03 e DSB-04 · conversas | `conv.view` e visão diferente de `none`; aplicar integralmente `visibility()` por canal, fila, nível e conversas ocultas. | A agregação usa os mesmos fatos e filtros de permissão das telas de Atendimento. Sem `conv.view`, responder 403 para o bloco, sem consultar dados. |
| DSB-02 · novos leads | `contact.read`. | Retornar somente contagens baseadas em `contacts.first_contact_at`; não ler nem devolver nome, contato ou campos de Saúde. Se a permissão faltar, o bloco é 403. |
| DSB-02/03 e DSB-05 a DSB-08 · Flows | `flow.view` e a maior visão autorizada para cada flow. Para qualquer valor monetário, também `flow.value.view`. | Sem `flow.view`, bloquear o bloco. Sem `flow.value.view`, omitir todos os campos financeiros; no DSB-06, ordenar e rotular o ranking pela quantidade de oportunidades ganhas, nunca por valor oculto. Valor nulo é separado de zero. |
| TMR | Igual ao bloco de Atendimento. | Só uma primeira resposta do agente com entrega bem-sucedida e origem explicitamente não simulada poderia compor o TMR; `failed` sempre fica fora. A API local atual grava `delivery_status='sent'` para saída simulada e o schema não distingue origem. Portanto TMR é **Indisponível** até existir um marcador de proveniência confiável; não inferir entrega real de `sent`, não tratar resposta simulada como envio nem calcular aproximação. |
| Fatos ausentes | A permissão do bloco de origem não cria fatos inexistentes. | DSB-01 inatividade/e-mail, DSB-02/05 conversão e receita por Lista, DSB-02 agendamento, DSB-04 tags de conversão e DSB-09 origem permanecem “Indisponível — módulo/dado ainda não disponível”, nunca zero. Só implementar quando existir fonte persistida e autorização específica sem promover itens Pendente/Proposta. |

Intervalos, tenant, UTC e exclusão de chat interno permanecem conforme o aditivo DSB anterior. Estes controles não liberam Flows antes da sua aceitação, Dashboard Saúde nem integrações externas.

## Aditivo local · limite compartilhado de login · 2026-12-09

Decisões técnicas delegadas para implementar e validar localmente o contrato existente de cinco falhas em quinze minutos por organização/e-mail. Não resolvem identidade, hosting, IP confiável, política de backup/retention ou operação real; GATE-02/03/04 e o owner técnico continuam pendentes.

| Tema | Decisão local de implementação | Limite |
|---|---|---|
| Armazenamento e privacidade | Usar PostgreSQL compartilhado já presente no runtime local. Persistir somente digest HMAC-SHA256 de chave canônica `[slug, e-mail normalizado]`, com segredo exclusivo de 32 bytes em `LOGIN_THROTTLE_KEY_FILE`; não reutilizar senha de banco, sessão ou seed. Runtime não recebe acesso direto às tabelas, somente execução de funções com argumentos limitados. | Chave de produção e política de rotação dependem do hosting. O digest é dado pseudonimizado; P-05 e retenção de backups permanecem gates. |
| Contagem e concorrência | Adotar lease distribuído P=1 por digest: somente uma verificação simultânea por chave. Falha é registrada depois da verificação quando credenciais são inválidas ou o usuário está inativo; falha de infraestrutura e crash sem resultado confirmado não incrementam o contador. Sucesso remove somente falhas anteriores ao início da própria tentativa e libera somente seu `attempt_id`. | Um login válido concorrente pode receber `429 too_many_attempts` genérico com Retry-After curto enquanto a chave está ocupada; essa resposta não conta falha. É uma decisão local de UX/concorrência, não muda o requisito de cinco falhas. |
| Parâmetros locais | Máximo 5 falhas, janela 900 s, no máximo 10.000 chaves ativas, K=4 verificações simultâneas por processo, lease 60 s, renovação a cada 5 s e tolerância de limpeza de 5 s. Valores de K/lease são padrões locais conservadores, ainda precisam ser medidos em QA e não são capacidade aprovada de produção. | Teto de criação usa trava global de metadados, transação curta e contagem exata; limpeza em lotes usa a mesma ordem de locks e um `pg_try_advisory_xact_lock` para evitar varredores simultâneos. |
| Saturação e falhas | Chave ocupada ou bloqueada retorna o mesmo código e corpo genérico `429 too_many_attempts`; saturação global de armazenamento retorna `503 unavailable`. Falha das funções do limitador é fail-closed: não verifica senha nem cria sessão. | Não retornar slug, e-mail, IP, digest ou estado de conta em corpo, log ou métrica. O bloqueio por conta continua com a semântica atual (DEF-04); limite por origem exige proxy confiável e permanece fora deste aditivo. |
| Configuração local | A chave dedicada é gerada em `secrets/` pelo script local, montada somente na API e exigida na inicialização em todos os ambientes. Nenhum valor é versionado ou impresso. | A configuração da infraestrutura de produção e sua gestão/rotação por serviço de segredos não são decididas aqui. |

A escolha C preserva a contagem literal de falhas confirmadas e evita reter conexões PostgreSQL durante scrypt. Uma perda de renovação pode deixar duas verificações sobrepostas, limitada por K; isso será coberto por testes de lease e de falha de banco e precisa ser medido. O aceite local não fecha GATE-03, pois ainda faltam topologia de hosting, limite por origem e QA em implantação real.

## Aditivo local · identificação estável de perfis canônicos · 2026-12-10 · CORRIGIDO

Decisão técnica para resolver gap de segurança em 0055: `access_profiles.name` é editável, e um perfil customizado com nome canônico criado após renomeação de um canonical seria indistinguível com segurança. Esta implementação introduce identificador estável de forma segura: **somente Master é identificado em orgs existentes; novos perfis são marcados prospectivamente no INSERT** (evita heurística temporal insegura contra colisão).

| Tema | Decisão local de implementação | Limite |
|---|---|---|
| Identificador canônico | Adicionar coluna `canonical_profile_kind` (enum: 'master', 'agent', 'supervision', NULL) em `access_profiles`. Marcar Master por `is_master` (seguro, imutável). Agente/Supervisão em orgs EXISTENTES: ficar NULL (fail-closed, nenhuma heurística temporal). Novas orgs: marcar no INSERT via função atualizada (prospectivo, seguro). | Backfill usa critério conservador: só Master (is_master), sem heurística temporal. Implementação separada em 0056. |
| Função de criação | `access_create_default_profiles` marca novos perfis com `canonical_profile_kind` ao inserir: 'master' para Master, 'agent' para Agente, 'supervision' para Supervisão, NULL para Agente (consulta). Novas organizações após 0056 têm identificadores estáveis desde a criação. | A função não altera orgs existentes. Orgs pré-0056 com Agente/Supervisão ambíguos permanecem NULL até revisão manual. |
| Grants reexecutados | Reexecuta `INSERT ... ON CONFLICT DO NOTHING` usando `canonical_profile_kind IS NOT NULL` em lugar de nome. Perfis com canonical_profile_kind (Master + novos canônicos) recebem `conv.transfer` de forma idempotente. Perfis customizados e Agente/Supervisão ambíguos (NULL) nunca recebem grant por regra de migração. | Fail-closed: se não for seguro identificar (heurística temporal arriscada), não conceder. Custom nunca recebe grant por nome. |
| Concessão manual | Admin em org com Agente/Supervisão ambíguo (NULL) concede `conv.transfer` explicitamente via `/api/access/profiles/<id>/permissions` após revisar se perfil é de fato canônico ou customizado. Decisão e auditoria ficam a cargo da organização. | Permissão permanece `conv.transfer`; nenhuma promoção de rótulo PROP. Procedimento documentado em QA. |
| Cenário de colisão bloqueado | Custom com nome idêntico a canônico, criado em posição <=5: nunca recebe `canonical_profile_kind` (NULL) porque heurística temporal NÃO é aplicada em orgs existentes. Custom não recebe grant automático, exigindo concessão explícita se necessário. | Fail-closed: evita grant acidental a custom legítimo com mesmo nome. |

Escopo desta implementação: migrations 0055 (Master somente) e 0056 (Master + prospectivo), testes integração real com PostgreSQL efêmero, cenários de colisão e upgrade, QA documentado em artifacts/qa/conv-transfer-*, nenhuma operação em produção nem dados reais. Relatório final reconcilia mudanças em docs/qa/ e artifacts/qa/ com hashes SHA256.
