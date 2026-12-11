# QA local — automação de status CTT-16

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** prazo por organização, inativação por ausência de atividade registrada, reativação em inbound, histórico de sistema, isolamento e status protegidos.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs, migrations 0001–0015, seed sintético, API isolada nas portas 13001/13002 e Chrome headless. Compose principal não foi conectado, migrado nem reiniciado.

## Evidências

- Backend build/typecheck e frontend typecheck/build aprovados; testes unitários backend **17/17**.
- E2E focal de CTT-16: **1/1** aprovado. Regressão conjunta de filtros, primeiro contato, e-mail individual/coletivo, listas CTT-09, similaridade EML-14, CTT-16 e jornada: **21/21** aprovados.
- A migração 0015 foi aplicada do zero. A configuração retorna `null` inicialmente, aceita dias positivos, rejeita zero, exige `access.manage` para escrita, `access.view` para leitura e fica isolada por organização.
- A varredura foi exercitada com contatos sintéticos envelhecidos no banco descartável e reinício da API. Resultado: um contato sem mensagem recente passou de Ativo para Inativo; um contato com mensagem recente permaneceu Ativo; Perdido e Cancelado não mudaram. Duas varreduras concorrentes produziram uma única transição; a repetição posterior retornou zero alterações. O histórico registra motivo e ator `Sistema`.
- O limite técnico de inteiro positivo máximo foi aceito sem erro de intervalo temporal; `null` desativa a automação.
- A E2E confirmou reativação de Inativo para Ativo no inbound e preservação de Perdido/Cancelado. O histórico de status aparece via rota existente.
- Configuração revisada no navegador em 1600×1000 e 760×900; o formulário foi salvo pela interface, sem exceções JavaScript. Capturas e manifesto em `artifacts/qa/2026-12-07-ctt16-visual/`.
- `git diff --check`, sintaxe de `scripts/verify-local.sh` e hashes normativos conferidos. O Compose principal permanece no schema 0003, saudável, com `RestartCount=0` para API e banco.

## Interpretações e limites

- A fonte chama o período de configurável e dá 30 dias como exemplo. A implementação não cria esse valor como default: a automação fica desativada até uma organização informar um número inteiro positivo.
- Para “atividade”, esta fatia considera criação do contato, abertura de conversa e mensagens registradas nela. Atividades agendadas e outros módulos ainda não implementados não entram no cálculo; integrar essas fontes exige cobertura quando a fatia de Atividades existir.
- A rotina roda dentro do processo API para cada organização autenticada, no primeiro acesso e depois em intervalos de um minuto; uma trava advisory por tenant serializa instâncias concorrentes. Ao reiniciar o processo, o próximo acesso da organização executa uma varredura imediata. Monitoramento operacional, tolerância a falhas de produção e parâmetros finais continuam no gate de arquitetura P0.
- A entrada por e-mail real permanece pendente, assim como o suporte de `pg_trgm` no banco-alvo para EML-14. Nenhuma integração ou dado real foi usado.

O resultado comprova a fatia local de CTT-16 no ambiente descartável; não declara a plataforma completa nem aprova arquitetura de produção.
