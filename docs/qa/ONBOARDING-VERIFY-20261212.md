# Verificação local de onboarding e stack · 2026-12-12

**Escopo:** convite de usuário e health-check do MVP local com dados sintéticos. Nenhum deploy, serviço remoto, servidor Easypanel ou stack preexistente foi tocado.

## Evidências

- Migrações PostgreSQL 16 `0001`–`0062`: aplicadas; segunda chamada de migrate/seed idempotente (`applied: []`, `seed_ok/already_present`).
- Teste Fastify + PostgreSQL descartável como `doctorsale_app`: **10/10**, incluindo isolamento, limites do usuário, revogação de sessões, handoff, criar/listar/revogar convite, hash sem exposição, aceitar, sessão automática, replay negado, revogação, convite revogado recusado e limite de cinco tentativas.
- Controles de banco do container API: **75/75**.
- E2E da aplicação: **81 aprovados, 0 falhas, 2 skips**.
- Persistência após reinício: **1/1**.
- Readiness: **503** com banco parado; **200** após retorno.
- Varredura de logs: **0** ocorrências de segredos, cookies ou padrões sensíveis verificados.
- Backend e frontend typecheck aprovados; build Vite aprovado. Code-splitting aprovado: o entry JS tem 255,54 kB minificado (79,40 kB gzip); módulos são carregados sob demanda, nenhum chunk JS excede 100 kB e o aviso padrão de 500 kB desapareceu. E2E integrados após a mudança: 81 pass, 0 falhas, 2 skips.
- Smoke visual em Chrome headless com conta sintética: login HTTP 200; shell autenticado e navegação Configurações → Usuários e Acesso → Usuários renderizados; formulário de convite visível; chunk `Acesso` carregado sob demanda; **0 exceções JavaScript**.
- Guards de release da rodada anterior: **18/18**.

## Isolamento e limpeza

O stack integrado foi executado a partir de cópia temporária do código com projeto Compose `doctorsale-websplit-bg`, porta `18845`, volumes e imagens exclusivos. Após a verificação, os quatro containers, os dois volumes nomeados e as redes `doctorsale-websplit-bg_backend` e `doctorsale-websplit-bg_edge` foram removidos por nome exato. A cópia temporária e seus segredos sintéticos também foram removidos. Nenhum outro projeto Docker foi removido ou reiniciado.

O smoke visual usou stack independente `doctorsale-ui-cdp-20261212`, porta `18846`, perfil Chrome temporário e a mesma cópia efêmera; containers, volumes, redes, perfil e cópia foram removidos após o teste.

A integração focal foi executada em outro PostgreSQL 16 temporário via loopback/tmpfs; o container e arquivos de segredo também foram removidos. O estado operacional não comprova integrações externas, privacidade/base legal, aceite do produto, carga, recuperação nem prontidão global para o primeiro cliente.

## Follow-up de permissão CONV-25 · 2026-12-12

- Migration `0063_personal_quick_reply_permission.sql` separa a permissão aprovada de gestão de respostas pessoais (`conv.personal_quick_replies.manage`) de `conv.message`. Só o perfil Master recebe a chave inicial; os demais perfis começam sem ela e o Master pode concedê-la pelo editor de GAP. A inserção da resposta no composer continua condicionada a `conv.message`.
- E2E de `personal-quick-replies.test.mjs` passou dentro da suíte integrada: perfil só de visualização + gestão consegue administrar sem enviar; `conv.message` sozinho recebe 403; outro tenant não lê itens; Master pode conceder e a chave aparece no catálogo.
- Compose descartável `doctorsale-prm63-20261212`, porta `18847`, aplicado em banco novo: migrations `0001`–`0063`, seed/migrate idempotentes, db-checks 75/75, E2E selecionado **81 pass / 0 fail / 2 skips**, persistência 1/1, readiness **503→200**, varredura de logs 0. Build das imagens API/web passou.
- Chrome headless com perfil de demonstração contendo `conv.view` e a chave de gestão, mas sem `contact.read` ou `conv.message`, confirmou estado neutro para o `403` de contato, botão/modal de gestão presentes, “Inserir” oculto e **0 exceções JavaScript**.
- A cópia temporária, quatro containers, dois volumes, duas redes, duas imagens, segredos sintéticos e perfil do Chrome foram removidos por nome exato. Evidência detalhada deste follow-up em [CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md](CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md). Sem deploy, dado real ou serviço preexistente tocado.
