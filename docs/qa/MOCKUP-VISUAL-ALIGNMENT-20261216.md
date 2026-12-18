# Aproximação visual ao mockup v2.6.1 · 2026-12-16

## Escopo e referência

Comparação visual da tela de Conversas & Atendimentos no mockup preservado `docs/references/DoctorSale_v2.6.1.html` e na avaliação pública autenticada. Viewports observados: desktop 1440×1000 e móvel 390×844. Não houve criação ou edição de registros; nenhuma captura com conteúdo de contato foi versionada.

## Observações

- Paleta clara, tipografia, acento verde-azulado, título do módulo e composição principal de fila/conversa/detalhes já são compatíveis com a referência.
- A diferença estrutural mais visível no desktop era a navegação lateral expandida na abertura; a referência usa trilho compacto de ícones.
- A conta de avaliação autenticada não tem canais nem filas no escopo. A lista fica vazia e não há conversa ou contato selecionado, enquanto o mockup abre com uma conversa fictícia selecionada. Não se deve preencher essa diferença com dados inventados nem selecionar automaticamente dados de contato.
- O mockup avisa que foi pensado para desktop e rola horizontalmente em 390 px. A produção se ajusta à largura móvel; essa responsividade foi preservada.

## Ajuste

`frontend/src/App.tsx`: o menu começa recolhido em viewports abaixo de 1600 px, incluindo o viewport desktop de referência (1440 px), aproximando a navegação ao trilho compacto do mockup. O controle existente continua permitindo expandir o menu. Não foram introduzidas ações fictícias de telefonia ou conteúdo de conversa.

## Validação e limites

- `npm run typecheck`: passou.
- Vite build: passou com 64 módulos, direcionando a saída descartável para `/tmp/doctorsale-visual-build`.
- `npm run build` no diretório padrão não concluiu porque `frontend/node_modules` e `frontend/dist` têm arquivos pertencentes a `root` sem permissão de escrita para o usuário local. Não foram alteradas permissões nem arquivos desses diretórios.
- CI `49914597342` (push) e `49914615645` (PR): frontend, backend, Compose static guards e secret scanning passaram; build de imagem do web falhou nos dois por pin Alpine `r32` indisponível (o índice oferece `r34`). Falha não causada pela mudança de UI. Sem testes locais adicionados/executados. Nenhum deploy, merge ou alteração no servidor/EasyPanel/DNS/banco/volumes.
- A comparação visual equivalente da conversa e do contato continua limitada pela ausência de itens no escopo da conta de avaliação.
