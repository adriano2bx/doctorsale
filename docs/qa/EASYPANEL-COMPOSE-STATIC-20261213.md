# Validação estática do Compose EasyPanel · 2026-12-13

## Execução

Comando: `sh deploy/easypanel/validate-compose.sh` no worktree `prod-readiness-local`, branch `codex/prod-readiness-local`, HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`.

Resultado: exit 0. O verificador aprovou as regras de configuração no arquivo e no Compose renderizado: nenhum `ports:` publicado, produção/simulação explicitadas, `PUBLIC_ORIGIN` obrigatório, serviços bootstrap e account-recovery fora do deploy padrão, volumes esperados, API isolada na rede backend interna e `web` como único serviço na rede edge, alias do destino EasyPanel correto.

## Limites

O próprio verificador informa que isso prova somente sintaxe e configuração renderizada. Não prova build das imagens, execução/healthcheck, proxy/SSL do EasyPanel, segurança do host, persistência/restore, comportamento de produção nem prontidão da aplicação. Nenhum container, rede ou volume foi criado por este comando; nenhum servidor, EasyPanel ou serviço existente foi acessado ou alterado.

## Revalidação no checkout atual · 2026-12-14

`sh deploy/easypanel/validate-compose.sh` foi executado novamente após as alterações locais: exit 0; 33 verificações aprovadas, incluindo origem obrigatória, serviços de bootstrap/recovery gated, volumes, API na rede backend interna e `web` como único serviço na rede edge. Continua sendo validação estática; não representa deploy nem prova a configuração efetiva do domínio no EasyPanel.
