# Inventário técnico de dados · preparação do primeiro cliente

**Estado:** levantamento preliminar de código; não é avaliação jurídica, aprovação de base legal nem autorização de dados reais.
**Referência inspecionada:** worktree local `codex/prod-readiness-local`, HEAD `4383e87abfb15da192e22dc33d23cbe56f65b7d8` (2026-12-16), com migrations até `0092`.
**Limite operacional:** nenhuma consulta ou alteração ao servidor EasyPanel/produção foi feita para este inventário.

**Checklist de gate regulatório/operacional:** ver `LEGAL-READINESS-CHECKLIST-FIRST-CUSTOMER-20261216.md` (fontes oficiais consultadas em 2026-12-16; nenhum parecer, base legal ou decisão do cliente presumidos).

## 1. Categorias de dados observadas no esquema e runtime

| Categoria | Dados que o código permite armazenar | Superfícies principais | Observação de proteção |
|---|---|---|---|
| Organização e identidade | Nome/slug/tipo da organização; nome, e-mail, perfil, status e hash de senha de usuários; sessões (hash de token); convites (hash de token, e-mail/nome, validade e estados); grupos e vínculos | `organizations`, `users`, `sessions`, `user_invitations`, `access_*`, `groups` | Sessões persistem hashes, não o cookie em claro. Convite não é enviado por e-mail pelo runtime atual; a entrega manual permanece operacionalmente sensível. |
| Contatos e empresas | Nome, telefone, e-mail; dados cadastrais da empresa, CNPJ/inscrições, endereço e perfis sociais; vínculos profissionais e gerente de conta | `contacts`, `companies`, `contact_professional`, `contact_social_profiles` | CNPJ e identificadores podem ser dados pessoais ou empresariais. RLS e chaves compostas dão isolamento por organização; isso não substitui a revisão de finalidade e acesso. |
| Saúde, consentimento e informação sensível | CPF, convênio/plano, data de nascimento, sexo, observações livres; eventos de consentimento promocional; documentos anexados e validade | `contact_sensitive`, `contacts`, `contact_observations`, `contact_marketing_consent_events`, `crm_documents` | `contact.sensitive.read` protege campos sensíveis, documentos e outras superfícies implementadas. Observações e conteúdo livre podem conter dados de saúde mesmo quando não foram escritos para isso. |
| Conversas e atividades | Conteúdo de mensagens, direção, autoria e horários; eventos/transferências; pendências e observações; atividades e lembretes; respostas rápidas e chat interno | `messages`, `conversation_events`, `conversation_pendencies`, `contact_activities`, `internal_chat_messages`, `personal_quick_replies`, entre outras | Conteúdo livre pode conter identificadores, informação de saúde ou dados de terceiros. O canal existente no código é simulado; não há prova de integração real habilitada. |
| E-mail local | Endereços, assunto, remetente/destinatário, corpo, horários, estado, tags e histórico | `email_accounts`, `email_items`, `email_thread_messages`, eventos associados | Migration `0043` restringe provider a `local_fixture`; não armazena credencial OAuth nesta fatia. A fila é local/sintética e não demonstra integração com caixa externa. Retenção/purga não está definida. |
| Dados comerciais e operacionais | Produtos/serviços, preços, estoque, custo/margem, políticas, listas/campanhas, requisições, flows, tarefas, responsáveis e notas | `products`, `payment_rules`, `discount_*`, `lst_*`, `dsp_*`, `requisitions`, `flows`, `flow_tasks` | Podem conter dados financeiros, notas livres ou vínculos com pessoas. A visibilidade de custo/margem possui controle próprio. O status “simulado” não autoriza campanhas externas. |
| Arquivos privados | Foto manual do contato; documento do contato/empresa; arquivo de produto; nome original, tipo, tamanho, validade e referência opaca de armazenamento | `contact_photos`, `crm_documents`, `product_files`, `private_object_deletion_queue` | Em produção, upload falha fechado sem storage S3-compatible e ClamAV. QA local validou Garage/ClamAV descartáveis, não provedor comercial, EasyPanel, retenção nem região. |
| Auditoria e segurança | Ator, ação, tipo/ID do objeto, data e detalhes permitidos; metadados de limitação de login | `audit_events`, `login_throttle_*`, `contact_change_history` | Histórico de alterações de contato registra nomes de campos, não valores anteriores/novos. `audit.ts` filtra `detail` por allowlist. A política de retenção/acesso à auditoria ainda precisa de aceite. |

## 2. Fluxos externos observados e não observados

- **Atual no código QA:** navegador → web/Nginx → API → PostgreSQL. Os testes e verificações descritos nos relatórios desta branch usam tenant e dados sintéticos.
- **Canais:** canais e campanhas são simulados/local-only nesta fatia; não foi encontrado cliente de produção para WhatsApp, Telegram, Instagram, e-mail, telefonia ou agenda. Isso não comprova que um servidor externo esteja configurado dessa forma; runtime EasyPanel não foi inspecionado.
- **Arquivos:** a API pode falar com um endpoint S3-compatible e um `clamd` configurados. A inspeção verificou o adapter em serviços descartáveis, não o fornecedor, contrato, localização, subprocessadores, política de cópia/exclusão ou configuração de produção.
- **OCR/IA:** CTT-22 responde `ocrStatus: not_configured`; não há envio de documentos para OCR. Provedor/modelo e autorização de processamento continuam ausentes.
- **Logs:** a configuração de redaction remove headers, query, body, URL, cookies, autorização, senha, e-mail, CPF e telefone das entradas HTTP do logger. A auditoria aceita somente chaves de detalhe predefinidas. Esta leitura de configuração não substitui teste de todos os caminhos de erro nem observação dos logs de produção.

