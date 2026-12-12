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
