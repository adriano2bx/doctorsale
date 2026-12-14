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
- Follow-up local CTT-21 em 2026-12-14: `POST /api/contacts/:id/activities` agora confirma o commit antes de responder 201. Teste de leitura imediata reproduziu 1/80 ausências antes da correção e 0/80 depois. `scripts/verify-local.sh` em projeto/volumes/porta/rede QA isolados: DB 102/102, E2E 115/117 (2 skips declarados, 0 falhas), persistência 1/1, readiness 503→200 e log scan 0. Evidência `docs/qa/CONTACT-ACTIVITY-COMMIT-BEFORE-RESPONSE-QA-20261214.md`, artefatos `artifacts/qa/20261214T213900Z/`; containers QA parados, volumes sintéticos preservados. Nenhum servidor/EasyPanel/serviço existente acessado.
- Ajuste local de `frontend/src/App.tsx`: aviso de avaliação e código de organização inicial vazio. `npm run build` no frontend passou (TypeScript + Vite); o aviso de chunk JS acima de 500 kB permanece. O ajuste não foi publicado.
- Commit `6256133f4ddefde6540baad992613108bd70cc97` implantado apenas no projeto EasyPanel `hermes/doctorsale`; GitHub/host confirmados. Pós-recriação: três serviços healthy, alias de proxy conectado, domínio/readiness 200. `.env` no host foi limitado a modo `0600` e o perfil/variáveis locais one-shot de bootstrap foram removidos. O bootstrap one-shot anterior terminou em `skipped_users_present`/exit 0, sem mudança de usuário; container parado exato foi removido.
- Backup em `/root/doctorsale-backups/2026-12-12/`: custom dump de 552492 bytes e tar de arquivos de 89 bytes, ambos modo `0600`. SHA-256 foi verificado no host, mas não copiado para este manifesto para evitar qualquer promoção do backup local a destino de DR. Restore foi feito em contêiner com `--network none`, armazenamento tmpfs e roles recriados. Read-back: 1 usuário, 1 organização, 58 migrações, owner correto `doctorsale_migrator`, `CONNECT` runtime true e SELECT do hash falso. Tar de arquivos legível; volume estava vazio. Contêiner e credenciais temporárias removidos. Não houve restore externo, política de retenção ou medida RPO/RTO.
- Alterações no host foram restritas a `/etc/easypanel/projects/hermes/doctorsale/code`, arquivos `.env` desse projeto, volumes e contêiner temporário nomeado `doctorsale-restore-check`; não foi executado prune nem comando Compose global.

Nenhuma credencial, dado de paciente/cliente, cookie ou corpo de resposta autenticada foi armazenado neste pacote.
