# Rotação controlada das credenciais expostas · proposta de execução

**Estado:** preparado, não executado. Aplicar apenas ao serviço `hermes/doctorsale` e ao acesso SSH informado para esta instalação, em janela autorizada. Nenhum valor de segredo deve entrar em Git, log, captura ou chat. Não executar `docker system prune`, `docker compose down -v` nem remover volumes.

## Pré-condições

1. Confirmar acesso alternativo ao host antes de alterar a senha SSH, para evitar bloqueio administrativo das outras aplicações.
2. Identificar e preservar os volumes `pgdata` e `product_files` deste projeto. Fazer backup conjunto e testar restore em projeto separado; registrar apenas integridade e tempos, nunca conteúdo.
3. Confirmar que `COMPOSE_PROFILES=bootstrap` e os segredos do bootstrap foram removidos do deploy normal. O job inicial não redefine senha de usuário existente.
4. Preparar senhas distintas por papel e a chave de login no gerenciador de segredos escolhido. A chave exige 32 bytes em hexadecimal (64 caracteres), sem registrar o valor na evidência.

## Ordem proposta

1. **Conta Master:** implementar e validar um procedimento administrativo de redefinição com auditoria, autorização e revogação de sessões. O CLI de bootstrap atual é apenas para banco vazio; mudar `DOCTORSALE_BOOTSTRAP_PASSWORD` não muda a conta existente. Após aceite do procedimento, trocar a senha da conta e testar login/logout em janela de manutenção.
2. **Papéis da aplicação:** atualizar `DOCTORSALE_DB_APP_PASSWORD` e `DOCTORSALE_DB_MIGRATOR_PASSWORD` no EasyPanel; o serviço `migrate` reaplica esses papéis a cada deploy. Verificar `migrate_ok`, API ready e acesso funcional após a troca.
3. **Chave de limite de login:** atualizar `DOCTORSALE_LOGIN_THROTTLE_KEY` com valor válido; isso invalida contadores antigos. Verificar inicialização e teste sintético de bloqueio, sem tentar credenciais reais.
4. **Superusuário PostgreSQL:** alterar a senha **dentro do banco** antes de atualizar `DOCTORSALE_POSTGRES_PASSWORD` no EasyPanel. Só então executar o próximo deploy/migrate. A senha da variável não reconfigura automaticamente um volume `pgdata` já inicializado. Verificar autenticação do migrator e API. Esta etapa exige rollback preparado.
5. **SSH do host:** trocar a senha informada anteriormente após garantir acesso alternativo; confirmar nova sessão SSH antes de encerrar a sessão de manutenção. Não alterar contas, redes, contêineres ou senhas dos outros projetos.
6. Remover segredos antigos do painel quando não forem necessários, revogar sessões antigas, conferir logs sanitizados e registrar hora/resultado da rotação sem valores.

## Aceite

- As credenciais antigas deixam de autenticar; as novas funcionam apenas no escopo previsto.
- `db`, `migrate`, `api` e `web` voltam a estados esperados; `/api/health/ready` responde 200.
- Os demais serviços do host mantêm os mesmos estados e não receberam mudanças.
- Backup e restore de teste permanecem íntegros; plano de retorno é conhecido.

**Bloqueio atual:** não há procedimento administrativo de redefinição de senha implementado/aprovado, nem restore testado ou janela autorizada. Este documento é uma proposta para revisão; não autoriza a execução.
