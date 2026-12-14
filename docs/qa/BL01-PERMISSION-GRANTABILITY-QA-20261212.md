# BL-01 · concessibilidade de permissão sem ação · 2026-12-12

## Decisão e comportamento

D-22 mantém `dsp.approve_volume` no catálogo e o marcador de proposta ➕, mas impede novas concessões até existir definição aprovada do limite e um fluxo real de aprovação. A UI exibe a permissão desabilitada com motivo; a API recusa a criação/edição que tente acrescentá-la. Se o perfil já tiver o grant legado, uma edição sem alteração o preserva e também permite removê-lo. Não há efeito operacional associado ao grant antigo. Nenhuma migration ou alteração de perfil existente foi feita.

O catálogo local declara 63 chaves: 62 recebem novas concessões e `dsp.approve_volume` fica reservada. Isso fecha somente essa incongruência; BL-01 permanece parcial para a matriz de permissões restante.

## Adendo D-24 · outras chaves sem implementação

A auditoria estática identificou ainda `products.cost.view` (sem campos de custo/margem) e `products.export` (sem endpoint de exportação). Ambas seguem no catálogo sem mudança dos rótulos, mas ficaram não concedíveis; grants legados são preservados sem efeito, conforme D-24. Contagem atual: 65 chaves, 62 concedíveis e 3 indisponíveis.

Verificação após o adendo: política/rotas de acesso 50/50; typecheck; Compose isolado em `artifacts/qa/20261213T012557Z/`: db-checks 75/75; E2E 82 pass/0 fail/2 skips; UI CONV-39 7/7; UI BL-01 1/1 verificando as três chaves e preservação de grants legados; persistência 1/1; readiness 503/200; log scan 0. Hashes verificados; recursos efêmeros removidos. BL-01 global permanece parcial.

## Verificação

- Node 26.7.0 (compatível com `engines >=22`): typecheck do backend aprovado.
- Testes focais de política e rotas: **49/49**. Cobrem a recusa antes de qualquer escrita, metadado `grantable: false`, preservação de grant existente na função de política e concessão normal de permissões implementadas.
- `scripts/verify-local.sh` em Compose isolado, PostgreSQL descartável, projeto/volumes/imagens/porta exclusivos: migrations e seed OK; `db-checks` **75/75**; E2E **82 pass, 0 fail, 2 skips**; UI CONV-39 **7/7**; UI BL-01 **1/1**; persistência **1/1**; readiness **503** com banco parado e **200** após recuperação; log scan **0**.
- UI headless verificou grant novo desabilitado e sem seleção; em perfil sintético legado, grant selecionado permaneceu desabilitado e foi preservado no payload de salvamento. Zero exceções JS.
- O runner de verificação agora reconhece os resumos TAP do Node 22 e os resumos `ℹ` do Node 26. Um teste de similaridade teve colisão transitória com dados sintéticos de QA; a fixture recebeu prefixo único e passou na execução integrada final.
- Evidência: `artifacts/qa/20261213T005314Z/`; manifestos SHA-256 junto aos resultados. Recursos Docker da execução final conferidos ausentes após cleanup.

## Limites

Nenhum canal externo, dado real, produção, servidor ou serviço preexistente foi utilizado. A decisão não completa BL-01, não aprova a proposta de aprovação de volume e não afirma prontidão global para primeiro cliente. Restam outros grants e superfícies ausentes, gates de produto/privacidade/empresa/provedores/operação e autorização de go-live.
