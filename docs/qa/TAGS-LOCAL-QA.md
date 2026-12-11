# QA local · Catálogo de Tags

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** migration `0008_tags.sql`, rotas e CRUD de Configurações › Tags.  
**Dados:** somente seed sintético `clinica-demo`; sem paciente/cliente real.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs (porta 25439), API local temporária (25440); isolados do Compose principal.  
**Mockup:** `docs/references/DoctorSale_v2.6.1.html`, SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` (inalterado).

## Resultados

- Migrações 0001–0008 aplicadas em banco descartável. Confirmada tabela `tags`, policy RLS por tenant e grants de runtime `SELECT, INSERT, UPDATE`.
- API: login 200; lista 200; criar tag sintética 201; duplicata 409; inativar 200; criação de Flow pela rota genérica 409; DELETE 404; logout 204.
- `backend npm run build`, `backend npm test` (17/17) e `frontend npm run build` aprovados; `git diff --check` limpo.
- Processo temporário encerrado, container descartável removido automaticamente e arquivos temporários removidos. Portas 25439/25440 livres. Compose principal permaneceu saudável e sem novas migrações.

## Limites

- Revisão visual da seção Tags concluída a 1600×900 e 760×800; criação pela interface também confirmou resposta 201 e atualização da lista. Capturas/manifesto em `artifacts/qa/2026-12-07-tags-visual/`.
- A permissão por tipo para aplicar tags permanece pendente; a UI implementa o catálogo e não ativa aplicação.
- O runtime principal não recebeu a migration 0008. Integrações, publicação e dados reais continuam fora do escopo.
