Objetivo: decompor uma implementação local funcional da Central de Disparos (DSP-01–12) que forneça campanhas persistidas e compatibilidade com Listas Inteligentes sem executar provedores ou envio externo.

Escopo de leitura: REC seção DSP e referências cruzadas a canais, consentimento, CTT-14, CTT-16, LST; `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` seção Listas/Disparos; roadmap, contrato HTTP local, migration runner, permissions.ts, backend de produtos/contatos e shell atual. Nenhum arquivo será alterado.

Entregável: plano técnico verificável com entidades/estados/transições, contratos HTTP, permissões `dsp.*`, autorização por tenant/escopo, público elegível, regras de consentimento e intervalo mínimo de 7 dias, registro local `simulated`, métricas sustentadas por fatos, tratamento de falhas/concorrência e integração posterior a LST. Identifique requisitos implementáveis e qualquer gate; cite caminhos/linhas. Reutilize práticas Node test/Playwright existentes.

Aceite: envio local nunca envia mensagem e mostra “não enviado”; `sent/delivered/read/open/click` reais ficam indisponíveis/zero sem fato de provedor; e-mail em massa fase 2; canais `not_configured` sem simular conexão; listas de destinatários exigem `dsp.recipients.view` e minimização; sem expor dado Health sensível; incluir teste para operações negadas sem escrita parcial.

Proibições: sem edição, execução, testes, SQL/Docker, dependências, dados reais, credenciais, integração, webhooks, mensagens, custo, publicação ou deploy. Não tocar o volume principal nem reclassificar rótulos da REC.

Placement: this machine (local), motivo: usuário autorizou a coordenação e implementação local no projeto.
