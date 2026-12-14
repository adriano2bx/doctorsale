# Revisão focal · recuperação break-glass da conta Master · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/reset-master-password.ts`, Compose EasyPanel, guia operacional, migration de segurança e testes existentes. Nenhum segredo foi aberto, job executado, servidor acessado ou teste rodado nesta revisão.

## Controles observados

- Não existe rota HTTP. O serviço `reset-master-password` só é incluído por `COMPOSE_PROFILES=account-recovery`, não publica porta e se conecta somente à rede interna do banco; o deploy normal não o inicia.
- A confirmação literal é verificada antes de abrir arquivos de segredo ou conectar ao banco. Uma trava advisory impede recuperações simultâneas; o job exige a migration mais recente e seleciona exatamente uma conta `Master` ativa por e-mail normalizado, bloqueando a linha.
- A senha nova tem limites de tamanho e é armazenada por `hashPassword`; atualização incrementa `credential_version`, revoga sessões da conta e grava auditoria na mesma transação. Mensagens e logs não contêm e-mail ou senha; rollback é tentado em falha.
- O job usa `doctorsale_migrator`, papel dono dos objetos, e por isso tem privilégio elevado. A barreira contra acionamento casual é operacional: controle de acesso ao painel/Compose e exposição temporária dos segredos do perfil break-glass. Essas permissões do EasyPanel não foram verificadas.

## Limite que permanece

`DOCTORSALE_MASTER_RESET_OPERATOR` é uma referência declarada pelo operador; não prova identidade, aprovação independente ou autorização. A ferramenta não implementa recuperação de senha na interface. “Redefinir senha e 2FA” continua marcado como proposta na matriz do produto, e esta ferramenta operacional não promove a proposta nem equivale ao fluxo de primeiro acesso/recuperação do cliente.

Os testes existentes verificam confirmação antes de leitura de segredos/conexão, valor literal e validação do identificador. A suíte não foi executada nesta revisão; a CI verde do branch executa a regressão backend global, mas não substitui validação de controle de acesso real do painel ou exercício operacional.

## Conclusão

Não identifiquei endpoint de recuperação acessível por usuário da aplicação nem bypass de tenant na rotina break-glass. O job é de alto privilégio e depende de autorização e auditoria no EasyPanel, não comprovadas neste ambiente. Não executar nem habilitar no servidor. Este parecer não altera o status da matriz, não autoriza rotação e não fecha a prontidão do primeiro cliente.
