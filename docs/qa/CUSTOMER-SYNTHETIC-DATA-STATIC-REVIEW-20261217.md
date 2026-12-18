# Revisão estática de conteúdo sintético no Customer · 2026-12-17

## Escopo e limite

Leitura estática do código no commit `5c3d41ae365aa38db95754e35d4cbec30f552c27`, sem login, chamadas de escrita, acesso a banco/volume, execução de testes ou alteração do servidor. A revisão verifica guardas de build/runtime e texto de avaliação; não prova qual artefato está publicado nem o conteúdo do banco remoto.

## Evidências no candidato

- `deploy/easypanel/compose.yaml` define `DOCTORSALE_DEPLOYMENT_MODE=customer` para a API e `DOCTORSALE_WEB_MODE=customer` no build web.
- `frontend/src/deployment-mode.ts` mostra avisos e instruções sobre dados fictícios somente quando `isEvaluationBuild` é verdadeiro; o Dockerfile do frontend usa `customer` por padrão. Os rótulos “dados fictícios” encontrados no shell, login e páginas de simulação estão condicionados ao modo Evaluation.
- `backend/src/seed.ts` recusa seed sob `NODE_ENV=production`, recusa `DOCTORSALE_DEPLOYMENT_MODE=customer` e exige `DOCTORSALE_SEED=1` para o fluxo sintético local.
- `backend/src/bootstrap-admin.ts` separa os modos `evaluation` e `customer`; Customer exige organização fornecida pelo operador e nome real do administrador, e a documentação da função declara que o bootstrap não cria contatos, canais, filas ou conversas.
- `backend/src/server.ts` recusa iniciar em modo Customer se `doctorsale_has_evaluation_org()` encontrar a organização reservada de avaliação. A migration `0093_customer_mode_evaluation_guard.sql` implementa a checagem booleana sem expor identificadores.
- A revisão estática não encontrou fixtures/dados de demonstração em `frontend/src`; a evidência não abrange módulos carregados remotamente, backend completo ou conteúdo em runtime.

## Conclusão

O candidato contém barreiras de código contra o modo Evaluation e o seed sintético na implantação Customer, e os avisos identificados na UI estão condicionados ao Evaluation. Isso **não confirma produção limpa**: a leitura pública anterior de `https://doctorsale.com.br/` encontrou HTML e bundle antigos com `MVP local (dados fictícios)` e aviso de avaliação. O operador precisa publicar o commit Customer, então verificar HTML/bundle, configuração Compose mesclada, commit/digest e schema servidos. Não declarar primeiro cliente liberado até essa verificação e os demais gates do mapa de prontidão serem concluídos.

O mockup preservado é referência visual e contém conteúdo sintético ilustrativo; não foi alterado nem publicado.
