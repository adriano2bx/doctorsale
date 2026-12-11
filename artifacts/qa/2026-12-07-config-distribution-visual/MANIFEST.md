# Revisão visual — Configurações/Canais e distribuição

- Capturado em: 2026-12-07T11:26:12-03:00
- Worktree: `/media/adriano/Projetos/Doctorsale`
- HEAD base: `df75e95962545d382905c2c448c2264950f9cf36`; código local ainda não commitado.
- Browser: Orca headless, Vite local `127.0.0.1:5173`, API isolada `127.0.0.1:3000`, PostgreSQL 16 em tmpfs `127.0.0.1:25439`.
- Dados: exclusivamente seed sintético e domínio reservado `.example.test`; nenhuma credencial capturada.
- Viewports: 1600×900 e 760×800.
- Fluxo: login UI Master → Configurações → Canais; controle de pausa aberto e cancelado no viewport estreito.
- Network: login, sessão, disponibilidade, configurações de empresa/canais retornaram 200; logout 204.
- Console: sem erros; somente mensagens debug de hot reload Vite.
- Achado/correção: classe global `.wip` conflitava com o marcador de progresso da navegação interna e inflava quatro indicadores para 44×44 px. Renomeada para `.cfg-dot.in-progress`; após HMR, indicadores mediram 8×8 px e não cobriram os rótulos.
- Limite: revisão visual da composição nesta fatia, não aceite do produto completo nem validação do runtime Compose compartilhado.

## SHA-256

- `settings-channels-1600x900.png`: `818a4b6502a4086d554624c121ef76802ed89e17a0d44c8f56e7ece4a773ab4d`
- `settings-channels-760x800.png`: `f290709439fd9b2fae7ae292382536a4e9625f6cbd2184fb31664f4cea98a57d`