## 3. Retenção, exclusão e cópias

**Não existe neste levantamento uma tabela aprovada de retenção e eliminação** para usuários, contatos, mensagens, atividades, e-mail, auditoria ou registros comerciais. O sistema preserva histórico em vários fluxos; exclusão de contato pode cascatar em algumas tabelas, enquanto outras relações restringem a exclusão. Arquivos S3 removidos usam fila de exclusão/retry; isso comprova execução técnica local, não eliminação de versões, réplicas ou cópias do fornecedor. Convites expiram/revogam o uso do token, mas isso não equivale a uma política geral de purga.

A direção dispensou backup/restore como gate de lançamento; essa dispensa não define retenção, eliminação, cópias de fornecedores ou atendimento a pedidos do titular.

## 4. Evidência técnica associada

- Controle de dados sensíveis e atividade: `docs/qa/ACTIVITY-SENSITIVE-ACCESS-D30-20261213.md`.
- Custos/margens: `docs/qa/PRODUCT-COST-SENSITIVE-D31-20261213.md`.
- Documentos de CRM: `docs/qa/CTT22-DOCUMENTS-QA-20261213.md`.
- Storage/antimalware em stack descartável: `docs/qa/PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md`.
- Regressão integrada após migrations 0071–0072: `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`.
- Carga somente leitura local, sem dado real: `docs/qa/D07-LOCAL-LOAD-QA-20261213.md`.

Essas evidências sustentam comportamentos locais específicos. Não provam que a implantação de produção corresponda ao worktree ou que todo conteúdo sensível esteja classificado corretamente.

## 4.1 Reconciliação do inventário com o candidato até migration 0092 · 2026-12-16

A referência anterior `87c9186` antecedia migrations `0061`–`0092` e parte das rotas/UI atuais. A leitura desta revisão confirma que as categorias da tabela acima continuam representativas, mas o inventário anterior não nomeava alguns campos/fluxos introduzidos depois. Complementos observados no código candidato:

- **Identidade e acesso:** convites de usuário guardam e-mail/nome, hash do token, vencimento, tentativas e estados; sessões permitem revogação administrativa. O token bruto do convite não é persistido. A entrega do convite permanece manual.
- **Atendimento:** mensagens e eventos incluem tags, motivo/tag de encerramento e eventos de transferência; observação de transferência é texto livre (até 500 caracteres). Notificações de transferência armazenam destinatário, conversa, evento e horários de leitura. Lembretes/notificações de atividades registram destinatário e estado de leitura. Esses campos podem revelar contexto de relacionamento ou saúde se preenchidos com esse conteúdo.
- **Flow e requisição/orçamento:** tarefas/checklists registram responsável, atribuidor, prazo, estado e histórico; eventos podem vincular conversa e Flow. Configurações de orçamento armazenam categoria, apresentação, cores/estilo e validade. Isso amplia os dados comerciais e texto livre já citados; não cria prova de envio externo.
- **Listas públicas:** migration `0091` adiciona links com SHA-256 do bearer token, autor e timestamps de criação/revogação ligados à lista e ao snapshot. O token bruto existe no link entregue ao usuário e não é armazenado. A consulta anônima retorna payload de snapshot publicado e válido, sem IDs/atributos do tenant conforme o contrato local; qualquer oferta, item, preço ou apresentação incluídos tornam-se públicos para quem tiver o link. Emissão explícita não comprova que o cliente aprovou a divulgação.
- **Importação/exportação:** cadastro/importação de contatos e produtos aceita CSV; exportações geram arquivos fora da persistência do sistema para o navegador do usuário. Limites e exclusões de campos estão nos contratos/QA correspondentes, mas não controlam cópias feitas pelo usuário após o download.
- **Mudanças e eliminação de arquivos:** histórico registra alteração de gerente/campos e metadados de transferências. A fila de exclusão privada guarda chave opaca, contagem de tentativas, timestamps e código de erro limitado; não guarda o conteúdo do arquivo. Isso não prova deleção de versões ou cópias no fornecedor.
- **Permissões:** migrations `0085`–`0087` alteram disponibilidade e concessão de permissões e implementam histórico da mudança de gerente. A matriz ainda possui decisões/propostas em aberto; o código não converte esses estados em aprovação de produto.

Esta reconciliação é uma leitura estática de migrations/código e contratos, sem inspeção de storage ou logs externos. Não reclassifica sensibilidade legal, finalidade, controlador/operador, base legal ou prazo de retenção. O runtime público continua sem SHA/digest verificável e em schema `0058`; esses dados adicionais do candidato não devem ser presumidos presentes no servidor.

## 5. Gate para primeiro cliente

Antes de qualquer dado real, a empresa e seus responsáveis competentes ainda precisam documentar e aceitar: finalidade por fluxo e módulo; papéis de controlador/operador; base legal e transparência/consentimento aplicáveis; dados estritamente necessários por jornada Saúde e Negócios; retenção e eliminação por tabela, objeto, auditoria e fornecedor; acesso e resposta a solicitações; subprocessadores, região e termos de storage/canais; procedimento de incidente e operação; revisão de segurança/privacidade do ambiente EasyPanel; e aceite funcional explícito. Nenhuma conclusão jurídica é feita aqui.

Até essas decisões e a autorização específica, manter somente dados sintéticos, OCR/IA e canais reais desligados e uploads reais bloqueados. O servidor continua intocado.
