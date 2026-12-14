# DoctorSale · programa para produção completa

**Estado em 2026-12-12:** plano de execução, sem aprovação de arquitetura ou de uso de dados reais. O serviço em `doctorsale.com.br` é uma avaliação sintética acessível, não uma release de produção. Este plano não transforma propostas, itens em validação ou decisões pendentes em requisitos aprovados.

**Dispensa posterior da direção:** rotação de credenciais, backup/restore e nomeação de responsável operacional humano foram retirados dos gates do primeiro lançamento. O risco permanece não mitigado e aceito pela direção. Codex coordena o trabalho técnico, sem plantão contínuo.

## Alvo

Entregar e operar todos os requisitos **aprovados** de Saúde e Negócios no inventário de produto, com as integrações reais exigidas por esses fluxos, segurança, recuperação, observabilidade e aceite operacional. Itens `Aplicado` no mockup, `Em validação`, `Sugestão`, `Proposta` e `Pendente` exigem decisão explícita antes de integrar o alvo. `COB-01` permanece fora do escopo documentado. As decisões técnicas e interpretações delegadas estão em [technical-decisions.md](technical-decisions.md) e na [matriz de decisões do coordenador](coordinator-decisions.md); autorizações comerciais, legais e de privacidade reservadas à direção continuam em [decisions.md](decisions.md).

O marco final exige evidência por requisito: comportamento em interface e API, autorização no servidor, persistência, erro e recuperação, acessibilidade aplicável, teste com dados sintéticos, integração real em ambiente controlado e aceite de produto. Build verde e HTTP 200 isolados não bastam.

## Sequência de execução

| Etapa | Trabalho | Saída verificável | Dependência |
|---|---|---|---|
| 0 · Conter e estabilizar avaliação | Remover variáveis de bootstrap após uso; tornar permanente no Git a conexão `web` → rede `easypanel`; corrigir mensagens de ambiente e organização padrão; reconciliar GitHub, Orca e registros. Rotação foi dispensada como gate. | Código revisado e release reproduzível; implantação só após autorização específica, que está suspensa pela instrução de não tocar no servidor. | Restrição atual da direção: sem alteração no servidor. |
| 1 · Decidir a arquitetura | Coordenação técnica desta execução: Codex. Decisões T-01 a T-14 registradas; detalhar ADRs de domínio; encaminhar escolhas comerciais, privacidade e uso de dados à direção. Nomeação de responsável operacional humano dispensada como gate. | ADRs técnicos e matriz de decisões e pendências explícitas. | Direção mantém decisões de negócio e autorizações reservadas. |
| 2 · Base técnica | CI, release por commit revisado, ambientes isolados, gestão de segredos, monitoramento, alertas, capacidade e rollback compatível com migrações. Backup/restore foi dispensado como gate. | CI remoto verde (run `49001269507`, commit `4711abf`); falta revisão/merge de release, operação/observabilidade e validação do ambiente real. A estabilidade das fixtures DSP deve continuar sob observação após duas falhas intermitentes. | Etapa 1. |
| 3 · Identidade e autorização | Política de senha e hash, redefinição, convite/onboarding, segundo fator conforme decisão, sessões, matriz de permissões em três camadas, isolamento de tenant e auditoria. | Testes de abuso, concorrência, revogação, acesso indevido e recuperação; revisão independente. | Etapa 1. |
| 4 · Produto completo | Fechar os IDs aprovados por dependência: configurações; canais e atendimento; contatos; produtos; atividades, requisição/orçamento e Flows; agenda; listas/disparos; Copilot e dashboards; integrações e segurança. Saúde e Negócios têm aceite separado. | Mapa de lacunas sem `PARCIAL`, `AUSENTE` ou `GATED` para IDs aprovados no escopo; cada exceção tem decisão explícita. | Etapas 1–3 e decisões por módulo. |
| 5 · Homologação e lançamento | E2E com integrações reais em ambiente controlado, revisão de segurança e privacidade, carga, restauração, ensaio de release e rollback, aceite visual/funcional e autorização de go-live. | Ata de aceite com versão, evidências, riscos residuais, responsáveis e plano de retorno. | Etapas 2–4. |

## Gates de go-live

