# CTT-06/CTT-07 · campos obrigatórios, defaults e CNPJ · QA local

Data: 2026-12-14 UTC
Ambiente: Compose QA exclusivo `doctorsale-ctt06-qa-20261214`, porta loopback 18931, PostgreSQL 16, dados sintéticos.

## Resultado

- `scripts/verify-local.sh` terminou com código 0. Checks de banco: 102/102.
- Regressão E2E base: 116 testes contabilizados, 114 aprovados, 0 falhas e 2 skips declarados. O teste de opções de qualificação (`contact-qualification-options.test.mjs`) passou dentro dessa execução.
- O teste verifica os defaults de criação do contato (`Ativo`, `Paciente`, `Contato Frio`) e rejeita nome ausente, telefone ausente e telefone inválido.
- `company-professional.test.mjs` também passou na mesma regressão; seu caso negativo corrompe o dígito verificador do CNPJ sintético e espera HTTP 400.
- Verificações adicionais do runner: suites focais aplicáveis passaram; persistência 1/1; readiness retornou 503 com DB parado e 200 após recuperação; seed recusado em modo production; scan de logs sensíveis: zero ocorrências.
- Artefatos brutos sanitizados e manifesto SHA-256: `artifacts/qa/20261214T023221Z/`.

## Limites

Esta execução valida localmente os comportamentos cobertos, não certifica requisitos de produto além desses casos, aceitação do cliente, privacidade/base legal, provedores reais ou operação em EasyPanel. O projeto QA foi parado e os recursos de rede/containers exclusivos removidos; volumes QA identificados foram preservados. Nenhum serviço de produção, EasyPanel ou serviço preexistente foi alterado. Sem commit, push ou deploy.
