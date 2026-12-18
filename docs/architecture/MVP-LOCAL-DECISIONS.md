# Decisões do MVP local · DoctorSale (dados sintéticos)

**Status:** decisões locais do coordenador para o MVP sintético de ambiente local. Não são decisões de produção.
**Relação com o plano:** `docs/architecture/MVP-LOCAL-PLAN.md` é a proposta histórica e não foi alterada. Esta nota registra o que foi decidido e os desvios justificados.
**Não bloqueado por:** empresa, titular técnico permanente, decisões estratégicas para produção (P-01, P-04, P-05), P-17 e P-20.

## Stack escolhida (local)
- Frontend: React + TypeScript + Vite. Fonte do sistema, sem recursos externos.
- API: Node.js LTS 22 + TypeScript + Fastify; monólito modular.
- Banco: PostgreSQL 16 (imagem oficial alpine), volume próprio `doctorsale-mvp-pgdata`.
- Orquestração: Docker Compose, projeto `doctorsale-mvp`.
- Proxy de mesma origem: nginx (imagem alpine, usuário 101), que serve a SPA e encaminha `/api/` para a API interna.

## Desvios justificados
| Item | Plano | Implementado | Motivo |
|---|---|---|---|
| Hash de senha (histórico local) | argon2id | scrypt (`node:crypto`, N=16384) | Decisão provisória de implementação local para evitar dependência nativa. A direção técnica de 2026-12-12 definiu Argon2id para produção; migration 0059 migra scrypt após login válido e mantém verificação legada até a atualização da conta. |
| Auditoria | Tabela somente anexar | Tabela sem RLS; runtime só tem `INSERT` | Auditoria precisa gravar antes de existir contexto de organização (falha de login com organização desconhecida). |
| Container `web` | `read_only` | Sem `read_only`; mantém usuário 101, `cap_drop: ALL` e `no-new-privileges` | A imagem nginx cria diretórios de cache na inicialização. Temporários ficam em `/tmp` (tmpfs). |
| Perfil | 3 perfis (plano) | Inclui **Supervisão** (`supervisao`) | Sem ele não havia caso de teste em que o perfil enxerga o atendimento mas não vê dados sensíveis. É sugestão ➕ da proposta de configurações, não requisito aprovado. |

## Papéis de banco
- `doctorsale_migrator`: dono dos objetos; usado só para migração e seed. Não é superusuário e não tem `BYPASSRLS`.
- `doctorsale_app`: papel de runtime; `NOBYPASSRLS`, não dono de tabela, grants mínimos por tabela.
- `postgres`: superusuário de bootstrap, usado apenas por `migrate.ts` para criar papéis e definir senhas a partir de arquivos.
- Cada papel tem senha em arquivo próprio em `secrets/`, gerado localmente e fora do Git.

## Isolamento
- RLS por `organization_id` usando `app.org_id` definido por transação (`set_config(..., true)`).
- Chaves compostas `(id, organization_id)` impedem vínculo entre organizações; a conversa mantém o par fila/canal coerente.
- RLS é **defesa em profundidade**. A autorização de perfil, escopo de canal e fila, e permissão sensível é verificada no serviço em cada consulta.

## Itens de segurança para produção (fora deste MVP)
- Sessão em cookie opaco. Produção precisa de `Secure` (já condicionado a `NODE_ENV=production`), IdP e 2FA (P-06).
- Limite de login em memória por processo. Produção precisa de limite compartilhado.
- Canal simulado desabilitado em produção por configuração (o serviço recusa iniciar com `SIMULATED_CHANNEL=1` e `NODE_ENV=production`).
- Retenção, eliminação e direitos do titular (P-05).
