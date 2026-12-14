# FLW-19 · responsável padrão em modelo de processo · 2026-12-13

## Resultado

Implementado e validado localmente o responsável padrão para modelos de processo. A configuração aceita usuário ativo do mesmo tenant ou `null` para limpar. A propriedade não se aplica a modelos de oportunidade. Ao criar processo sem `responsibleUserId`, a API herda o padrão; um responsável fornecido explicitamente continua sujeito à permissão `flow.assign`. Trocar ou limpar o padrão não altera processos existentes. Caso o usuário configurado seja desativado, a criação falha de modo fechado com HTTP 409 até a configuração ser corrigida.

A UI exibe e permite alterar/limpar o padrão, e pré-seleciona o responsável ao iniciar criação. O contrato documenta as rotas e o comportamento. Migration `0078_flow_definition_default_responsible.sql` usa FK composta para tenant e restrição para tipo processo.

## Verificação integrada

Execução limpa de `scripts/verify-local.sh` com migrations atuais, incluindo 0078, registrada em `artifacts/qa/20261213T172035Z/`:

- Banco: 96/96 checks.
- E2E API geral: 112 aprovados, 0 falhas, 2 skips declarados.
- FLW-19 UI focal: 1/1.
- Outros focais: CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 UI 1/1; CONV-12 UI 1/1; CTT-27 UI 1/1; logout 10 cenários aprovados.
- Persistência 1/1; guard de seed em produção aprovado; readiness 503→200; scan de logs sem achados.

Os testes FLW-19 cobrem leitura, configuração válida, rejeição de tenant cruzado e tipo não permitido, herança, override, limpeza, não retroatividade e interface de configuração/criação.

## Limites

FLW-19 permanece **PARCIAL**: esta alteração fecha somente o responsável padrão do modelo de processo. Atribuição automática D-02, configurações restantes, integrações externas e aceite de primeiro cliente continuam em aberto. Não houve deploy nem alteração no servidor/EasyPanel, serviços existentes ou GitHub remoto. A stack exclusiva de QA `doctorsale-flw19-accepted-20261213` foi encerrada sem remover volumes.
