# CONV-32 · criação e movimentação de Flow no encerramento · 2026-12-13

## Entrega local

- Migration `0083_close_reason_flow_rules.sql` adiciona regra por motivo com revisão, escopo de tenant e validação de modelo ativo, etapa aberta e responsável ativo. Mudanças na configuração incrementam a revisão; a regra pode ser inativada sem apagar o histórico.
- Configuração exige `access.manage` e `flow.config.manage`. A interface de motivos permite definir modelo, etapa, responsável e se o encerramento sem Flow é permitido.
- O modal consulta uma prévia sem escrita, permite ajustar título, etapa e responsável e exige que a regra ainda tenha a mesma revisão. O backend exige a versão atual da conversa e devolve conflito sem fechar quando conversa, regra ou destino mudaram.
- Flow e encerramento são gravados na mesma transação; a timeline do Flow registra `created` com origem `automation` e referência à regra. Nenhuma mensagem externa é enviada.
- A regra foi separada da tabela de automações entre cards: FLW-18 continua vinculada apenas a “oportunidade ganha → processo”.
- Migration `0084_conversion_tag_flow_rules.sql` adiciona regra versionada por tag de conversão para mover um Flow aberto do contato para uma etapa destino compatível. `flow_timeline_events` identifica a regra causadora sem mudar o tipo global da tag.
- A configuração fica em Motivos de encerramento › Movimentar Flow pela tag de conversão; exige `access.manage` e `flow.config.manage`. Destinos válidos: etapa aberta ou terminal “ganho” para oportunidade, “finalizado” para processo. Não há inferência por motivo/status, nem concessão de `flow.move` ao agente.
- A prévia mostra o modelo e a transição sem expor título/ID do card. Zero candidatos aplica a tag sem mover; um candidato move atomicamente junto com o encerramento; mais de um bloqueia com 409. Revisão da regra, versão do Flow e checklist são validados na transação. Ao entrar em “ganho”, automações existentes são executadas.

## Verificação

- Backend TypeScript: `docker build -f Dockerfile -t doctorsale-conv32-local:check .` passou em Node 22.
- Frontend: `tsc -p tsconfig.json --noEmit` passou; bundle Vite passou em `/tmp/doctorsale-conv32-web-final`.
- Evidência final do runner integrado em Compose QA novo `doctorsale-preview-final-20261214`, porta loopback 18294, volumes `doctorsale-preview-final-pgdata` e `doctorsale-preview-final-files`, redes `10.254.190.0/24` e `10.254.191.0/24`. Migration 0084 aplicada; `migrate_ok` idempotente. A primeira tentativa detectou corrida no teste Chrome da configuração, corrigida com espera pela confirmação explícita de salvamento. O verificador integrado completo foi então repetido em ambiente limpo e terminou com sucesso.
- DB checks 102/102. E2E base 113 aprovados, 0 falhas, 2 skips declarados. CONV-32 API/PostgreSQL 2/2: criação por motivo anterior e, para tags, movimentação de um Flow, ausência de Flow (tag sem movimento) e duplicidade (409 sem fechar); inclui verificação de que a prévia não retorna o ID. Chrome da configuração 1/1 e prévia visual do modal 3/3 (zero/um/múltiplos candidatos; payload conferido). CONV-40 API/UI 4/4; CONV-36 API/UI 3/3; roteamento 9/9; CTT-19 7/7; FLW-19 UI 1/1; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 1/1; C-11 1/1; CONV-12 1/1; logout CONV-01 10/10; CTT-27 UI 1/1; CTT-28 UI 12/12. Persistência 1/1.
- Chrome headless verificou a configuração em Motivos de encerramento, salvou modelo/etapa e leu a regra de volta pela API; smoke D-40 1/1, sem exceções JS.
- Readiness respondeu 503 com DB parado e 200 após recuperação; busca de segredos, cookies e padrões sensíveis nos logs encontrou 0 ocorrências.
- Saídas sanitizadas e artefatos integrados: `artifacts/qa/20261214T001540Z/`; checksums em `SHA256SUMS`; manifesto registra comandos e limites. O verificador completo terminou com código 0; o projeto QA foi parado e os volumes foram preservados. Execuções exploratórias anteriores, inclusive a falha da corrida no teste, permanecem em diretórios separados e foram supersedidas por esta rodada limpa.

## Limites restantes

CONV-32 continua PARCIAL até revisão independente e aceite operacional. O smoke Chrome agora cobre visualmente a prévia dentro do modal. Os Flows permanecem locais; migration/código não foram commitados ou enviados ao GitHub. Esta validação não autoriza deploy, conexão com canal real, uso de dados reais nem alteração do servidor/EasyPanel. O escopo global de primeiro cliente continua aberto.
