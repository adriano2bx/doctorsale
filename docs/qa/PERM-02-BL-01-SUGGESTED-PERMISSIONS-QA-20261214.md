# PERM-02 / BL-01 · permissões marcadas como proposta · 2026-12-14

## Decisão e implementação local

Os rótulos da proposta foram preservados. Grants existentes continuam armazenados por histórico, mas permissões bloqueadas não ficam efetivas em `/api/me` e não autorizam chamadas; novos grants são bloqueados na UI e na API. D-42 também desativa `products.discount.approve`: a API antiga registrava aprovação imediata pelo próprio ator, sem pedido ou aprovador distinto. **Correção de contagem em 2026-12-14:** o catálogo tem 70 chaves: 54 concedíveis a perfis comuns, 1 restrita ao Master (`products.delete`) e 15 indisponíveis; 14 das bloqueadas têm código legado e `dsp.approve_volume` não tem referência de backend. A contagem anterior tratava a chave Master-only como grant comum.

`lst.manage` continua permitindo criação aprovada de rascunhos; editar/duplicar listas e alterar membros usa `lst.edit`. Verificações diretas de Flows e dashboards consultam o catálogo além dos grants armazenados. A criação de Flow com responsável padrão diferente do ator falha com `permission_unavailable` antes do `INSERT`; a UI informa que o padrão deve ser removido enquanto `flow.assign` estiver em proposta. Leituras com `scope=global` e movimentações `flow.move` continuam negadas; não há efeitos de automação ou registros parciais após a recusa.

Migration `0085_gate_suggested_permissions.sql` adiciona `lst.edit` sem remover nem reescrever concessões antigas. D-42 usa o gate central e não exige migração. `scripts/check-permission-references.mjs` reporta as 70 chaves separando permissões disponíveis a perfis comuns, Master-only e indisponíveis; isso é inventário estático, não auditoria semântica integral.

## Verificação integrada

`bash scripts/verify-local.sh` terminou com código 0 no Compose QA exclusivo `doctorsale-prm-perm-final-20261214` (porta loopback 18317; volumes exclusivos). Evidências sanitizadas e manifestadas em `artifacts/qa/20261214T012403Z/`.

- DB: 102/102; E2E base: 114 aprovados, 0 falhas e 2 skips declarados.
- Focais: CONV-40 API/UI 4/4; CONV-36 API/UI 3/3; CONV-32 API/configuração/prévia 6/6; roteamento 9/9; CTT-19 7/7; FLW-19 UI 1/1; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 1/1; C-11 1/1; CONV-12 1/1; saída/logout 10/10; CTT-27 UI 1/1; CTT-28 UI 12/12.
- Seed recusado em `NODE_ENV=production`; persistência após reinício 1/1; readiness 503 com banco indisponível e 200 após recuperação; varredura de logs sem ocorrências sensíveis.
- `SHA256SUMS` conferido. Stack QA parada por nome exato; volumes de teste preservados.

## D-42 · aprovação de desconto

A rota existente aceitava `discountPolicyId`, `discountPercent`, `limitPercent` e justificativa do próprio usuário, inserindo imediatamente `approval_status='approved'`. Não havia pedido pendente, limite carregado da política ou identidade de aprovador distinta. A permissão segue marcada `➕`, não está aprovada em decisão posterior, e não pode ser efetiva.

Correção local: catálogo e gate central deixam `products.discount.approve` indisponível; criação/edição de perfil recusa nova concessão sem escrita; `/api/me` não torna um grant legado efetivo; a chamada da rota responde `403 permission_unavailable`. A UI mostra a indisponibilidade. `products.discount.manage` e o simulador permanecem disponíveis. Testes do gate: E2E integrado 114/114 aprovados (0 falhas, 2 skips declarados), DB 102/102 e focal BL-01 Chrome 5/5. Evidência final e `SHA256SUMS`: `artifacts/qa/20261214T014522Z/`.

## D-43 · exclusão de produtos Master-only

PRD-08 permite excluir itens nunca usados; a proposta de perfis descreve inativação “sem excluir”. A exclusão definitiva continua disponível ao Master, com o bloqueio existente para item com histórico, pedidos/orçamentos, listas, cross-selling ou arquivos. `products.delete` agora informa `masterOnly`; criação de novo perfil comum recusa a chave, `/api/me` omite grant legado e o backend responde `403 permission_master_only`. A UI conserva o legado marcado, desativado e explicado; Master permanece autorizado. Não houve mutação de produto nem remoção de grants existentes.

O teste focado montou `products.delete` no perfil sintético do agente e comprovou omissão em `/api/me`, recusa da exclusão e restauração do estado anterior: 1/1. A suíte integrada atualizada passou DB 102/102; E2E 114/114, 0 falhas, 2 skips declarados; BL-01 Chrome 6/6; demais focais, persistência, seed guard, readiness e logs aprovados. Evidência e hashes: `artifacts/qa/20261214T015902Z/`.

## Limites e estado do primeiro cliente

BL-01 permanece parcial. A cobertura não demonstra a semântica de todos os 70 direitos em todas as rotas nem aprova as sugestões. O bloqueio tem consequência funcional: movimentação manual de Flows e visão Global ficam indisponíveis; a automação de oportunidade ganha não pode ser iniciada pela movimentação manual enquanto `flow.move` seguir em proposta. O fluxo autorizado por encerramento de conversa/tag (`conv.close`, D-40) permanece separado. Este trabalho não libera primeiro cliente: permanecem gaps aprovados de produto, revisão de permissões, revisão independente, aceite funcional, privacidade/fornecedores/operação e autorização de go-live. Não houve uso de dados reais nem alteração de servidor, EasyPanel ou serviços existentes; nada foi commitado ou enviado ao GitHub.
