# QA · Pendência ao sair · CONV-01/CONV-12

## Resultado

Implementação local aprovada para a opção **Enviar para pendentes** do logout validada com dados sintéticos. A escolha cria pendência privada **Do agente** para cada conversa aberta atribuída ao usuário. Mantém responsável e fila para o mesmo agente retomar depois. Não cria nota, lembrete nem mensagem externa.

`conv.transfer` é necessário. A API valida a permissão antes de iniciar as mutações; falta de permissão retorna `403`, sem encerrar a sessão. Estado da conversa, pendência, evento genérico, auditoria enumerada e revogação da sessão fazem parte da transação do logout.

## Evidências

- Backend TypeScript typecheck: aprovado (Node 22).
- Build de API e web em imagens Docker Node 22: aprovado.
- DB checks: **77/77**.
- E2E geral fresh: **82 aprovados, 0 falhas, 2 skips conhecidos**; a execução integrada subsequente foi interrompida com código 143 em uma etapa de UI não relacionada.
- UI/API Chrome headless: **10/10**. Inclui opções de logout, foco preso no diálogo, cancelamento, manter, devolver à fila em viewport mobile e envio real para pendentes com verificação do estado no banco.
- O cenário de pendentes confirmou `status='pendente'`, responsável/fila preservados, visibilidade `agente`, nota ausente e sessão revogada.

Evidência de navegador: `artifacts/qa/conv01-logout-evidence-r3/` (resultados, screenshots e metadados). A stack descartável `doctorsale-convlogout20261213` usou a porta de loopback `18476` e volumes exclusivos; não era o projeto/volume do serviço principal.

## Limites

Isto fecha a implementação local da opção de logout, não a prontidão do produto para produção. Canal e provedor reais, template, envio externo, autorização de dados/empresa e aceite do primeiro cliente continuam fora desta validação. Nenhum deploy ou alteração de servidor ocorreu.
