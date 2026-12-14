# Decisões do coordenador para implementação · 2026-12-12

**Mandato:** a direção delegou as decisões técnicas e agora determinou que o coordenador tome as decisões pendentes. Este registro escolhe interpretações conservadoras para orientar o trabalho. Ele não altera os rótulos das fontes (`Validado`, `Aplicado`, `Em validação`, `Sugestão`, `Proposta`, `Pendente`), não autoriza despesas, contratos, processamento de dados reais, mensagens externas, merge protegido ou alterações no servidor.

## D-03 · Identidade e autenticação

- Contas individuais por pessoa; nenhuma conta Master compartilhada.
- Senhas novas com Argon2id; compatibilidade scrypt somente para migração de credenciais antigas no login válido. Sessão revogável e limitada por versão de credencial.
- Mecanismo de MFA escolhido para futuras contas privilegiadas: TOTP compatível com RFC 6238, códigos de 6 dígitos a cada 30 segundos e códigos de recuperação de uso único armazenados somente como hash. A fonte continua identificando MFA como proposta onde assim está rotulada; esta é a decisão técnica de como implementá-la caso entre no escopo aprovado.
- Convite/verificação de e-mail depende de provedor autorizado. Sem convite validado, não há conta de cliente real.
- Recuperação de emergência exige confirmação explícita, identidade do operador, conta Master ativa única, auditoria e revogação das sessões anteriores.

## D-04 · Privacidade e dados

- Decisão operacional imediata: apenas dados sintéticos até que exista autorização formal para a empresa, finalidade documentada, base legal confirmada, retenção/eliminação definida e procedimento de incidente aceito.
- Minimizar campos; Saúde e Negócios permanecem separados por tenant e tipo. Dados clínicos, documentos, peso/altura, credenciais e conteúdos de mensagens nunca entram em logs, analytics ou prompts de IA por padrão.
- Dados sensíveis exigem permissão própria e ficam fora de exportações e visões gerais por padrão. Sem permissão, a resposta deve omitir o campo, não mascará-lo como se o acesso estivesse liberado.
- Na criação de uma nova organização, o perfil padrão Agente não recebe `contact.sensitive.read`; o Master pode concedê-la explicitamente quando houver finalidade e autorização aprovadas. Grants de organizações já existentes não são revogados automaticamente, pois podem refletir configuração do cliente; exigem revisão de acesso antes de usar dados reais.
- Não decido nem afirmo base legal, consentimento, retenção legal ou conformidade jurídica em nome da direção. Esses itens continuam bloqueando dados reais; a decisão técnica acima é negar processamento até a aprovação correspondente.

## D-05 · Integrações e provedores

