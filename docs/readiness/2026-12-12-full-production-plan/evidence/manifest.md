# Manifesto de leitura · 2026-12-12

Verificações somente leitura, sem dados pessoais ou segredos no pacote:

- Git local e `git ls-remote origin refs/heads/main`: `d0c70577d3ba5b5a7ac9af1dc278663ed1369baf`. Há três alterações locais anteriores em `deploy/easypanel/` para persistir o roteamento; ainda não publicadas.
- `gh repo view adriano2bx/doctorsale`: repositório `PUBLIC`, branch `main`. `PROJECT_STATE.md` e o catálogo ainda dizem `private` e `sem deploy`, divergência a reconciliar.
- HTTP público em 2026-12-12: `/` e `/api/health/ready` responderam 200. Isso mede disponibilidade pontual, não segurança ou recuperação.
- Aba autenticada do Orca: Master da organização sintética; Configurações mostrou seções desabilitadas/parciais. Não houve alteração na interface ou nos dados.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` §10.3: classificações locais de 224 IDs; contagem documental não revalidada individualmente.
- `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`: roteiro proposto por fatias, não arquitetura aprovada.
- `docs/readiness/2026-12-09-production-gates-reconciliation/report.md` e `docs/readiness/2026-12-10-easypanel-package.md`: gates de segurança, identidade, operação e limites do pacote de avaliação.
- `deploy/easypanel/compose.yaml`, `deploy/easypanel/GUIA-EASYPANEL.md`, `frontend/src/App.tsx`: configuração e mensagens da instalação atual.
- Ajuste local de `frontend/src/App.tsx`: aviso de avaliação e código de organização inicial vazio. `npm run build` no frontend passou (TypeScript + Vite); o aviso de chunk JS acima de 500 kB permanece. O ajuste não foi publicado.

Nenhuma credencial, dado de paciente/cliente, cookie ou corpo de resposta autenticada foi armazenado neste pacote.
