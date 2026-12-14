# CTT-09 · relacionamento de contato em criação manual e por entrada

Data: 2026-12-14 UTC
Ambiente: Compose QA isolado `doctorsale-ctt06-qa-20261214`, dados sintéticos; organização de teste Saúde.

## Decisão e implementação local

- O documento de produto define `Paciente potencial` para quem pediu informação e `Paciente` para quem agendou procedimento ou foi criado por usuário.
- `POST /api/contacts` representa cadastro manual e conserva o default configurável `Paciente`.
- Quando `/api/channels/simulated/inbound` cria um contato novo em organização Saúde, não há procedimento agendado nem cadastro manual; o contato passa a usar a opção ativa identificada pelo código estável `relationship.patient_prospect`. Em organização Negócios, o código selecionado é `relationship.prospect`. O nome exibido continua configurável. Se a opção correspondente estiver inativa/ausente, a criação falha fechada com 503.
- Inbound para contato existente não altera seu relacionamento.

## Verificação

- E2E de qualificação confirma criação manual com `Paciente`.
- E2E de primeiro contato confirma criação por entrada simulada com `Paciente potencial`; a jornada inteira também verifica reutilização do contato e persistência.
- `scripts/verify-local.sh` terminou com código 0: DB 102/102; E2E 114/116, 0 falhas e 2 skips declarados; focais passaram; persistência 1/1; readiness 503→200; scan sensível 0.
- Evidências e hashes em `artifacts/qa/20261214T024148Z/`.

## Limites

A verificação de runtime cobriu organização Saúde. O ramo Negócios (`relationship.prospect`) foi inspecionado no código, mas não teve organização Negócios no fixture do runner. Não existe integração de agendamento neste fluxo: a mudança registra o prospect na entrada e não comprova nem promove automaticamente um agendamento real. O app permite a classificação manual posterior.

A stack/containers/redes QA exclusivos foram removidos; volumes identificados preservados. Nenhuma alteração em produção, EasyPanel ou serviço preexistente; sem commit, push ou deploy.
