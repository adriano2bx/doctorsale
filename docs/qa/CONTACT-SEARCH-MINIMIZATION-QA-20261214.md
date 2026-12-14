# PRM-R10 · busca e visibilidade de Contatos · 2026-12-14

## Correção

A consulta textual autorizada por CPF precisava manter o parâmetro booleano de autorização no SQL PostgreSQL; sem essa referência, o servidor retornava erro de tipo de parâmetro. A busca comum sem `contact.sensitive.read` também formava um predicado de convênio que mencionava o alias de uma tabela que corretamente não era juntada. O SQL agora inclui cada predicado/alias apenas quando a permissão exige esse caminho, e conserva o bind booleano no ramo de CPF autorizado.

## Evidência

- `backend/test/contact-search.test.ts`: Node 22, 31/31 aprovados; backend TypeScript `tsc --noEmit` aprovado.
- `scripts/verify-local.sh` concluiu em stack Docker exclusivamente QA `doctorsale-firstclient-final-20261214`, porta loopback 18481, com volumes próprios. PostgreSQL 102/102; E2E principal 115 aprovados, 0 falhas e 2 skips declarados; E2E adicional 1/1; demais grupos E2E passaram, incluindo UI/fluxos de conversa, permissões e produtos. Seed de produção recusado; reinício/persistência aprovado; readiness 503 com banco parado e 200 após retorno; varredura encontrou 0 ocorrência sensível.
- Execução focal separada dos cinco arquivos de busca/filtros/gerente/primeiro-contato/visão de empresa: 6/6 aprovados.
- Artefatos sanitizados: `artifacts/qa/20261214T145949Z/`. Stack e volumes QA preservados; produção e demais serviços não foram tocados.
- CI do commit de código `6e878c0f52aa299592ee0a8408510fc5d324fae7` (run 49316694325) foi cancelado pelo GitHub quando a execução do commit documental seguinte tomou precedência. O HEAD `06d6945be2006f46afb7816cbc88b2c0b2b20821`, que contém exatamente esse código mais esta reconciliação, passou os cinco jobs no run 49316920314: backend Node 22/PostgreSQL 16, frontend, secret scan, imagens OCI/SBOM e guards Compose EasyPanel. CI verde para o conteúdo registrado.

## Limites

Isto valida os fluxos locais cobertos e não conclui PRM-R10 global, auditoria semântica de todas as rotas, homologação de provedores externos, privacidade/legal, aceite do cliente ou go-live. Primeiro cliente permanece NÃO LIBERADO. Sem merge, deploy ou mudança em EasyPanel/servidor.

### CI final da branch

O commit de relatório `b7a388daa4ad3c8872e59632e33f10e3c37fcb44` passou no GitHub Actions run 49317956361: cinco jobs verdes; backend Node 22/PostgreSQL 16 960/960, frontend, secret scan, OCI/SBOM e Compose guards. O relatório está reconciliado com esse resultado.
