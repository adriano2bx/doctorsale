Objetivo: corrigir a escalada local de privilégios em gestão de perfis e atribuição de acesso, conforme decisão já adotada em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (linha PRM-R6). Preservar o rótulo ➕ de PRM-R6 na fonte normativa.

Escopo permitido: `backend/src/app.ts` e testes focais em `backend/test/` para rotas de perfis/usuários. Não altere frontend, migrations, contratos HTTP, permissões disponíveis, documentos normativos ou outros módulos.

Comportamento esperado: Master pode conceder permissões. Outro gestor só pode criar/editar/atribuir perfis cujas permissões estejam contidas nas permissões efetivas que ele possui; tentativa de conceder uma permissão não possuída deve falhar com 403 e sem persistência parcial. Proteja também a atribuição de perfil existente, que poderia contornar a verificação em criação/edição. Preserve regras de Master, tenant, auditoria e lockout existentes. Restrinja nível de visão de conversa na mesma direção, sem permitir que gestor conceda visão maior que a própria. Se o código atual não expuser visão efetiva de modo seguro, pare e reporte o impedimento em vez de inferir.

Entregáveis: alteração mínima no backend; testes de regressão que reproduzam o bypass por criação/edição e por atribuição; resultado dos testes focais e typecheck; resumo dos arquivos alterados, comportamento, riscos restantes e evidência. Coordenador revisará diff e execução antes de aceitar.

Aceite: não-Master sem permissão X não consegue conceder X a perfil próprio ou de terceiro, nem atribuir perfil preexistente que concede X; operação negada não altera banco; Master mantém controle integral; escopo de tenant e casos atuais continuam passando.

Proibições: não acessar/montar/alterar volume principal; não iniciar Compose principal; não usar dados reais; não mudar hosting, APIs, integrações, credenciais, permissões fora deste bloqueio, decisões de produto ou labels; não deploy, commit, push ou publicar. Usar QA isolado se testes exigirem banco e registrar nomes exclusivos de projeto/volume/porta.

Placement: this machine (local), motivo: o usuário autorizou desenvolvimento e coordenação local neste projeto.
