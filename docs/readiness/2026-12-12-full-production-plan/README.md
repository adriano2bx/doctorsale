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

## Evidência e limites

O inventário vigente registra 14 `PRONTO`, 84 `PARCIAL`, 32 `AUSENTE` e 69 `GATED` entre 224 IDs de REC §1; `PRONTO` significa QA local para um critério, não aptidão de produção. As contagens não foram reexecutadas requisito a requisito nesta rodada. Fontes, checagens e divergências constam em [evidence/manifest.md](evidence/manifest.md). Nenhum teste de carga, restore, integração real ou uso com dados reais foi executado para este plano.
