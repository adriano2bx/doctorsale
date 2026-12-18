# CTT-13 foto de contato e limites do proxy · 2026-12-13

## Resultado

- O proxy Nginx aplicava o limite global de 32 KiB à rota de foto porque a regex anterior não correspondia ao UUID da rota. A regra agora corresponde ao segmento de ID sem duplicar validação que pertence à API e permite até 5 MiB apenas em `/api/contacts/:id/photo`.
- A rota de documentos mantém limite dedicado de 20 MiB. Ambos os blocos preservam `no-store`, cabeçalhos de segurança e timeout de 60 s.
- API E2E, via Nginx e com bytes sintéticos: foto acima de 32 KiB passou autorização, leitura inline, isolamento, MIME, dimensão, substituição e remoção; documentos acima de 32 KiB passaram upload/download e isolamento. Em `artifacts/qa/20261213T082433Z/e2e-1.txt`, foto é teste 32 e documentos de contato/empresa são 53/54, todos `ok`.
- DB checks: 96/96. No mesmo conjunto de E2E: 109 pass, 0 fail, 2 skips declarados, antes da falha isolada posterior por fixture duplicada em uma reexecução do banco já usado. A suíte completa não foi concluída até o final nessa segunda tentativa.
- UI de contato em Node 22.23.4: 11/11, incluindo upload manual protegido e apresentação de foto. O harness capturou evidência em `artifacts/qa/ctt13-photo-ui-20261213/`.
- Uma tentativa adicional de executar documentos após as repetições foi recusada pelo limitador de login de QA (429); os testes de documentos 53/54 já haviam passado na suíte serial acima.

## Escopo e limites

- Build Nginx local atualizado: `doctorsale-verify-ctt13-web:local`; configuração validada no container de QA. O projeto QA `doctorsale-verify-ctt13` foi parado e os volumes preservados. Após remover redes vazias dos projetos QA criados nessas rodadas, a stack integrada limpa passou; seus containers e redes foram encerrados/removidos e os volumes preservados.
- CTT-13 é **PARCIAL**: armazenamento privado e controles básicos estão locais, mas provedor/contrato EasyPanel, retenção/base legal, aprovação de uso de fotos e validação operacional seguem pendentes. Fotos de WhatsApp/Instagram não são sincronizadas.
- CTT-22 permanece **PARCIAL** por OCR, alertas agendados, configuração de provedor em produção, migração de arquivos locais e gates de privacidade/aceite.
- Só stacks locais de QA foram usadas. Nenhum deploy, commit, push, alteração no servidor de produção ou toque em serviços preexistentes.
