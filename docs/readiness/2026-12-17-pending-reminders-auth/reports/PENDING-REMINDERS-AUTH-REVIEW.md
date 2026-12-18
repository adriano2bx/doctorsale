# Revisão focal: leitura de lembretes Pendentes

## Achado

`GET /api/conversations/pending-reminders` verificava `conv.view` antes da transação e consultava contagem/horários do próprio ator sem revalidar sessão/permissão. Uma revogação concorrente podia deixar a leitura passar usando acesso obsoleto.

## Correção

A rota agora recarrega usuário, perfil e `conv.view` sob o lock compartilhado de administração dentro da transação antes de consultar os metadados. Organização e usuário atuais são usados nos filtros. O endpoint de baixa do lembrete já tinha essa revalidação.

O teste focal simula a revogação após autenticação e exige 403 sem consulta à tabela de pendências.

## Evidência e limites

- Commit `df8b733`.
- CI push `50122505306` e PR `50122519549` passou 5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scanning e builds/scans OCI/SBOM/proxy smoke.
- `git diff --check` passou antes do commit. Nenhum teste foi executado localmente.
- O teste usa pool mockado e não prova interleaving PostgreSQL real. Revisão focal, sem alteração de requisitos ou permissões.
- Sem acesso/alteração em produção, servidor, EasyPanel, DNS, banco, volumes ou deploy.
