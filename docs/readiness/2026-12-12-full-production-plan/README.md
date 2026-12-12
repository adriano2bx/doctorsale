# DoctorSale · programa para produção completa

**Estado em 2026-12-12:** plano de execução, sem aprovação de arquitetura ou de uso de dados reais. O serviço em `doctorsale.com.br` é uma avaliação sintética acessível, não uma release de produção. Este plano não transforma propostas, itens em validação ou decisões pendentes em requisitos aprovados.

## Alvo

Entregar e operar todos os requisitos **aprovados** de Saúde e Negócios no inventário de produto, com as integrações reais exigidas por esses fluxos, segurança, recuperação, observabilidade e aceite operacional. Itens `Aplicado` no mockup, `Em validação`, `Sugestão`, `Proposta` e `Pendente` exigem decisão explícita antes de integrar o alvo. `COB-01` permanece fora do escopo documentado. As decisões de engenharia transferidas ao coordenador estão em [technical-decisions.md](technical-decisions.md); decisões comerciais e de privacidade reservadas à direção estão enumeradas em [decisions.md](decisions.md).

O marco final exige evidência por requisito: comportamento em interface e API, autorização no servidor, persistência, erro e recuperação, acessibilidade aplicável, teste com dados sintéticos, integração real em ambiente controlado e aceite de produto. Build verde e HTTP 200 isolados não bastam.

## Sequência de execução

| Etapa | Trabalho | Saída verificável | Dependência |
|---|---|---|---|
| 0 · Conter e estabilizar avaliação | Rotacionar credenciais expostas; remover variáveis de bootstrap após uso; tornar permanente no Git a conexão `web` → rede `easypanel`; corrigir mensagens de ambiente e organização padrão; reconciliar GitHub, Orca e registros. | Deploy reproduzível a partir de commit revisado, domínio e API saudáveis após recriação do `web`, sem alteração de outros serviços. | Janela e autorização específicas para rotação e deploy. |
| 1 · Decidir a arquitetura | Responsável técnico: Adriano Oliveira. Decisões técnicas iniciais T-01 a T-14 registradas; detalhar ADRs de domínio e implementação. Definir responsável operacional e encaminhar escolhas comerciais, privacidade e uso de dados à direção. | ADRs técnicos e matriz com responsável, critério de aceite e pendências explícitas. | Direção mantém decisões de negócio e autorizações reservadas. |
| 2 · Base operacional | CI e release por commit revisado; ambientes isolados; gestão/rotação de segredos; backup de banco e arquivos com restore testado; monitoramento, alertas, capacidade, plano de incidentes e rollback compatível com migrações. | Restore íntegro em ambiente separado, RPO/RTO aprovados e medidos, alertas e exercícios de falha demonstrados. | Etapa 1. |
| 3 · Identidade e autorização | Política de senha e hash, redefinição, convite/onboarding, segundo fator conforme decisão, sessões, matriz de permissões em três camadas, isolamento de tenant e auditoria. | Testes de abuso, concorrência, revogação, acesso indevido e recuperação; revisão independente. | Etapa 1. |
| 4 · Produto completo | Fechar os IDs aprovados por dependência: configurações; canais e atendimento; contatos; produtos; atividades, requisição/orçamento e Flows; agenda; listas/disparos; Copilot e dashboards; integrações e segurança. Saúde e Negócios têm aceite separado. | Mapa de lacunas sem `PARCIAL`, `AUSENTE` ou `GATED` para IDs aprovados no escopo; cada exceção tem decisão explícita. | Etapas 1–3 e decisões por módulo. |
| 5 · Homologação e lançamento | E2E com integrações reais em ambiente controlado, revisão de segurança e privacidade, carga, restauração, ensaio de release e rollback, aceite visual/funcional e autorização de go-live. | Ata de aceite com versão, evidências, riscos residuais, responsáveis e plano de retorno. | Etapas 2–4. |

## Gates de go-live

1. Nenhum dado real entra na avaliação atual. Uso real depende de decisão de privacidade, base operacional e autorização específica.
2. Nenhuma credencial exposta permanece válida; rotação é confirmada sem registrar valores em documentação, logs ou chat.
3. Banco e arquivos são recuperáveis juntos; restore foi executado e medido em projeto separado.
4. Identidade, autorização, auditoria, retenção e isolamento Saúde/Negócios estão decididos e testados.
5. Todos os requisitos aprovados no alvo completo têm aceite funcional e operacional. Itens pendentes mantêm seu rótulo até decisão.
6. Integrações reais só são ativadas após contratos, credenciais, limites, falhas, custos e autorização definidos.
7. Versão, migrações, rollback, monitoramento e resposta a incidente têm responsáveis identificados e evidência de ensaio.

## Primeiras decisões da direção

Ver [decisions.md](decisions.md) e a [proposta de rotação](rotation-runbook.md). Sem essas decisões, é possível preparar e testar correções locais, mas não declarar arquitetura, prazo ou go-live. Não há estimativa confiável de prazo/custo sem equipe, provedores, decisões de produto e critérios de qualidade aprovados.

## Evidência e limites

O inventário vigente registra 14 `PRONTO`, 84 `PARCIAL`, 32 `AUSENTE` e 69 `GATED` entre 224 IDs de REC §1; `PRONTO` significa QA local para um critério, não aptidão de produção. As contagens não foram reexecutadas requisito a requisito nesta rodada. Fontes, checagens e divergências constam em [evidence/manifest.md](evidence/manifest.md). Nenhum teste de carga, restore, integração real ou uso com dados reais foi executado para este plano.
