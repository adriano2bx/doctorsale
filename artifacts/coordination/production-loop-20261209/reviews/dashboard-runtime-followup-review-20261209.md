# Revisão do follow-up DSB Node 22 · 2026-12-09

## Decisão do coordenador

**Aceito o follow-up somente para as quatro lacunas delegadas:** runtime de teste Node 22+, conversa ativa oculta, filtros queue/channel/agent simultâneos e buckets UTC day/month não alinhados. Este parecer não aceita DSB global, interface ou módulos dependentes.

## Evidência revisada

- Dispatch `ctx_828e44926849`, Task `task_ce5a3984b686`, `worker_done`/succeeded pelo Orca.
- `artifacts/qa/dashboards-runtime-followup-20261209/REPORT.md`: focal DSB 40/40 sem skips em Node 22.23.5; migration fresh 0001–0042; backend typecheck/build exit 0.
- Inspeção dos novos testes em `backend/test/dashboards.test.ts`: usuário alvo com `conversation_hidden` não vê a conversa em attendance/séries e controle Master vê; os três filtros combinados têm contagem exata no período/comparison; períodos parciais em UTC day/month verificam limites `[from,to)`.
- `sha256sum -c artifacts/qa/dashboards-runtime-followup-20261209/MANIFEST.txt`: 19 entradas OK, incluindo teste, QA report, logs, manifest scan e evidência de runtime/cleanup. `secret-scan.txt` relata ausência de URL/senha literal não redigida.
- A prova independente de Docker confirmou ausentes o container `dsb-node22-followup-db` e rede `dsb-node22-followup-net`; metadados registram rede internal e PostgreSQL em tmpfs sem volume nomeado ou porta host.
- Hash atual de `docs/references/DoctorSale_v2.6.1.html` igual ao esperado: `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

## Limitações preservadas

Full backend suite Node 22, `db-checks` Node 22 e upgrade 0041→0042 sob Node 22 permanecem NOT RUN. Evidência original de upgrade é Node 20. O worker não alterou `dashboards.ts`; o follow-up confirmou os casos adicionais e não encontrou defeito nesses recortes. DSB permanece parcial: UI ainda placeholder, outros requisitos e gates de produto/integração não estão fechados.
