# Auditoria de advisories de dependências · 2026-12-16

## Resultado

`npm audit --json` consultado nos diretórios `backend/` e `frontend/` da candidata local `codex/prod-readiness-local`, HEAD `2991043b69196d12d3f73d716f038ee7775199e0`.

| Área | Dependências reportadas | Info | Low | Moderate | High | Critical |
|---|---:|---:|---:|---:|---:|---:|
| Backend | 106 | 0 | 0 | 0 | 0 | 0 |
| Frontend | 119 | 0 | 0 | 0 | 0 | 0 |

Hashes SHA-256 dos lockfiles consultados:

- `backend/package-lock.json`: `e484f491b98204c4fb5a9264c91ede53daec7b77b19561f85b51c164bced2897`
- `frontend/package-lock.json`: `1fe6efae5edeef62e41eee59ff7fff97804ff482b51a10e80510f85800d98082`

## Método e limites

- Comandos: `npm audit --json` em `backend/` e `frontend/`; ambos terminaram sem erro.
- A consulta verificou advisories conhecidos pela base de auditoria do npm naquele momento. Não instala nem atualiza pacotes, não valida dependências transitivas fora dos lockfiles, imagem/runtime implantados, configuração do host, segurança do código ou risco desconhecido.
- Nenhum teste, build, deploy, acesso SSH, escrita no servidor/EasyPanel, DNS, banco, volumes ou outro serviço foi executado/alterado nesta auditoria.
- Conclusão limitada: **nenhum advisory conhecido foi reportado para estes lockfiles na data da execução**. Isto não libera o primeiro cliente nem substitui CI/scan OCI e revisão de código.