1. Nenhum dado real entra na avaliação atual. Uso real depende de decisão de privacidade, base operacional e autorização específica.
2. **Dispensado pela direção:** invalidar credenciais expostas por rotação; a direção aceita o risco atual, sem afirmar que houve rotação.
3. **Dispensado pela direção:** backup/restore não é critério para o primeiro lançamento; a recuperabilidade não foi comprovada.
4. Identidade, autorização, auditoria, retenção e isolamento Saúde/Negócios estão decididos e testados.
5. Todos os requisitos aprovados no alvo completo têm aceite funcional e operacional. Itens pendentes mantêm seu rótulo até decisão.
6. Integrações reais só são ativadas após contratos, credenciais, limites, falhas, custos e autorização definidos.
7. Versão, migrações, rollback, monitoramento e resposta a incidente têm procedimento registrado; responsável operacional humano foi dispensado como gate pela direção.

## Decisões delegadas e próximas dependências

Em 2026-12-12, o coordenador registrou escolhas para TOTP, perfis e negação por padrão, placeholders, unidade administrativa, transferências, horários, conversão, agenda e provedores técnicos. Ver [coordinator-decisions.md](coordinator-decisions.md). Os rótulos normativos continuam inalterados. Essas escolhas permitem preparar fatias técnicas; não aprovam requisitos ainda rotulados como Proposta/Sugestão/Pendente, não ativam provedores e não autorizam dados reais.

A próxima execução técnica deve seguir a ordem de dependência do mapa F0→F1, começando por autorização/perfis e revisão de acesso, limitada aos requisitos aprovados. Privacidade/base legal e autorização da empresa, contratos/custos/credenciais, aceite da primeira empresa e operação/observabilidade continuam gates para qualquer uso real. A restrição explícita de não alterar o servidor continua vigente. A proposta de rotação em [rotation-runbook.md](rotation-runbook.md) permanece sem execução e dispensada como gate.

### CTT-22 · documentos de contatos e empresas

O requisito aprovado pede anexar e visualizar documentos, tipo/nome/data e percentual de OCR, validade com alerta, tipos configurados conforme Saúde/Negócios e acesso restrito. PRM-R10 exige que documento não seja acessível apenas por `contact.read`. A execução deve seguir T-05: bytes em storage privado compatível com S3, criptografia em trânsito/repouso, verificação de conteúdo e varredura antimalware; metadados e tenant no PostgreSQL. Sequência de aceite local: (1) adapter S3 configurável e fail-closed; (2) verificador antimalware com falha fechada; (3) metadados tenant-scoped para contato e empresa e tipos/validade configuráveis sem permitir leitura por perfil sem `contact.sensitive.read`; (4) UI de inclusão/listagem/visualização e alertas de vencimento sem expor metadados em buscas/timelines sem grant; (5) OCR só após definir mecanismo/estado de processamento e aprovar envio de conteúdo a esse processamento. E2E usa arquivos sintéticos e S3/clamd descartáveis.

Provedor comercial, contrato/custo, credenciais e retenção/base legal continuam reservados à direção. Até haver esses itens e verificação em ambiente controlado, não habilitar uploads com dados reais nem declarar CTT-22/PRM-R10 concluídos. Servidor de produção permanece intocado.

Follow-up local em 2026-12-13: migrations 0001–0070, S3 SigV4 PUT/GET/DELETE, ClamAV INSTREAM limpo/EICAR, fila/sweeper e `PrivateObjectDeletionWorker` passaram em stacks descartáveis PostgreSQL/Garage/ClamAV, com credenciais sintéticas; relatório `docs/qa/PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md`. A assinatura SigV4 foi corrigida após a primeira tentativa falhar. Isso valida os componentes contra serviço compatível local, não o provedor comercial, configuração EasyPanel, retenção, TLS/proxy ou uso com dados reais. CTT-22 foi atualizado para PARCIAL após API e UI locais; OCR, alertas agendados, provider/configuração de produção, retenção/base legal e migração de arquivos de Produtos permanecem pendentes. PRD-05 continua parcial nos pontos descritos acima.

Verificação integrada CTT-22 em 2026-12-13: `scripts/verify-local.sh` passou em Compose isolado e Node 22.23.4 com DB 92/92; E2E 108 pass/0 fail/2 skips (incluindo documentos 2/2); custo sensível 1/1; UI CONV-39 7/7, BL-01 3/3, CONV-12 1/1, logout 10 cenários; persistência 1/1; readiness 503→200 e log scan 0. Imagens haviam sido compiladas a partir do mesmo worktree antes da rodada e foram reutilizadas após indisponibilidade de DNS do registry. Evidência `docs/qa/INTEGRATED-VERIFY-CTT22-20261213.md`; manifesto/hash em `artifacts/qa/20261213T071326Z/`. QA Compose parado com volumes preservados. Esta regressão não substitui aceite, provider comercial, privacidade/base legal ou go-live.

