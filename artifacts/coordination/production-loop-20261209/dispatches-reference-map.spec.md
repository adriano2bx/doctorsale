Objetivo: mapear a interface da Central de Disparos no mockup preservado para orientar uma implementação fiel e claramente simulada.

Escopo de leitura: `docs/references/DoctorSale_v2.6.1.html`, `frontend/src/App.tsx`, `frontend/src/shell.tsx`, `frontend/src/styles.css` e componentes frontend atuais. Somente leitura, sem abrir provedores ou recursos externos.

Entregável: mapa dos fluxos e estados DSP: painel/filtros/métricas, lista e detalhe, modelos/rascunhos, seleção de canal, público, mensagem/prévia, agendamento/confirmação, destinatários e métricas; cite IDs/âncoras do HTML. Separe observação direta do mockup, decisão local, interpretação e elementos sem implementação atual.

Aceite: distinguir campanhas `simulated` de envio real; métricas de provedores e custo devem ser ocultadas/desabilitadas ou indisponíveis sem evento real; canal não configurado não deve parecer conectado; anotar que e-mail em massa é fase 2 e pedido/PDF de LST permanecem gated; registrar SHA-256 do HTML antes/depois sem editar a referência.

Proibições: sem edição, browser com rede, runtime/testes, dependências, dado real, mudança de requisito, integração, webhook, mensagem, publicação, custo ou deploy.

Placement: this machine (local), motivo: usuário autorizou a coordenação e implementação local no projeto.
