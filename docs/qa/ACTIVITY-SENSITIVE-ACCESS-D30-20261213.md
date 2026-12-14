# Revisão local — D-30 · acesso a atividades CTT-21 e timelines CTT-20/23

**Escopo:** reduzir exposição de metadados de atividades e lembretes a perfis sem `contact.sensitive.read`, conforme PRM-R10, nas listas, notificações e timelines de contatos e empresas (CTT-20/23). Nenhum dado real foi usado; nenhuma alteração foi feita no servidor.

**Alterações locais:** o catálogo de tipos exige leitura sensível; atividades preservam 404 para contato inexistente e retornam lista vazia para perfil sem acesso; timeline omite atividades sem acesso; caixa e leitura individual de lembretes ficam protegidas; o registro só aceita responsável com perfil ativo e permissão sensível. A UI deixa de buscar o catálogo para perfil sem essa permissão e continua buscando lembretes de conversas independentemente.

**Verificação local:** backend `npm run typecheck` e compilação completa em `/tmp/doctorsale-backend-build-20261213` passaram no Node 22.23.4. Frontend `npm run build -- --outDir /tmp/doctorsale-frontend-build-20261213` passou com TypeScript 5.9.3 e dependências já instaladas em checkout com o mesmo hash de `package-lock`; link temporário foi removido. `git diff --check` passou. O destino padrão `backend/dist` continua sem escrita (EACCES), sem mudança de permissões.

No Compose descartável `doctorsale-prm-d30-20261213` (porta 18491, banco/arquivos e imagens próprios), os controles PostgreSQL passaram 80/80. A regressão E2E passou 105/107, zero falhas e 2 skips declarados; inclui catálogo, registro, lembretes e timeline CTT-20/21, cross-tenant e perfis sem sensível. UI CONV-39 7/7, BL-01 2/2, CONV-12 12/12 cenários e logout 10/10. Após reiniciar o banco/API/web, persistência passou 1/1; readiness retornou 503 com DB parado e 200 após recuperação; varredura encontrou 0 segredos/cookies/padrões sensíveis nos 35.332 bytes de logs. Evidências: `artifacts/qa/20261213T050008Z/` e `artifacts/qa/20261213T050400Z/`.

O verificador agregado foi encerrado pelo limite de duração do processo depois que CONV-12 já havia reportado todos os cenários PASS; logo o comando único não é declarado full-green. As etapas remanescentes foram executadas separadamente e cada uma retornou código zero. A primeira tentativa E2E teve uma falha transitória no cenário de tag de conversão; o cenário passou isoladamente e na regressão completa seguinte.

**Follow-up CTT-23:** a revisão encontrou metadados de atividade ainda visíveis na timeline da empresa para perfis sem permissão. A rota agora retorna `{items:[],hasMore:false,nextCursor:null}` depois de validar a existência da empresa. Typecheck e build backend passaram; E2E focal `company-professional.test.mjs` passou 1/1 em Compose isolado `doctorsale-prm-d30b-20261213` na porta 18492. Evidência e hashes: `artifacts/qa/20261213T051713Z/`. Projeto, volumes, redes e imagens exclusivos foram removidos e conferidos ausentes.

**Resultado:** D-30 validada localmente para o escopo técnico coberto. PRM-R10 continua parcial para outros módulos, documentos, valores/margens e revisão integral de privacidade. Nenhum dado real, servidor ou serviço preexistente foi acessado ou alterado.

**Limites:** isso cobre atividades, lembretes e metadados de suas timelines nos escopos citados. Documentos, valores/margens, outros módulos e base legal seguem sem revisão integral. REC/PROP e o mockup preservado não foram alterados.