## Follow-up local · T-06 cookie de sessão `__Host-` · 2026-12-14

Quando `cookieSecure=true`, emissão, leitura, expiração e logout usam `__Host-ds_session` com `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/` e sem `Domain`. HTTP local mantém `ds_session`. O handler não aceita o nome antigo em configuração segura. Focal auth-hardening passou 17/17 em Node 22, incluindo expiração/read-back do prefixo e recusa do cookie não prefixado; backend typecheck passou. Relatório `docs/qa/HOST-COOKIE-T06-QA-20261214.md`. A mudança não foi publicada: sessão antiga de `ds_session` não autentica sob o novo modo seguro e usuários terão de entrar novamente quando essa versão for implantada. Proxy/TLS/HSTS, cabeçalhos externos e verificação por domínio continuam pendentes; sem acesso ou mudança no EasyPanel/servidor.

## Evidência e limites

Recontagem mecânica atual do mapa, em 2026-12-14 após CONV-31: 31 `PRONTO`, 118 `PARCIAL`, 23 `AUSENTE` e 75 `GATED` nas 273 linhas classificadas (224 IDs de REC §1, 32 IDs PERM/PRM-R/C e 17 itens de configuração §9), além de 20 `PENDENTE`, 5 `N/A` e 1 `MOCKUP`. Nas 224 linhas REC §1: 17 `PRONTO`, 91 `PARCIAL`, 20 `AUSENTE`, 71 `GATED`, 19 `PENDENTE`, 5 `N/A` e 1 `MOCKUP`. `PRONTO` significa evidência local para um critério, não aptidão de produção. A contagem é mecânica, não uma revisão funcional individual nem aceite; a revisão semântica das 247 rotas continua incompleta. Fontes e ressalvas estão em [evidence/manifest.md](evidence/manifest.md) e `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`. Nenhum teste de carga, restore, integração real ou uso com dados reais foi executado para este plano.

## Follow-up local · D-31 PRM-R10 custo e margem · 2026-12-13

Migration `0069_product_cost_sensitive_access.sql` adiciona `cost_cents` opcional. API e UI agora mostram custo/margem somente com `products.cost.view`, escrita também limitada a usuários com `products.create`/`products.edit`; sem grant a resposta omite os dados e tentativa de escrita é negada. Auditoria não armazena valores financeiros. A verificação Compose isolada passou db-checks 80/80, E2E 106 pass/0 fail/2 skips, foco custo 1/1, UI de permissões 3/3, persistência 1/1, readiness 503/200 e log scan 0. Evidência bruta com SHA256 em `artifacts/qa/20261213T053816Z/`; os recursos exclusivos foram removidos e `doctorsale-verify` permaneceu saudável. Relatório focal: `docs/qa/PRODUCT-COST-SENSITIVE-D31-20261213.md`.

D-31 supersede D-24 somente para `products.cost.view`; `products.export` e `dsp.approve_volume` permanecem indisponíveis. PRM-R10 continua parcial por CTT-22/documentos e revisão ampla. As alterações seguem locais, sem commit/push/deploy; servidor e outros serviços intocados. Ainda não pronto para primeiro cliente.


## Atualização técnica local · 2026-12-12

