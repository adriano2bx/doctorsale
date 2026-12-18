# ClamAV · limite da resposta INSTREAM · 2026-12-14

## Escopo e mudança

A leitura do adapter encontrou que a resposta TCP de `clamd` era acumulada sem limite até aparecer um byte NUL. O contrato esperado é uma linha curta (`stream: OK\0` ou uma detecção), então resposta quebrada poderia crescer na memória da API sem limite durante a janela de timeout.

`backend/src/private-file-services.ts` agora encerra o socket e retorna `MalwareScanUnavailableError` assim que a resposta acumulada ultrapassa 1 KiB. Dados adicionais após a conclusão também são ignorados. O tamanho de upload, formato do protocolo, resposta de detecção e comportamento fail-closed permanecem iguais.

## Evidência

- Backend typecheck em Node 22.23.5: aprovado.
- `backend/test/private-file-services.test.ts`: 3/3 — aceita `stream: OK`, recusa `FOUND` com `MalwareDetectedError` e recusa resposta sintética de 2 KiB sem terminador com `MalwareScanUnavailableError`.
- Execução em contêiner efêmero `node:22-alpine`, filesystem da API montado somente para leitura, rede `none` e `/tmp` efêmero; sem serviço preexistente, dado real ou dependência instalada.
- `git diff --check`: aprovado.

## Limites

É uma proteção local do parser, não uma homologação de ClamAV ou storage comercial. Configuração/contrato do fornecedor, observabilidade, retenção/base legal, migração de objetos locais e validação no ambiente alvo continuam pendentes. Não houve deploy, configuração EasyPanel ou acesso de escrita à produção.

## CI oficial

GitHub Actions run 22 no commit `3f59159a9cd4771b0f692d77c1739f1c37587097` passou integralmente; o job backend reportou 944 testes aprovados, zero falhas. Frontend, scanner de segredos, imagens OCI/SBOM e Compose guards também passaram.
