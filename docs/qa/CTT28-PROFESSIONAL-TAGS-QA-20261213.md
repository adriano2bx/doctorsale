# CTT-28 · tags profissionais · QA local · 2026-12-13

## Entrega

Implementado o vínculo de tags `professional` ao contato, separado de `contact_tags`, com a migration `0079_contact_professional_tags.sql`. A associação é tenant-scoped, tem FK composta para contato e tipo da tag, RLS e privilégios mínimos de runtime (SELECT/INSERT/DELETE, sem UPDATE/TRUNCATE). API fornece catálogo ativo e substitui vínculos ativos; IDs duplicados, de outro tipo/tenant ou indisponíveis são recusados; vínculos inativos existentes são preservados até remoção explícita após reativação.

A API exige `contact.write` e `contact.sensitive.read`; leitura também exige `contact.read` e respeita `contact_view`. A auditoria guarda somente contagem. Nenhuma nova permissão ou grant por tipo foi inventado. UI mostra tags roxas no bloco Profissional do card e no cabeçalho da conversa, com seleção e gravação quando autorizadas.

Contrato: `docs/contracts/LOCAL-PROFESSIONAL-TAGS.md`.

## Evidência

Execução completa `scripts/verify-local.sh` em `doctorsale-ctt28e-20261213`, stack exclusiva local, migrations até 0079:

- Banco: 98/98, incluindo RLS e privilégios da tabela nova.
- E2E principal: 115 testes, 113 pass, zero falhas, 2 skips declarados. Inclui associação, autorização, tenant, tipo, inativação e visão `mine`.
- UI do card: 12/12 em Chrome headless; seleção, persistência e cor roxa.
- UI de Conversas: CTT-28 passou no cabeçalho; conjunto CONV-12/privacidade 13 cenários aprovados, zero erros JS.
- Focais adicionais: CONV-09/10 9/9; CTT-19 6/6; FLW-19 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CTT-27 1/1; logout 10 cenários PASS.
- Persistência 1/1; seed recusado em produção; readiness 503 com banco indisponível e 200 após retorno; scan de logs 0.

Artefatos integrados e SHA256SUMS: `artifacts/qa/20261213T175107Z/`. QA Compose encerrado por nome exato; volumes sintéticos preservados.

## Limites

CTT-28 permanece PARCIAL até revisão da matriz de permissões por tipo (BL-01); o código reutiliza as permissões atuais de Contatos sem ampliar concessões. Não é validação de produção ou aceite de cliente. Nenhuma alteração em servidor/EasyPanel/serviços existentes/GitHub remoto; sem commit, push ou deploy.
