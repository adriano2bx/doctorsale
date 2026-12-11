# Validação do pacote EasyPanel a partir do GitHub

**Data:** 2026-12-11 · **Resultado:** aprovado para avaliação técnica com dados sintéticos; não aprovado para produção.

## Origem e escopo

- Clone raso limpo de `https://github.com/adriano2bx/doctorsale`, branch `main`, commit `5f05a84fc9ee71346d3ba4f529ca8cc705aed3a5`.
- Não foi aberto nem alterado nenhum serviço EasyPanel. Nenhum domínio, TLS ou integração externa foi configurado.
- Build e smoke local usaram segredos, tenant e login sintéticos. Nenhum dado real foi usado.

## Resultados

| Verificação | Resultado |
|---|---|
| `deploy/easypanel/validate-compose.sh` | 28 verificações passaram: interpolação, serviços/perfil, ausência de portas publicadas, volumes, healthcheck e redes |
| Build backend do Dockerfile publicado, com `--pull` | Passou; `npm ci`, TypeScript e imagem final concluídos |
| Build frontend do Dockerfile publicado, com `--pull` | Passou; `npm ci`, TypeScript e Vite concluídos |
| `docker compose ... -f deploy/easypanel/compose.yaml build` | Passou; Compose resolveu os contextos para `backend/` e `frontend/` e construiu as imagens configuradas |
| npm durante os dois builds | `npm ci` reportou 0 vulnerabilidades em cada projeto; isso não substitui uma auditoria de dependências independente |
| Execução do Compose EasyPanel no Docker local | `db` saudável; `migrate` saiu `0`; `bootstrap-admin` criou a conta sintética e saiu `0`; `api` e `web` saudáveis |
| Smoke HTTP pela web | `/healthz` 200; `/api/health/ready` 200; login sintético 200 |
| Depois de desativar `COMPOSE_PROFILES=bootstrap` e reaplicar | migrations idempotentes; API/web saudáveis; readiness e login 200 |
| Isolamento da publicação temporária | O override de teste publicou somente `127.0.0.1:18289`; o Compose do produto não contém `ports:` |
| Limpeza do smoke | Containers, redes e volumes do projeto de validação foram removidos; o container one-shot de bootstrap precisou ser removido explicitamente pelo nome exato |

O build do frontend gerou bundle JavaScript de 685,40 kB antes de gzip (182,65 kB gzip) e emitiu o aviso padrão do Vite para chunks acima de 500 kB. O build concluiu; vale otimizar divisão de código antes de crescer a interface.

## Passos GitHub/EasyPanel para avaliação

No serviço Compose criado pelo operador:

1. Git source: repositório privado `adriano2bx/doctorsale`; selecione `main` (ou fixe o SHA revisado que o painel apresentar).
2. Build Path: `/`.
3. Compose File: `deploy/easypanel/compose.yaml`.
4. Roteie somente o domínio HTTPS para `web:8080`.
5. Configure `PUBLIC_ORIGIN` igual à origem HTTPS exata. Cadastre os quatro segredos de infraestrutura e siga a seção 9.1 do guia para criar uma conta Master sintética de avaliação uma única vez.
6. Antes do deploy normal, desative `COMPOSE_PROFILES`, remova as variáveis do bootstrap e verifique que o job one-shot está parado com saída `0`.

O contrato exato dos campos do EasyPanel varia por versão. O painel não foi exercitado: confirme que as variáveis cadastradas chegam à interpolação `${...}` do Compose e que o serviço usa mesmo `/` e `deploy/easypanel/compose.yaml`. Se `PUBLIC_ORIGIN` não chegar ao Compose, ele falha antes de iniciar. Não contorne isso gravando segredos no Git.

## Gates que continuam abertos

- Não operar com pacientes/clientes ou dados reais; a avaliação não cobre prontidão clínica/comercial.
- EasyPanel real, Git credential, domínio/TLS, proxy, passagem de variáveis e roteamento de borda não foram testados.
- Backup e restauração, RPO/RTO, política de retenção, LGPD e responsabilidade operacional não foram aceitos ou verificados.
- Integrações externas, storage/antimalware e provedores não foram validados.
- Imagens base usam tags mutáveis (`node:22-alpine`, `nginx:alpine`, `postgres:16-alpine`); não há pin por digest. Os builds confirmam a resolução atual, não a reprodutibilidade futura.
- O npm ci não substitui `npm audit` formal em CI/release. O painel precisa de um responsável por atualizar dependências e imagens.

**Conclusão:** o código publicado em `main` constrói e inicia localmente com o Compose EasyPanel, incluindo migrações, bootstrap e login sintético. O pacote pode ser usado pelo operador para avaliação controlada no painel após confirmar os campos e variáveis. Não classificar como produção nem inserir dados reais.
