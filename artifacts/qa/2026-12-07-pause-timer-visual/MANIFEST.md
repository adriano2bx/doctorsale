# Evidência visual · cronômetro de pausa

- Captura: 2026-12-07, America/Sao_Paulo
- Viewport: 1600×900 CSS px
- Código: branch `main`, baseado em `df75e95962545d382905c2c448c2264950f9cf36`; alteração local não commitada
- Ambiente: Vite + API locais e PostgreSQL 16 descartável em tmpfs; migrations 0001–0008 e seed fictício
- Fluxo: agente Master sintético solicitou pausa com motivo fictício; API gravou `pause_started_at`; UI exibiu `Pausa · 00:00:17` e cronômetro ativo
- Mockup e runtime principal não alterados; processo, DB efêmero e segredo de teste encerrados/removidos

`screenshots/pause-timer-1600x900.png` SHA-256: `cde1455e1bf865e54947bd208a403153362a0dbdeb514702d0c53cd3d41f4e65`
