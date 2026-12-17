# Guardas de simulação na interface Customer

Data: 2026-12-17  
Status: alteração na branch; CI pendente. Sem alteração no servidor.

## Achado

Os controles de entrada simulada, resposta simulada e status de entrega simulado em Atendimento eram renderizados conforme permissão e `me.features.simulatedChannel` da API. O backend já desativa essa feature no modo customer, mas a interface não verificava também o modo estático do bundle.

## Correção

A interface agora exige simultaneamente build `evaluation`, permissão `conv.simulate` e feature `simulatedChannel` da API para mostrar qualquer um desses três controles. Assim, um bundle customer continua sem esses controles mesmo se receber por engano uma resposta de API que habilite simulação. O backend mantém suas próprias recusas como segunda barreira. Também ajustei `isEvaluationBuild`: avaliação precisa ser selecionada explicitamente em bundle de produção; Vite em desenvolvimento continua em avaliação por padrão, salvo modo customer explícito.

## Limite

A alteração controla os elementos de simulação desta tela e fecha o default permissivo em bundles de produção. Não certifica integrações reais nem valida a imagem atualmente publicada. Nenhuma conta ou dado existente foi alterado; nenhum teste foi executado localmente.