PRM-R9 (redistribuição segura ao inativar) e convite técnico individual estão implementados no worktree local, com migration `0062`. A regressão backend após a migration passou 846/853 (7 skips), a integração de acesso/onboarding passou 10/10, e a verificação Compose isolada passou 75/75 controles de banco, 81 E2E (2 skips), persistência, readiness e scan de logs. Evidências em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md` e `docs/qa/ONBOARDING-VERIFY-20261212.md`.

Isso não libera o primeiro cliente: a matriz BL-01, outras lacunas de requisitos aprovados, entrega/verificação automatizada de e-mail, revisão independente, privacidade/base legal, aceite da empresa, contratos/credenciais/provedores, observabilidade e autorização de go-live seguem pendentes. Code-splitting reduziu o entry JS para 255,54 kB minificado (79,40 kB gzip); todos os chunks JS ficam abaixo de 100 kB, sem aviso Vite acima de 500 kB. A implantação em `doctorsale.com.br` permanece fora do escopo enquanto a direção proíbe qualquer alteração no servidor.

## Follow-up local · BL-01 e dados sensíveis · 2026-12-13

D-22/D-24 mantêm três permissões sem ação implementada visíveis e não concedíveis (`dsp.approve_volume`, `products.cost.view`, `products.export`), preservando grants legados sem efeito. D-23 restringe leitura e escrita da data de nascimento à permissão `contact.sensitive.read`. API, interface e política de grants passaram nas verificações focais; a execução integrada `artifacts/qa/20261213T012557Z/` passou db-checks 75/75, E2E 82/0/2 skips, UI CONV-39 7/7, UI BL-01 1/1, persistência 1/1, readiness 503/200 e log scan 0. Hashes conferidos e recursos efêmeros removidos. Relatórios: `docs/qa/BL01-PERMISSION-GRANTABILITY-QA-20261212.md` e `docs/qa/CONTACT-BIRTHDATE-ACCESS-QA-20261212.md`.

O resultado continua local e focal; BL-01, PRM-R10, requisitos restantes e gates externos seguem parciais. Nenhuma publicação, deploy ou alteração no servidor foi feita.

## Follow-up local · CONV-25 e acesso negado · 2026-12-12

Adicionada migration 0063 para a permissão aprovada de gestão de respostas pessoais, separada de enviar mensagens. O browser também expôs e a UI agora trata corretamente `403` no resumo do contato, sem rejeição não tratada. E2E integrada 81/83 (2 skips, zero falhas), db-checks 75/75, persistência/readiness/log scan aprovados e Chrome headless com perfil restrito confirmou botão/modal sem ação de inserção nem exceção JS. Ver relatório em `docs/qa/CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md`. Nenhuma matriz de perfil foi inferida; BL-01/PERM-02 segue parcial.

## Follow-up local · Dashboards por página · 2026-12-12

Migration 0064 implementa o grant separado das páginas atuais Visão rápida, Atendimento e Vendas, conforme REC §11.4. Grants `dashboard.view` existentes são preservados na atualização; as APIs conservam seus gates de visibilidade e dados. Migrações `0001`–`0064`, quatro suítes (150/150), typechecks backend/frontend, build Vite e `git diff --check` passaram em recursos locais temporários. Smoke visual não foi executado para esta fatia. Relatório em `docs/qa/DASHBOARD-PAGE-PERMISSION-QA-20261212.md`. Exportação, controle financeiro separado, páginas futuras e demais gaps F1 continuam parciais; sem publicação ou deploy.

## Follow-up local · PRD-05 quatro categorias de arquivo · 2026-12-12

Fotos, vídeos, manuais e apresentações têm suporte local e contagens autorizadas; testes API e Chrome desktop/mobile passaram em Node 22.23.4. A inspeção visual revelou e corrigiu CSP que bloqueava previews Blob. Regressão integrada final 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200, log scan 0 e controles de banco 75/75. Evidência `docs/qa/PRD05-FOUR-CATEGORIES-QA-20261212.md`. PRD-05 permanece parcial por antimalware, análise integral, integração em Conversas/landpages e storage/retention de produção. Primeira cliente continua bloqueada pelos outros gaps e gates. Nenhum deploy ou alteração de servidor.

## Follow-up local · Configuração de motivos de encerramento · 2026-12-12

Migration 0065 adiciona gestão local tenant-scoped de motivos de encerramento com `access.manage`, auditoria, validação e inativação sem exclusão; grants são restritos por coluna e trigger impede renomear motivos usados. UI em Configurações, Fastify inject 30/30 e build/typecheck aprovados. Em Compose/PostgreSQL isolado, CRUD autenticado validou grants, isolamento entre duas organizações, auditoria transacional, trigger de histórico e exclusão de inativos do fluxo de encerramento. DB checks 75/75; regressão E2E 81 pass/0 fail/2 skips; persistência 1/1; readiness 503/200; log scan 0. Chrome headless conferiu visualmente página e estados ativo/inativo com fixture sintética, sem overflow horizontal/exceções JS; `artifacts/qa/20261213-conv38-visual/close-reasons-settings-desktop.png`. Evidência em `docs/qa/CLOSE-REASONS-SETTINGS-QA-20261212.md` e `artifacts/qa/20261212T233736Z/`. CONV-38 continua PARCIAL por observação, pesquisa de satisfação, respostas pós-encerramento, configuração por canal e Flow. D-15 resolve a interpretação técnica da tag: atributo explícito associado a tag `conversation`, sem sétimo tipo global; aceite empresarial segue pendente. BL-01 e gates para primeiro cliente permanecem abertos. Sem publicação, deploy ou alteração do servidor.

## Follow-up local · Tag de conversão em CONV-38 · 2026-12-13

Migration 0066 adiciona referência opcional no encerramento para uma tag ativa do tipo `conversation`, com tenant FK, validação e imutabilidade após encerrar. Modal permite escolher tag; API inclui a referência em detalhe, timeline e auditoria. Build/typechecks aprovados; jornada E2E negou tag inválida sem fechar e confirmou persistência. PostgreSQL isolado confirmou trigger, db-checks 75/75, E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200 e log scan 0. Smoke visual do modal em Chrome headless aprovado; captura `artifacts/qa/20261213-conv38-visual/close-modal-desktop.png`. **Errata:** D-15 já decide a interpretação técnica local: atributo explícito ligado a tag ativa `conversation`, sem novo tipo global e separado do motivo livre. Os rótulos da fonte permanecem; o aceite empresarial segue pendente. Evidência `docs/qa/CONV38-CONVERSION-TAG-QA-20261212.md` e `artifacts/qa/20261213T000048Z/`. Sem commit, push, deploy ou alteração de servidor. CONV-38 e gates globais seguem parciais.

## Follow-up local · movimentação de Flow pela tag de conversão · 2026-12-13

Migration 0084 e regras configuráveis associam tag de conversão a modelo/etapa compatível. Ao fechar conversa com essa tag, zero Flows abertos aplica somente a tag, um Flow move atomicamente e múltiplos retornam conflito sem fechar; revisão, versão e checklist são verificados e automações de oportunidade ganha existentes são preservadas. Configuração e modal foram atualizados. D-40 mantém os rótulos de origem, não cria novo tipo de tag nem infere conversão por status/motivo. API/PostgreSQL 2/2; Chrome da configuração 1/1 e prévia no modal 3/3; DB 102/102, base 113/0/2 skips em QA novo, focais, persistência 1/1, readiness 503→200 e scan de logs 0. O smoke Chrome de configuração revelou corrida na espera de salvamento; a espera foi corrigida e o runner integrado completo passou numa execução limpa. Evidência `docs/qa/CONV32-CLOSE-FLOW-QA-20261213.md` e `artifacts/qa/20261214T001540Z/`. Revisão independente, integração operacional e aceite do cliente continuam pendentes; prontidão global permanece aberta. Sem commit/push, produção/EasyPanel, alteração de servidor ou dados reais.


### BL-01 · concessibilidade de `dsp.approve_volume`

D-22 e D-24 mantêm três chaves sem ação implementada visíveis, mas impedem novas concessões na API/UI; grants legados são preservados sem efeito operacional. `dsp.approve_volume` aguarda limite/fluxo aprovado; `products.cost.view` aguarda campos de custo/margem; `products.export` aguarda endpoint. Catálogo: 65 chaves, 62 concedíveis. Verificação atual: política/rotas 50/50, typecheck, db-checks 75/75, E2E 82 pass/0 fail/2 skips, UI CONV-39 7/7, UI BL-01 1/1 para as três chaves e grants legados, persistência 1/1, readiness 503/200 e logs 0. Evidência `docs/qa/BL01-PERMISSION-GRANTABILITY-QA-20261212.md`, `artifacts/qa/20261213T012557Z/`. BL-01 e prontidão global seguem parciais.

**Reconciliação 2026-12-13:** o parágrafo acima preserva a fotografia histórica D-24. Após D-31, D-33, D-34, D-37 e D-38, o catálogo atual tem 69 chaves, 68 concedíveis; apenas `dsp.approve_volume` continua indisponível. Ainda faltam revisão semântica do catálogo e matriz por perfil; BL-01 permanece parcial.


## Atualização local · CTT-12 links sociais manuais · 2026-12-13

D-27 foi implementada no worktree local com migration 0068. Links HTTPS informados manualmente para seis plataformas são armazenados por organização, podem ser editados/removidos, e não aparecem como canal ativo; auditoria registra somente nomes de campos. Evidência focal: unit 2/2, API E2E 1/1, db-checks 80/80, E2E geral 83 pass/0 fail/2 skips e browser focal 13/13. A última execução completa teve uma falha intermitente de timing no teste CONV-39 (6/7); a correção passou na suíte focal após rerun, mas o verificador completo ainda não foi repetido. Ver `docs/qa/CTT12-MANUAL-SOCIAL-PROFILES-QA-20261213.md`. CTT-12 continua PARCIAL até preenchimento automático e validação real do Telegram. Não houve publicação, deploy ou alteração no servidor.


### Reexecução completa CTT-12 · 2026-12-13

O verificador completo foi repetido em projeto/volumes/porta exclusivos depois de corrigir a espera do teste CONV-39: db-checks 80/80; E2E 83/0/2 skips; CONV-39 7/7; BL-01 1/1; CONV-12 UI/API 1/1; logout UI/API 10/10; persistência 1/1; readiness 503→200; logs 0. Evidência `artifacts/qa/20261213T033913Z/`; recursos exclusivos removidos/conferidos ausentes. Este resultado substitui o relato anterior de repetição focal pendente, sem alterar os gates externos nem a classificação parcial de CTT-12.


## Atualização local · PERM-05 · 2026-12-13 01:02 BRT

D-28 implementada: a prévia de acesso usa o resultado efetivo de `loadUserAccess`, exige `access.view` e não impersona nem retorna conteúdo real. API e browser cobrem escopos, permissões implementadas, sensíveis, negação por falta de permissão e isolamento tenant. PERM-05 passou de AUSENTE para PARCIAL; ainda não demonstra visibilidade completa por módulo nem cobre PRM-R1..R11 e caixas de e-mail externas/alheias. Ver `docs/qa/PERM05-VISIBILITY-PREVIEW-QA-20261213.md`.

A execução integrada Compose exclusiva `artifacts/qa/20261213T035734Z/` passou db-checks 80/80, E2E 84/0/2 skips, PERM-05/BL-01 UI 2/2, CONV-39 7/7, CONV-12 UI/API 1/1, logout UI/API 10/10, persistência 1/1, readiness 503→200 e scan de logs 0. Recurso QA removido e read-back ausente. O primeiro cliente permanece bloqueado por gaps funcionais e gates externos; nenhuma publicação, deploy ou alteração de servidor ocorreu.


## Atualização local · CTT-01/08 · 2026-12-13 01:16 BRT

Ação de telefone/e-mail no card completo adicionada conforme D-29: links nativos user-triggered (`tel:`/`mailto:`), sem chamada/envio automático e sem novo dado pessoal na lista. Build e UI browser 8/8; CTT-01/08 ainda parciais. Detalhes: `docs/qa/CTT01-NATIVE-CONTACT-ACTIONS-QA-20261213.md`, artefatos e hashes em `artifacts/qa/20261213T041840Z/`. Integração Compose maior obteve DB 80/80, E2E 84/0/2, CONV-39 7/7, BL-01/PERM-05 2/2; etapa CONV-12 foi interrompida com código 143 após seis casos PASS, então não conta como regressão completa aprovada. Recursos QA exatos foram removidos; sem alteração de outro serviço ou servidor.

## Reexecução local · persistência/readiness · 2026-12-13

A rodada ampla `artifacts/qa/20261213T042608Z/` passou DB 80/80, E2E 84/0/2 skips, CONV-39 7/7, BL-01 2/2, CONV-12 1/1 e logout 10 cenários, mas não concluiu o ciclo de restart e não é full-green. A persistência foi validada separadamente em `artifacts/qa/20261213-persistence-r8/`: jornada 14/14, DB/API/web reiniciados e healthy, persistência 1/1, readiness 503/200 e log scan 0; recursos exclusivos removidos. Relatório `docs/qa/LOCAL-VERIFY-PERSISTENCE-20261213.md`. O objetivo de primeiro cliente continua aberto por gaps funcionais e gates legais, de privacidade, aceite, provedores e lançamento; servidor segue intocado.

Reconciliação: `PROJECT_STATE.md`, `TRACKING.md`, catálogo e comentário Orca foram atualizados/relidos; refs GitHub main/feature permanecem d5cd615/87c9186. Jira dispensado. Alterações continuam locais, sem commit, push, publicação ou deploy.

## Follow-up local · D-30 e privacidade CTT-21 · 2026-12-13

Atividades e metadados CTT-21 agora são protegidos por `contact.sensitive.read` nos tipos, listagens, timeline e lembretes; a atribuição só aceita perfil ativo com a permissão. CTT-21 E2E foi ampliado no `verify-local.sh`. Backend/frontend build, db-checks 80/80, E2E 105 pass/0 fail/2 skips, UI 7/7 + 2/2 + 12/12 + 10/10, persistência 1/1, readiness 503→200 e log scan 0. O verificador único excedeu o limite de duração depois de CONV-12; as etapas finais foram repetidas separadamente com código zero, portanto o comando agregado não é declarado full-green. Evidências e hashes: `docs/qa/ACTIVITY-SENSITIVE-ACCESS-D30-20261213.md`, `artifacts/qa/20261213T050008Z/` e `artifacts/qa/20261213T050400Z/`. Recursos QA exclusivos removidos e conferidos ausentes; outros serviços permaneceram intactos. PRM-R10, os demais requisitos aprovados e gates legais/empresa/provedores/go-live continuam abertos. Sem commit, push, deploy ou alteração no servidor.


## Follow-up local D-30 · timeline de empresa CTT-23 · 2026-12-13

A auditoria de privacidade identificou exposição residual de metadados da atividade na timeline de empresa CTT-23. A API agora retorna timeline vazia para perfil sem `contact.sensitive.read`, após validar a empresa. Backend typecheck/build e E2E focal sintético passaram (1/1). Evidência com manifesto: `artifacts/qa/20261213T051713Z/`. Compose isolado e seus recursos foram removidos; serviços preexistentes permaneceram intocados. A decisão D-30 e o contrato cobrem timelines de contato e empresa. PRM-R10 e prontidão global continuam parciais. Sem commit, push, deploy ou alteração no servidor.


## Integração local completa · 2026-12-13

Verificador `scripts/verify-local.sh` em Node 22.23.4 e Compose QA exclusivo: DB checks 80/80; E2E 106 pass, 0 fail, 2 skips declarados; CONV-39 UI 7/7; BL-01 UI 2/2; CONV-12 UI/API 1/1; logout UI/API 10 cenários PASS; seed recusado em `production`; persistência 1/1; readiness 503→200; scan de logs 0. Evidência e manifestos: `artifacts/qa/20261213T052410Z/`. Uma tentativa anterior parou no guard allowlist do próprio teste e foi removida; registro em `artifacts/qa/20261213T052211Z/`. Projeto, volumes, redes e imagens exatos foram removidos; `doctorsale-verify` permaneceu saudável. Isso comprova a regressão local coberta, não aceite global de produção. Nenhuma alteração no servidor ou publicação.


## CTT-22 · fatia local de documentos · 2026-12-13

Migration 0071, APIs tenant-scoped e UI de documentos para contato/empresa implementadas localmente. Tipos por organização/owner, upload privado com verificação de assinatura e scanner fail-closed, download autenticado, validade com alerta visual e remoção pela outbox. Evidência `docs/qa/CTT22-DOCUMENTS-QA-20261213.md`: DB checks 92/92, API 2/2, UI 9/9, backend/frontend builds aprovados. CTT-22 sai de AUSENTE para PARCIAL. OCR permanece desligado, alerta sem agendamento, sem provider de produção configurado nem migração dos arquivos de Produtos. Não usar arquivos reais até aprovação jurídica/base legal, contrato/configuração e aceite da empresa. Servidor não tocado.

## D-04 · inventário técnico preliminar · 2026-12-13

`docs/privacy/TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md` registra categorias de dados, superfícies, fluxos externos encontrados na implementação local, controles observados e ausência de política abrangente de retenção. É insumo para revisão da empresa e não conclui base legal, finalidade, papéis de controlador/operador, retenção, contratos, região, incidente ou conformidade. D-04 e o gate de dados reais seguem abertos até aceite competente. Sem contato com o ambiente EasyPanel/produção.


## Follow-up local · CTT-28 tags profissionais · 2026-12-13

CTT-28 ganhou vínculo/API/UI locais e evidência integrada verde (DB 98/98; E2E 113/0/2 skips; UI card 12/12 e cabeçalho de Conversas; persistência/readiness/log scan aprovados). Relatório `docs/qa/CTT28-PROFESSIONAL-TAGS-QA-20261213.md`; artefatos e hashes `artifacts/qa/20261213T175107Z/`. Permissão por tipo segue pendente em BL-01, então CTT-28 continua parcial. Isso não fecha os gaps/gates globais de primeiro cliente. Stack QA encerrada, volumes preservados; produção e GitHub remoto intocados.