- WhatsApp oficial: Meta Cloud API é a opção técnica primária. Z-API não será usada para produção; manter apenas o alerta de canal não oficial conforme a fonte. Gupshup não será configurada em paralelo sem motivo de compatibilidade comprovado. A documentação da Meta confirma envio/recebimento, templates e webhooks como capacidades da plataforma; isso não representa aprovação de tarifas ou de onboarding do cliente ([Meta WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)).
- E-mail de atendimento e Telegram: manter Zernio, conforme C-03/C-04 já decididos na proposta. Documentação atual descreve inbox de e-mail via Google/Microsoft/IMAP e DMs/bot para Telegram ([Zernio Email API](https://zernio.com/email-api), [Zernio Telegram](https://docs.zernio.com/platforms/telegram)). Envio em massa de e-mail fica na fase 2; limites, rastreamento e credenciais continuam desativados até validação documental e autorização.
- Considerar Zernio como subprocessador de conteúdo: sua documentação de privacidade diz que mensagens de e-mail conectadas ficam armazenadas criptografadas e que etapas de workflow com IA enviam o texto ao provedor de IA configurado; nenhuma automação de IA será ligada com conteúdo real sem avaliação e autorização. O preço é por conta conectada e Meta cobra itens próprios de WhatsApp separadamente ([privacidade](https://zernio.com/privacy-policy), [preços](https://docs.zernio.com/pricing)). Custos, contrato, residência e retenção continuam sem aprovação.
- Arquivos: contrato privado compatível com S3, bucket por ambiente, criptografia, URLs temporárias e varredura. A interface está escolhida; fornecedor concreto aguarda contrato, residência de dados e custo aprovados.
- PABX/voz, IA, calendário, ERP e pagamentos: sem fornecedor padrão. Usar adaptadores isolados quando houver requisito e contrato da primeira empresa; não enviar dados a um provedor por conveniência técnica.
- Nenhum conector será ativado, contratado ou cobrado nesta decisão. Sem autorização e credenciais do cliente, os canais reais permanecem fechados.

## D-06 · Interpretações de produto

As decisões abaixo orientam implementação e teste; as linhas normativas originais continuam com seus rótulos e texto preservados.

| Divergência | Decisão do coordenador | Limite mantido |
|---|---|---|
| DV-01 · Unidade de negócio | Unidades podem permanecer como metadado administrativo. Conversas, filas, permissões e dashboards v1 são da organização, sem particionamento por unidade; segue a instrução específica MK-40. | Não remover cadastros existentes nem declarar resolvida a divergência da fonte. |
| DV-02 · Perfis | Adotar os nove nomes de REC §11.2: Master, Administrador, Gerente, Supervisor, Agente, Agente (consulta), Profissional de agenda, Analista e Financeiro. Master é imutável. Implementado localmente na migration 0060; os cinco perfis adicionais nascem sem permissões e com visão `none`. | Perfis não concedem capacidades implícitas; negar por padrão e conceder somente chaves implementadas e explicitamente configuradas. Não acrescentar “Cobrança”. Perfis customizados ambíguos não são renomeados automaticamente. |
| DV-03/04 · Regras e catálogo | Não promover regras ou permissões marcadas como sugestão. Manter controles de segurança já necessários (negação por padrão, isolamento, proteção de dados sensíveis e auditoria) como invariantes técnicas. | Novas permissões de ação exigem requisito de origem aprovado; não inferir acesso pelo nome do perfil. |
| DV-05 · Checklist | Sem prazo individual por item; alerta no prazo da etapa, conforme C-05. | Não implementar a sugestão conflitante. |
| DV-06 · Pausa | Sem aprovação de pausa e sem duração máxima automática na primeira versão. Motivos e alertas existentes não concedem poderes de supervisor. | Parâmetros administrativos ficam fora até requisito aprovado. |
| DV-07/10 · Respostas rápidas | Usar `{nome}` e `{protocolo}`, conforme REC. `{protocolo}` é o identificador público estável da conversa atual, nunca UUID interno; ausente contexto, não interpolar valor de outra conversa. | `{primeiro_nome}` e `{agente}` continuam sugestões não implementadas. |
| DV-08 · Mídia | Sem catálogo ou envio de mídia até storage privado, limites/tipos e inspeção de arquivo estarem implantados e aprovados. | Continuam bloqueados anexos reais e conteúdo de saúde. |
| DV-09 · Primeiro contato | Uma interação é um protocolo de conversa distinto; mensagens dentro do mesmo protocolo não incrementam. O marcador sai ao iniciar o segundo protocolo do contato, salvo remoção manual anterior. | Não contar mensagens nem criar métricas de “lead novo” com outra definição. |
| DV-11/12 · E-mail | Zernio fica para atendimento conforme C-03; não exigir verificação de domínio no canal de atendimento. Requisitos de domínio para campanhas em massa ficam na fase 2, sem envio agora. | Limites/trackers Zernio continuam gated por documentação e autorização. |
| DV-13/14 · Transferência e horários | Transferência segue opção A de C-12 (remetente perde acesso ao protocolo); precedência de horário é canal → fila → geral, conforme C-10. | Cobertura no código ainda precisa de revisão e testes antes de marcar gap fechado. |
| DV-15 · Conversão | Não criar um sétimo tipo global de tag. Até a fonte ser atualizada, conversão será atributo explícito associado a tag/conclusão de conversa, separado do texto livre do motivo. | Não inferir venda ou conversão a partir de status sem evento explícito. |
| DV-16 · Peso/altura | Só no tenant Saúde, em área sensível e com permissão própria; excluído de busca, exportação e logs por padrão. | Sem dado real ou formulário clínico até D-04 e revisão da empresa. |
| DV-17 · Pendentes | MK-21 e D-08 continuam fora da implementação até decisão de produto específica. | Seus estados permanecem `Pendente`/`Sugestão`. |
| DV-18 · Requisição | Edição explícita com botão Salvar, controle de revisão e aviso de alterações não salvas; nunca autosalvar silenciosamente. | Não muda o rótulo conflitante das fontes; escolha privilegia evitar gravação acidental. |
| DV-19 · Agenda | Para cadastro básico, nome e telefone são mínimos; e-mail opcional. Não exigir CPF, nascimento ou dado clínico por padrão. | Campos extras dependem de categoria de agenda aprovada e finalidade documentada. |
| DV-20 · Inativação e handoff (PRM-R9) | Ao inativar usuário, conversas em atendimento ou pendentes retornam à fila de origem. Flows abertos e tarefas abertas ligadas a eles são transferidos atomicamente a um usuário ativo escolhido pelo administrador, com `flow.view`; tarefas pessoais abertas também seguem para o mesmo destino. Se houver trabalho desse tipo sem destino elegível, a inativação é recusada sem mudanças. | Não altera permissões do destino; preserva eventos/auditoria e histórico. Sem redistribuição aleatória ou mudança de fila/canal. |
| DV-21 · Gestão de respostas pessoais (CONV-25) | O item aprovado “Criar e editar Minhas Respostas Rápidas” tem permissão dedicada `conv.personal_quick_replies.manage`; não é implícito em `conv.message`. Master recebe a chave para poder concedê-la explicitamente pelo GAP; demais perfis começam sem essa chave. Inserir no composer continua exigindo `conv.message`. | Usuários existentes com `conv.message` mas sem a chave deixam de gerir respostas até concessão explícita; nenhum perfil recebe acesso por nome. A chave não concede envio de mensagens. |

## D-22 · Concessibilidade de permissões sem ação implementada

- Uma chave presente no catálogo, mas sem limiar, rota ou fluxo funcional, permanece visível com seu rótulo original e indicação de indisponibilidade; não pode ser concedida a novos perfis pela interface nem pela API.
- `dsp.approve_volume` é o caso identificado: mantém o marcador ➕ e o Master não pode concedê-la a perfil novo até existir definição do limite e fluxo aprovado/implementado.
- Grants legados são preservados quando um perfil é salvo sem alteração nessa chave; podem ser removidos. Não existe comportamento operacional associado ao grant legado. Nenhuma migração ou alteração de permissões existentes foi feita.
- BL-01 permanece PARCIAL: esta decisão resolve apenas a concessibilidade desta chave, não a matriz completa de capacidades. Status de propostas na REC/PROP não muda.

## D-23 · Data de nascimento sob permissão sensível

- Tratar data de nascimento como dado pessoal sensível para controle de acesso e aplicabilidade do PRM-R10, usando a permissão existente `contact.sensitive.read`.
- API oculta o valor no card e no histórico de alterações, e recusa sua criação/alteração sem essa permissão; telas exibem o estado restrito e não enviam o campo em gravações de perfis sem acesso.
- O cadastro e edição continuam disponíveis a perfis que recebem explicitamente a permissão sensível. Não se altera o requisito CTT-08 nem se cria uma nova permissão.
- A decisão é uma salvaguarda de minimização; não muda os rótulos de REC/PROP e não resolve a matriz de acesso completa (BL-01 permanece PARCIAL).

## D-24 · Chaves de permissão sem ação correspondente

- `products.cost.view` e `products.export` permanecem visíveis no catálogo com seus rótulos de origem, mas não concedíveis enquanto não houver campos de custo/margem ou endpoint de exportação.
- A API rejeita novas concessões; a UI desabilita os controles com o motivo. Grants já existentes são preservados ao salvar o perfil sem mudança da chave e não produzem comportamento operacional.
- Não criar campos de custo, exportação, migration ou alterar grants existentes por esta decisão. Os rótulos/estados de REC e PROP ficam inalterados.
- O catálogo passa a ter 65 chaves: 62 concedíveis e 3 indisponíveis (`dsp.approve_volume`, `products.cost.view`, `products.export`). BL-01 segue parcial.

## D-25 · Lembrete de pendência CONV-12

- `Lembrar em` é requisito aprovado pela REC §1.4. Salvar como instante com fuso horário e rejeitar data/hora ausente de fuso, inválida ou passada.
- O lembrete pertence ao agente que o criou; só ele recebe e dá baixa no alerta interno do sino. A lista e o alerta não incluem conteúdo ou dados do contato.
- O aviso é mostrado na atualização periódica da interface depois do vencimento; não é mensagem, template ou integração externa. Resolver a pendência remove o lembrete ativo.
- Implementação local migration 0067; não alterar o rótulo de origem e não marcar o gap fechado antes da validação fresh/upgrade, API e UI.

## D-26 · Pendência ao sair · CONV-01/CONV-12

- A opção aprovada “Enviar para pendentes” no logout cria pendências privadas (`agente`) para todas as conversas abertas atribuídas ao usuário; mantém a atribuição e fila de origem para a retomada pelo mesmo agente.
- Sem observação, lembrete ou envio externo. Registrar apenas evento genérico e auditoria enumerada, sem conteúdo de conversa. Estado, histórico, auditoria e revogação da sessão são atômicos.
- Exigir `conv.transfer`; falha de permissão ou transação não encerra a sessão nem altera conversas. Não ampliar grants de perfis por esta fatia; usuário sem a permissão pode manter ou devolver à fila.
- Esta interpretação local preserva a privacidade, pois REC não especifica visibilidade nem texto para pendência gerada no logout. Não altera rótulos REC/PROP.

## D-27 · Links sociais informados manualmente · CTT-12

- O cadastro local pode guardar URLs de perfil informadas manualmente para WhatsApp, LinkedIn, Facebook, Instagram, Telegram e TikTok. Os dados ficam em tabela tenant-scoped separada, com validação HTTPS e allowlist de domínio.
- Link informado não é prova de que a conta/canal está ativo. Não criar selo “Automático”/“Validado” nem mostrar Telegram ativo. O preenchimento automático e a validação de canal continuam gated por BL-08 e integração autorizada.
- O histórico guarda somente nomes de campos (`social.*`), sem registrar valores dos links. Rótulos Validado da REC/PROP não mudam; CTT-12 permanece parcial até integração/validação real.

## D-28 · Prévia de acesso calculada pelo servidor · PERM-05

- A prévia é uma projeção somente leitura do acesso efetivo carregado pela mesma função usada na autenticação (`loadUserAccess`): perfil, permissões implementadas, grupos Equipe e escopo de canais/filas.
- A visibilidade de conversas apresenta o nível e suas regras, sem impersonar o usuário, trocar sessão, revelar identificadores/conteúdo de conversas ou contatos, nem ler valores de e-mail. Dados sensíveis são indicados por categoria e só aparecem como disponíveis com `contact.sensitive.read`.
- A caixa local própria de e-mail é indicada com o gate existente (`conv.view`); caixa alheia e canal externo permanecem indisponíveis. Permissões legadas sem ação não são consideradas efetivas.
- Consulta exige `access.view`; alvo fora do tenant responde 404. O endpoint não altera dados nem concede permissões. PERM-05 permanece parcial até visão por módulo completa, especialmente itens de e-mail e cobertura de PRM-R1..R11.

## D-07 · Critérios técnicos de aceite

Metas internas para ensaio do piloto; não são SLA contratual nem promessa pública:

- Disponibilidade-alvo: 99,5% mensal, medida externamente quando a instrumentação existir.
- Jornada API principal: p95 abaixo de 1 segundo e erro 5xx abaixo de 0,5% em carga sintética de 10 usuários concorrentes por 15 minutos; testes não podem usar servidor/produção atual.
- Acessibilidade: WCAG 2.2 AA nas jornadas críticas (login, conversas, contatos, permissões e recuperação), com revisão manual além de scanner.
- Nenhuma vulnerabilidade crítica/alta sem remediação ou exceção técnica aprovada; isolamento de tenant e controle de permissões precisam de revisão independente.
- Backup/restore e RPO/RTO não são gates por dispensa expressa da direção; recuperabilidade continua desconhecida e risco aceito.
- Não existe autorização para release/go-live neste documento. A ordem explícita de não alterar o servidor prevalece até nova autorização específica.

## Pendências que esta decisão não pode substituir

1. Aprovação jurídica e empresarial de finalidade, base legal, retenção, direitos dos titulares e tratamento de dados de saúde.
2. Contratos, credenciais, custos e autorização para ativar Meta/Zernio/storage ou qualquer integração, incluindo teste que envie comunicação externa.
3. Aceite da primeira empresa sobre seus módulos, perfis, campos, políticas e integrações; requisitos `Proposta`, `Sugestão` e `Pendente` não mudam de status por este registro.
4. Autorização específica para qualquer alteração no servidor, merge protegido e go-live. Até isso ocorrer, nenhuma operação será realizada no ambiente existente.

## Fontes atuais verificadas para decisões de provedor

Leitura em 2026-12-12; confirmar contrato, preço, região de processamento e limites antes da ativação, pois a documentação e os planos podem mudar:

- [Meta WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
- [Zernio Email API](https://zernio.com/email-api)
- [Zernio Telegram](https://docs.zernio.com/platforms/telegram)
- [Zernio pricing](https://docs.zernio.com/pricing)
- [Zernio privacy policy](https://zernio.com/privacy-policy)


## D-29 · Ações de telefone e e-mail sem provedor · 2026-12-13 01:16 BRT

No card completo do contato, Ligar e Enviar e-mail usam `tel:` e `mailto:` nativos do dispositivo, derivados dos campos já autorizados em `contact.read`. Só um clique explícito abre o handler; a aplicação não chama, envia, usa API de provedor ou registra que a pessoa concluiu a ação. Valor ausente/inválido mantém ação desabilitada. A lista conserva telefone mascarado e não passa endereço de e-mail ao cliente. Isto é uma ação local de conveniência, não substitui canal/telefonia integrados; Iniciar conversa e envio por provedor seguem gated por BL-08/BL-10. O rótulo normativo permanece, CTT-01/08 continuam parciais.

## D-30 · Atividades de contato sob permissão sensível · 2026-12-13

Tipos, descrições, horários, estado, responsável e lembretes de atividade podem revelar contexto de saúde ou comercial. Exigir `contact.sensitive.read` para ler o catálogo C-08, atividades e lembretes. Sem essa permissão, manter o contrato do contato/empresa acessível, mas retornar atividades e lembretes vazios e omitir atividades das timelines de contato e empresa; negar leitura de notificação individual com 404. Atribuição de uma atividade só é aceita para usuário ativo cujo perfil ativo tenha `contact.sensitive.read`. A caixa de pendências de conversas continua independente e disponível com `conv.view`. Esta é uma salvaguarda técnica local para PRM-R10; não altera os rótulos REC/PROP nem constitui aprovação de requisitos, base legal ou prontidão global. Verificação local ampla de D-30 mais teste focal da timeline de empresa passou em 2026-12-13 (1/1); PRM-R10 continua parcial.

## D-31 · Custo e margem sob permissão própria · 2026-12-13

- REC §11.3 PRM-R10 e §11.4 aprovam dados financeiros sensíveis e a permissão `products.cost.view` (“Ver custo e margem”). A ausência do campo no modelo era lacuna de implementação, não motivo para deixar a permissão permanentemente indisponível. Esta decisão supersede D-24 somente para `products.cost.view`; `products.export` e `dsp.approve_volume` permanecem não concedíveis até terem ação definida e implementada.
- Adicionar `cost_cents` opcional a produtos e serviços, sem backfill inventado. O cadastro/edição do custo requer `products.create` ou `products.edit` **e** `products.cost.view`; a leitura requer `products.view` e `products.cost.view`. A API omite custo e margens integralmente sem a permissão, inclusive em respostas de criação/edição/status. Campo enviado sem permissão é recusado e não altera dados.
- Margem bruta em centavos = `default_value_cents - cost_cents`; margem percentual = margem bruta / preço padrão × 100. Se custo não estiver cadastrado, ambas são `null`; preço zero produz percentual `null`. Margem negativa é permitida e indica custo acima do preço. Sem alterar o preço padrão nem inferir custo para registros existentes.

## D-32 · Fase técnica CTT-22 sem processamento externo · 2026-12-13

- Implementar metadados e objetos de documentos para contato e empresa, com `contact.sensitive.read` na leitura e também `contact.write` na mutação; usar tenant da sessão e FKs compostas.
- Upload local de produção requer S3 compatível + scanner ClamAV configurados; falhar fechado se ausentes. Limite 20 MiB, PDF/PNG/JPEG/WebP, download como anexo autenticado; exclusão remota pela outbox durável.
- Tipos iniciais dependem de `organizations.org_type` (Saúde/Negócios) e são editáveis no catálogo. Validade é data explícita do usuário; indicar vencido/próximo de vencer na UI sem enviar notificações.
- OCR fica `not_configured` e nenhum arquivo é enviado a OCR ou provedor externo. Não migrar dados reais/arquivos antigos. A fase passa CTT-22 de AUSENTE para PARCIAL; não substitui base legal, retenção, provedor/contrato, aceite do cliente ou gate de go-live.
- Auditoria registra apenas que `costCents` mudou, nunca valor, custo, margem ou percentual. O relatório de produto oculta a coluna de custo/margem para quem não tem a permissão. Os rótulos normativos REC/PROP são preservados.

## D-33 · Exportação local do catálogo de Produtos · 2026-12-13

- REC §11.4 lista importar/exportar para Produtos; esta decisão fecha somente exportação. `products.export` volta a aceitar novas concessões porque agora tem endpoint e ação de interface; `dsp.approve_volume` continua indisponível até existir limite e fluxo.
- Exportar CSV pela API autenticada, filtrável por tipo, categoria, família, busca e status, somente no tenant do usuário. Exigir `products.view` e `products.export`; auditar contagem e nomes dos filtros, sem gravar valores exportados.
- Custo/margem só entram com `products.cost.view`; estoque/vagas só entram com `products.stock.view` e a configuração correspondente ligada. O endpoint não inclui anexos nem campos de custo ocultos.
- Neutralizar conteúdo que possa virar fórmula de planilha, escapar aspas/CSV, responder `no-store` e limitar a 50.000 registros por arquivo com erro explícito acima do limite. A exportação não integra qualquer serviço externo.
- Isto fecha o bloqueio técnico de concessibilidade de `products.export` descrito em D-24/D-31, não completa importação, demais permissões de Produtos, BL-01 nem a aceitação integral de PRD.

## D-34 · Importação inicial do catálogo sem sobrescrita · 2026-12-13

- REC §11.4 aprova importar Produtos e Serviços. Escopo local: importação CSV somente para criar itens novos; nunca atualizar, inativar, ajustar estoque, custo, arquivos, regras de pagamento, políticas ou vínculos existentes.
- Reutilizar categorias e famílias ativas já cadastradas, identificadas por nome exato sem distinção de caixa; categoria e família devem pertencer à mesma organização e a família à categoria informada. Não criar taxonomia durante importação.
- CSV UTF-8, colunas `Tipo,SKU,Nome,Descrição,Categoria,Família,Valor padrão (centavos)`; aceitar os metadados extras da exportação DoctorSale, mas ignorá-los. Preço em centavos inteiros. Produto exige SKU; serviço pode omitir. Limite 1 MiB/500 linhas. Duplicidade interna ou no tenant recusa o arquivo inteiro.
- Validar tudo antes de inserir; aplicar em transação única; não importar posição de estoque/capacidade ou custo, mesmo quando a exportação os inclua. Itens criados ficam ativos, custo vazio e estoque não inicializado.
- Requer `products.create` e a nova permissão específica `products.import`. Auditoria registra apenas contagem, nunca valores ou linhas. O upload não envia dados a serviço externo.
- Este é um primeiro fluxo de importação de catálogo; importação/atualização de quantidades, preços em moeda decimal e taxonomias exige decisão separada. Não substitui aceite do cliente.

## D-36 · CTT-27: operações locais de contato · 2026-12-13

- Implementar backend tenant-scoped para CSV de contatos, ações em lote e permissões independentes `contact.import`, `contact.export` e `contact.bulk.manage`; conceder as novas permissões somente aos perfis Master existentes e futuros. Outras concessões seguem a política geral de perfil.
- Importação é somente criação, CSV UTF-8, no máximo 1 MiB/500 linhas, preview sem escrita e commit transacional. Aceita apenas Nome, Celular, E-mail, Tipo de e-mail, Origem, Relacionamento e Categoria. Rejeita colunas desconhecidas; campos de Saúde, CPF, nascimento, observações, consentimento, documentos e contatos profissionais não entram no contrato. Valores de qualificação precisam existir e estar ativos.
- Exportação requer `contact.read` + `contact.export`, filtros por status/origem/relacionamento/categoria e limite de 50.000. Inclui somente campos de contato básicos, resposta `no-store`, CSV escapado e neutralização de fórmulas; não inclui dados sensíveis nem de saúde.
- Ação em lote requer `contact.read` + `contact.bulk.manage`, de 1 a 100 IDs do tenant e mutação atômica; atribuição requer `contact.write` e gerente ativo; tag exige `contact.write` + `contact.sensitive.read` e tag de contato ativa. Auditoria armazena somente ação e contagem.
- O modelo de ofertas (`lst_lists`/`lst_list_items`) mantém produtos e snapshots sem PII. Para “adicionar a uma lista inteligente”, migration 0075 cria `lst_list_contacts` como associação privada separada; só rascunhos aceitam mudanças, a revisão é incrementada e a simulação continua exigindo contato Ativo, consentimento promocional e cooldown local. Duplicar lista copia associações.
- A UI de seleção, importação com prévia/confirmação/modelo, exportação filtrada por POST e ações de gerente/tag/lista foi adicionada localmente. Teste API integrado com PostgreSQL confirmou prévia sem escrita, importação atômica, CSV seguro, controle de permissões e todas as ações em lote de gerente/tag/lista; detalhes `docs/qa/CTT27-CONTACT-OPERATIONS-QA-20261213.md`. A validação completa em Node 22/PostgreSQL 16 terminou com DB checks 96/96, E2E 111 pass/0 fail/2 skips, persistência, readiness 503→200 e logs 0. CTT-27 segue PARCIAL até smoke de navegador das operações de contato e aceite funcional. Migration e código permanecem locais, sem autorização para dados reais ou go-live.

## D-37 · CONV-40: encerramento local de conversas em lote · 2026-12-13

- Criar permissão própria `conv.close.bulk`; por padrão só Master a recebe, e somente Master pode concedê-la explicitamente. A concessão decide quais perfis de supervisor/administrador estão autorizados; não ampliar `conv.close` dos agentes.
- Operação aceita 1–100 conversas com suas versões, todas da mesma fila, ativas (`fila` ou `em_atendimento`) e visíveis ao ator segundo o escopo vigente. Validar todas antes de qualquer mutação e executar uma transação atômica; item inexistente/fora de escopo resulta em 404 uniforme; estado/versão divergente resulta em 409 sem fechamento parcial.
- Um motivo ativo é obrigatório; tag de conversão ativa do tipo `conversation` é opcional. Cada protocolo recebe evento de timeline e auditoria próprios. A mensagem de encerramento continua indisponível enquanto não houver provedor/autorização: recusar texto não vazio explicitamente, nunca simular envio nem marcar como entregue.
- UI de Entrada filtra por uma fila, permite selecionar todas as conversas filtradas/carregadas (até 100) ou seleção individual e confirma a contagem antes da ação. A cópia da UI informa que nenhum texto será enviado. Não confundir esse limite de interface com paginação inexistente do endpoint atual.
- Resultado esperado nesta fatia: fechar a rota/UI local de ENCERRAMENTO sem envio; CONV-40 permanece PARCIAL até provedor aprovado para cumprir a opção de mensagem, além do aceite funcional do cliente. Nenhum dado real ou serviço externo.


### D-37 · evidência de validação · 2026-12-13

CONV-40 API 2/2 e UI 2/2 passaram em stack local isolada. Regressão fresca: DB checks 100/100 e E2E 113 pass/0 fail/2 skips declarados; os focais remanescentes, incluindo CTT-28 Chrome 12/12, persistência, seed guard production, readiness 503→200 e varredura de logs 0 também passaram em etapas separadas. A execução integrada única foi interrompida pelo limite da sessão durante CTT-28 (exit 143); essa etapa foi rodada separadamente contra a mesma imagem. CONV-40 segue PARCIAL por envio opcional sem provedor e aceite funcional. Relatório: `docs/qa/CONV40-BULK-CLOSE-QA-20261213.md`. Stack exata parada; volumes preservados. Sem deploy, produção, servidor, EasyPanel ou GitHub remoto.

## D-38 · aplicação manual de tags em conversas

- Implementar CONV-36 somente para tags `conversation` ativas, escolhidas manualmente por usuário autorizado; não ligar classificação automática nem tags `ai`.
- Introduzir `conv.tag.apply`, concedida por padrão somente ao Master; só Master pode conceder a chave. A aplicação exige também `conv.view` e visibilidade do protocolo. Esta chave é uma salvaguarda técnica para a ação aprovada de taguear conversa; não altera o rótulo ➕ da sugestão de configurar permissão por tipo.
- Substituir o conjunto integralmente, com optimistic version, apenas em conversas abertas; após encerrar, preservar associações como histórico imutável. Cada mutação é transacional e auditável, mas logs guardam contagem, não rótulos.
- O cabeçalho mostra/edita tags em protocolos visíveis enquanto abertos; o filtro da fila por tag também foi implementado localmente. Nenhum envio externo ou dado real.

### Evidência D-38 · 2026-12-13

Migration 0082, rotas, controle de permissão Master-only por padrão, substituição transacional com versão, bloqueio pós-encerramento, filtro da fila e UI passaram: API/PostgreSQL 1/1, Chrome 2/2, verificações de banco 102/102. Artefatos `artifacts/qa/20261213T222956Z-conv36/`; relatório `docs/qa/CONV36-CONVERSATION-TAGS-QA-20261213.md`. CONV-36 permanece PARCIAL até aceite e integração operacional; classificação automática segue GATED em BL-09. Stack QA parada por nome exato, volumes sintéticos preservados; sem servidor, EasyPanel, serviços existentes ou GitHub remoto alterados.

## D-39 · Flow a partir do motivo de encerramento · 2026-12-14

- Cada motivo pode manter uma regra versionada com modelo, etapa aberta inicial e responsável ativo do mesmo tenant. Configuração exige `access.manage` e `flow.config.manage`; regra inativa permanece registrada para histórico e não executa.
- O modal de encerramento consulta a regra e apresenta prévia editável de título, etapa aberta e responsável. Skip fica explicitamente configurado e é falso por padrão. O fechamento valida versão da conversa e revisão da regra; se algum dado mudou ou o destino ficou inativo, falha sem fechar a conversa.
- Confirmar fechamento e criar o Flow são uma única transação. A criação é efeito da regra autorizada por configuração, então o usuário que fecha precisa de `conv.close`, mas não recebe `flow.create` por esse motivo. Sem regra ativa, fechamento mantém o comportamento atual. Nenhuma mensagem externa é enviada.
- Esta decisão cobre o gatilho por motivo de encerramento descrito em CONV-32. A movimentação de card existente por tag de conversão também citada em CONV-32 permanece uma fatia distinta a implementar; não inferir conversão/venda por status ou motivo.
- Os rótulos normativos permanecem intactos; nada aqui habilita tag automática/IA, canal real ou dados reais.

### Evidência D-39 · 2026-12-13

Migration 0083, API de configuração/prévia/fechamento e interfaces de configuração/encerramento foram implementadas localmente. Teste PostgreSQL 1/1 cobre usuário sem permissão (403), tenant vizinho (404), prévia, revisão obsoleta sem fechamento e criação de Flow/timeline após revisão atual. Build backend Node 22 e typecheck/bundle frontend passaram. Verificação integrada fresca: DB checks 102/102, E2E 113/0/2 skips, focais, persistência 1/1, readiness 503→200 e scan de logs 0. Relatório `docs/qa/CONV32-CLOSE-FLOW-QA-20261213.md`; evidência `artifacts/qa/20261213T231431Z/` com SHA256SUMS. CONV-32 continua parcial: movimentação de Flow existente pela tag de conversão não implementada; aceite e operação reais continuam pendentes. Sem deploy, produção, EasyPanel, servidor ou serviços preexistentes.

## D-40 · movimentação de Flow por tag de conversão · 2026-12-13

- Uma tag explícita do catálogo `conversation` pode ser vinculada a um modelo e uma etapa destino. Só etapas abertas ou terminais “ganho” (oportunidade) e “finalizado” (processo) são destinos válidos; perdido/cancelado exigem motivo próprio e não são inferidos pela tag.
- Na prévia do encerramento, contar Flows abertos do modelo para o contato. Zero: aplicar a tag sem mover Flow. Um: mostrar modelo e transição de etapa, sem expor título/ID do card, e mover na mesma transação do encerramento. Mais de um: falhar fechado com conflito; não encerrar nem escolher arbitrariamente.
- Exigir revisão vigente da regra e versão vigente do card. Mudança concorrente ou checklist pendente bloqueador desfaz a transação. Ao mover para “ganho”, executar automações já existentes de ganho. A ação decorre da regra autorizada pelo gerente e de `conv.close`; não concede `flow.move` ao agente.
- Não criar tipo global de tag nem inferir conversão a partir de status. Fechamento coletivo continua sem movimentação configurada neste escopo. Nenhum serviço externo ou dado real.

### Atualização de evidência D-40 · 2026-12-14

Chrome headless cobriu zero/um/múltiplos candidatos no modal de encerramento em 3/3 cenários: transição, visibilidade, bloqueio de duplicidade e payload conferido. Base E2E 113/0/2 skips e DB 102/102 em projeto QA novo. Ver `artifacts/qa/20261214T001540Z/` e `docs/qa/CONV32-CLOSE-FLOW-QA-20261213.md`. O runner integrado completo passou em QA limpo após corrigir a corrida de espera no teste. Permanecem revisão independente e aceite operacional; não autoriza produção.

## D-41 · bloquear permissões marcadas como sugestão · 2026-12-14

- Preservar os grants já armazenados para histórico, mas não os tratar como efetivos enquanto a permissão de ação estiver marcada ➕ na PROP. A UI não oferece a concessão, `/api/me` omite a chave e a função central de autorização recusa o uso, inclusive para grants legados.
- `conv.chat`, `dsp.pause`, `dsp.end`, `dsp.report`, `dsp.recipients.view`, `flow.view_global`, `flow.edit`, `flow.assign`, `flow.move`, `flow.close`, `flow.task.assign` e `flow.value.view` passam a indisponíveis até aprovação específica. Na permissão mista de Listas, `lst.manage` permanece para criar rascunhos (✔); `lst.edit` representa editar/duplicar (➕) e também governa alteração de contatos vinculados. Com `dsp.approve_volume`, eram 14 chaves indisponíveis no catálogo de 70; D-42 registra mais uma permissão a bloquear.
- Migration 0085 adiciona `lst.edit` sem apagar ou reescrever grants antigos. O verificador estático aceita somente as treze chaves com implementação deliberadamente bloqueada; ainda não substitui auditoria semântica do catálogo. Rótulos das fontes não foram alterados.
- Gate global BL-01 continua aberto: esta reconciliação cobre apenas essas propostas explicitamente marcadas, não fecha a matriz completa de perfis/ações nem libera primeiro cliente.

### Evidência D-41 · 2026-12-14

Verificação integrada após incluir as permissões propostas de Flows e dashboards: DB 102/102; E2E base 114 pass/0 falhas/2 skips declarados; focais CONV-40 API/UI 4/4, CONV-36 API/UI 3/3, CONV-32 API/configuração/prévia 6/6, roteamento 9/9, CTT-19 7/7, FLW-19 UI 1/1, D-31 1/1, CONV-39 UI 7/7, BL-01 UI 5/5, D-34 1/1, C-11 1/1, CONV-12 1/1, logout 10/10, CTT-27 UI 1/1 e CTT-28 UI 12/12; persistência 1/1, seed de produção recusado, readiness 503→200 e scan de logs 0. Testes provam que `flow.move` e `scope=global` seguem negados e que a criação com responsável padrão diferente é recusada antes do INSERT; o formulário explica a limitação. Evidência e SHA256SUMS em `artifacts/qa/20261214T012403Z/`. BL-01 semântico e gates globais continuam abertos; a automação de oportunidade ganha não pode ser iniciada por movimentação manual enquanto `flow.move` estiver em proposta. A movimentação autorizada por encerramento/tag (`conv.close`, D-40) permanece separada.

## D-42 · impedir autoaprovação de descontos sem pedido · 2026-12-14

- `products.discount.approve` permanece proposta (PROP §3.5) e sem decisão que aprove o fluxo atual. A rota existente cria um registro diretamente como `approved`, com ator, percentual e política informados pelo próprio solicitante; não exige pedido/desconto pendente nem aprovador distinto.
- Marcar a permissão como indisponível, preservar grants legados e bloquear novas concessões e uso efetivo pela checagem central. A rota fica preservada para rastreabilidade, mas deve responder `403 permission_unavailable` sem escrita. Não alterar as permissões de gestão de políticas (`products.discount.manage`) nem a execução do simulador.
- Reabrir somente quando houver objeto de pedido/desconto pendente, limite derivado da política, aprovador distinto autorizado, transição de estado atômica e trilha de auditoria. Nenhuma migração de dados é necessária.

### Evidência D-42 · 2026-12-14

`scripts/verify-local.sh` passou no projeto isolado `doctorsale-d42qa-20261214`: db-checks 102/102; E2E 114/114 passáveis, 0 falhas e 2 skips declarados; focais registrados; persistência 1/1; readiness 503→200; log scan 0. O E2E de BL-01 confirma 403 `permission_unavailable` para `POST /api/products/discount-approvals`; teste de rota de acesso confirma que Master não consegue conceder a chave e nenhuma escrita ocorre; UI sintética apresenta a permissão indisponível. `scripts/check-permission-references.mjs` reporta 70 declaradas, 55 concedíveis, 15 indisponíveis, sem referências inesperadas, mas continua heurístico. Evidência e hashes verificados em `artifacts/qa/20261214T014522Z/`. Stack parada; volumes sintéticos preservados. Nenhum servidor/EasyPanel/serviço existente foi acessado ou alterado.

## D-43 · exclusão definitiva de produto exclusiva do Master · 2026-12-14

- PRD-08 validado permite excluir itens sem uso, mas PROP §3.5 lista para os perfis comuns “editar e inativar (sem excluir)”. Manter a exclusão somente para o perfil Master; o fluxo existente continua limitado a item nunca usado, sem pedidos/orçamentos, movimentos, listas, cross-selling ou arquivos.
- `products.delete` é sinalizada `masterOnly`; novos perfis comuns não recebem a permissão. `/api/me` filtra grants legados de perfis comuns e `need()` recusa a operação antes de consultar o item. A UI mantém legado marcado/desativado e explica a restrição. O Master segue com a permissão seed e a ação aprovada.
- Nenhum grant armazenado ou dado de produto é removido por esta decisão. Teste de integração injeta grant legado sintético, verifica omissão em `/api/me`, recebe `403 permission_master_only` na rota e restaura exatamente o grant anterior.

### Evidência D-43 · 2026-12-14

No Compose QA isolado `doctorsale-prm-d43-20261214`: db-checks 102/102; E2E 114 aprovados/0 falhas/2 skips; focais CONV-40 API/UI 4/4, CONV-36 API/UI 3/3, CONV-32 API/configuração/prévia 6/6, roteamento 9/9, CTT-19 7/7, FLW-19 UI 1/1, D-31 1/1, CONV-39 UI 7/7, BL-01 UI 6/6, D-34 1/1, C-11 1/1, CONV-12 1/1, logout 10/10, CTT-27 UI 1/1 e CTT-28 UI 12/12; persistência 1/1, seed production guard, readiness 503→200 e scan de logs 0. O teste de grant legado e runtime passou 1/1 em repetição focal depois da suíte integrada. Uma primeira execução foi interrompida por uma corrida no teste Chrome de CONV-36; a espera passou a aguardar a requisição filtrada exata e a execução integral seguinte passou. Evidência e SHA256SUMS em `artifacts/qa/20261214T015902Z/`. Stack QA parada; volumes preservados. Sem alteração em produção/EasyPanel/serviços existentes.

### Errata de inventário · contagem das permissões · 2026-12-14

A checagem semântica da regra Master-only mostrou que a contagem anterior de 55 concessíveis incluía `products.delete`, embora `masterOnly: true` e a API/UI impeçam conceder essa chave a perfis comuns. A contagem correta é 54 concedíveis a perfis comuns, 1 disponível somente ao Master e 15 indisponíveis. O verificador `scripts/check-permission-references.mjs` foi ajustado para reportar as três categorias separadamente. A revisão semântica integral do BL-01 permanece pendente; esta errata corrige apenas o inventário, sem alterar direitos ou grants.
