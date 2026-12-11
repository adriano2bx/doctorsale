# Interface local · Chat interno (CHT-01 / MK-94)

> Fatia de interface isolada, **somente local** e com dados sintéticos. O componente está em `frontend/src/InternalChat.tsx` e foi integrado ao menu lateral (seção 7), somente com `conv.chat`. A integração e a validação contra API e PostgreSQL reais estão nas seções 7 e 8. Não declara o módulo, o Chat ou o produto prontos para produção.
>
> Contrato de backend: `docs/contracts/LOCAL-INTERNAL-CHAT.md`. Decisões locais: `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`, aditivo "Chat Interno · 2026-12-09". CHT-01 e MK-94 mantêm o rótulo "Aplicado (v2.1.0)" da fonte de produto, que descreve o mockup e não o código.

## 1. Arquivos

| Arquivo | Conteúdo |
|---|---|
| `frontend/src/InternalChat.tsx` | Componente React, tipos exportados e helper de UUID |
| `frontend/src/internal-chat.css` | Estilos isolados, todos com prefixo `ic-` |
| `docs/contracts/LOCAL-INTERNAL-CHAT-UI.md` | Este documento |
| `artifacts/qa/chat-internal-chat-ui-local-20261209/` | Evidências: comandos, saídas, harness, resultados do navegador e capturas |

## 2. Props

```ts
export interface InternalChatProps {
  /** Sessão já carregada pelo shell (GET /api/me). Só `permissions` é lido. */
  me: { permissions: string[] };
  /** Chamado quando a API responde 401. O shell decide como encerrar a sessão. */
  onSessionExpired?: () => void;
}
```

Uso esperado (integração futura, fora desta fatia):

```tsx
<InternalChat me={me} onSessionExpired={() => setMe(null)} />
```

Também são exportados `INTERNAL_CHAT_BODY_MAX` (2000) e `newClientMessageId()`, além dos tipos `ChatParticipant` e `ChatMessage`.

Não há outras props, contexto global, store, polling, timers de atualização nem armazenamento local. O rascunho e a tentativa pendente existem só em memória do componente.

## 3. Requisições

Todas passam pelo cliente existente `api()` de `frontend/src/api.ts` (mesma origem, cookie de sessão, `Content-Type` JSON nas mutações). Nenhuma chamada a provedor externo.

| Quando | Requisição | Observação |
|---|---|---|
| `conv.chat` presente, ao montar | `GET /api/chat/participants` | Uma vez, e de novo só no botão "Tentar novamente" ou após 404 de um participante |
| Ao escolher participante | `GET /api/chat/threads/:peerId/messages?limit=50` | Primeira página |
| "Carregar mensagens anteriores" | mesma rota com `cursor` | Cursor opaco, reutilizado sem alteração |
| Enviar | `POST /api/chat/threads/:peerId/messages` com `{clientMessageId, body}` | `201` ou `200` são sucesso |
| Após envio confirmado | `GET` da primeira página | Funde com o histórico carregado; não reinicia a lista |

Sem `conv.chat`, o componente renderiza o estado inacessível e **não faz nenhuma requisição**.

## 4. Estados tratados

| Situação | Comportamento |
|---|---|
| Sem `conv.chat` | Texto de estado inacessível. Sem participantes, mensagens ou composer |
| Carregando participantes | "Carregando participantes…" (`role="status"`) |
| 401 | Mensagem de sessão expirada e `onSessionExpired()` |
| 403 (`forbidden`) | Mensagem de permissão, com "Tentar novamente" na lista |
| 403 (`origin_denied`) | Mensagem de proteção de origem, com instrução para recarregar |
| 404 em mensagens ou envio | Participante indisponível: seleção limpa, lista recarregada, aviso |
| Falha de rede (`fetch` rejeitado) | Mensagem de conexão, com "Tentar novamente" |
| 500 ou erro inesperado | Mensagem genérica, com "Tentar novamente" |
| Lista vazia | "Nenhum participante elegível disponível." |
| Thread sem mensagens | "Nenhuma mensagem ainda…" e sem botão de paginação |
| Paginação | "Carregar mensagens anteriores"; desabilitado durante a carga; erro mantém as mensagens já exibidas |
| Envio em andamento | Mensagem pendente "Enviando…"; campo bloqueado |
| Envio não confirmado (rede ou 500) | Mensagem marcada "Não confirmado" com "Tentar novamente" (mesmo `clientMessageId`) e "Editar ou descartar" |
| Conflito idempotente (409) | Explica que o envio já foi usado com outro conteúdo; sem pendência; texto permanece no campo |
| Limite | Contador `n/2000`; acima do limite o envio fica bloqueado e o campo fica `aria-invalid` |

Textos de erro são fixos e não incluem corpo de mensagem nem nome de participante.

## 5. Regras de envio

- **Idempotência:** o `clientMessageId` é um UUID v4 gerado uma vez por tentativa. Retry da mesma tentativa reutiliza o mesmo id e o mesmo corpo. Novo texto gera novo id. Enquanto houver tentativa pendente no par, o campo fica bloqueado; assim não há dois ids competindo.
- **Gerador de UUID:** usa `crypto.getRandomValues`, porque `crypto.randomUUID` não existe em contexto não seguro (HTTP na rede local).
- **Limite:** o cliente conta caracteres por ponto de código (emoji conta 1), como o servidor. O cliente conta o texto **digitado**; o servidor conta o texto **após trim**. O cliente é, portanto, um pouco mais restritivo em textos com espaços nas bordas.
- **Caracteres:** NUL e surrogates isolados são recusados antes do envio, com mensagem própria.
- **Enter** envia; **Shift+Enter** quebra linha; durante composição de IME não envia.

## 6. Acessibilidade

- Seção com `aria-labelledby`; navegação de participantes com `aria-label`; participante selecionado com `aria-pressed`.
- Histórico em `role="log"` com rótulo; erros e avisos em `role="alert"`; estados de carga em `role="status"`.
- Campo de mensagem com `<label>` visível, `aria-describedby` apontando para ajuda e contador, e `aria-invalid` quando excede o limite.
- Horários em `<time dateTime>`, com "Você" ou o nome do participante em texto oculto para leitores de tela.
- Foco visível em todos os controles (`:focus-visible`).

## 7. Integração ao shell (local)

Integrado em `frontend/src/App.tsx` e `frontend/src/shell.tsx` (estilos em `frontend/src/styles.css`, classes `sb-chat` e `chat-host`):

- Item "Chat interno" separado, após a navegação principal e antes do rodapé do menu lateral, com ícone existente, `aria-current="page"` quando aberto e título acessível. Não entra na lista de módulos.
- Aparece somente quando `me.permissions` inclui `conv.chat`. Sem a permissão, nenhum componente é montado e nenhuma requisição ao chat é feita. A API continua sendo a autoridade.
- Estado de página tipado: `chatOpen` (booleano) controla a área; a seleção de qualquer módulo fecha o chat.
- 401 do chat chama `endSession`, que fecha o chat e volta ao login. Logout também.
- Sair da área desmonta o componente, e o estado local (participantes, mensagens, rascunhos e tentativa pendente) é descartado.
- Se `conv.chat` for retirado durante a sessão, a área fecha no próximo recarregamento de `me`.

Limites da integração: não há presença, não lidas, notificação, tempo real nem atualização automática de `me`.

## 8. Validação integrada (local)

Pacote `artifacts/qa/chat-internal-integration-local-20261209/` (ver `README.md` do pacote). Resumo:

- PostgreSQL 16 descartável em tmpfs, sem volume ou bind mount, na rede interna do Docker (sem rota externa); API com `doctorsale_app`; migrations `0001`–`0039`; seed sintético.
- Frontend real (`npm run build`) servido com proxy `/api`. Nenhum mock de `fetch`.
- Jornada de navegador: 36 de 36 verificações, em 1440×900 e 390×844 (sem overflow horizontal).
- Cobre: item na posição MK-94 e ausência sem permissão; carregamento de participantes; envio e persistência após refresh; repetição com o mesmo `clientMessageId` (201 e depois 200, uma linha); isolamento do terceiro participante; cross-tenant e usuário inativo (404); retirada de `conv.chat` (403 na chamada seguinte); 401 com o chat aberto volta ao login; logout invalida a sessão.
- Persistência (contagens): 1 thread e 2 mensagens; auditoria `internal_chat_message_sent` com 2 eventos e nenhum texto de mensagem.

## 9. Gaps de produção (abertos)

- **Sem tempo real:** nova mensagem recebida só aparece ao reabrir ou enviar. Não há polling, WebSocket, presença ou não lidas, por decisão do contrato.
- **Participantes sem paginação:** o contrato devolve a lista inteira. Adequado ao escopo local, mas a escala não foi avaliada.
- **Rascunho e tentativa pendente só em memória:** fechar a aba perde o que não foi confirmado. Não há persistência local, por decisão de privacidade.
- **Histórico:** mensagens confirmadas por outro usuário depois da última página lida só aparecem após novo envio ou recarga (contrato §6).
- **Retenção, exclusão e auditoria de leitura:** ausentes, por contrato. São gates de produção.
- **Dados de pacientes ou clientes:** o aviso fixo na tela pede que não sejam registrados, mas não há controle técnico de conteúdo.
- **Revisão de dados e de textos:** nenhuma revisão jurídica ou de produto sobre textos de erro e avisos.
- **Verificação de acessibilidade:** feita por árvore de acessibilidade do Chrome, não com leitor de tela real. Contraste calculado por WCAG nos pares usados (todos ≥ 4,5:1 no texto).
- **Verificação de integração:** a fatia isolada usou `fetch` simulado. A integração ao shell foi validada contra API e PostgreSQL reais (seção 8), em ambiente descartável.
- **Viewports:** na fatia de interface isolada, somente 390×844. Na integração, 1440×900 e 390×844.
- **Revisão visual pelo usuário:** pendente.
- **Cenários não executados nesta rodada:** sessão expirada por inatividade (TTL de 8 h), concorrência entre duas abas, reconexão de rede com o servidor real, e leitor de tela.

## 10. Verificação da interface isolada (fatia anterior)

Resumo; detalhes e saídas em `artifacts/qa/chat-internal-chat-ui-local-20261209/`.

- `npm run typecheck` e `npm run build` em `frontend/`, com códigos de saída registrados.
- Harness de QA (`harness/`) com `fetch` simulado e dados sintéticos, servido por Vite dev a partir de `frontend/` (sem instalar nada).
- Chrome 156 em modo headless, controlado pelo protocolo DevTools, viewport 390×844 com emulação mobile.
- **54 de 54 verificações passaram** (`browser-results.json`): sem `conv.chat` (nenhuma requisição), carregamento, lista, paginação até 120 mensagens sem duplicatas, envio por Enter, limite de 2000 com emoji, 401, 403, 404, falha de rede com retry, lista vazia, perda de resposta com retry que não duplica, erro 500 com retry, conflito 409, nomes acessíveis e ausência de overflow horizontal.
- Estados de envio "Enviando…" e carregamento de mensagens não têm asserção própria: são curtos demais no harness para serem capturados de forma confiável.
- Durante a verificação apareceu um defeito real: após retry confirmado, a mensagem sumia da área pendente até a atualização terminar. Corrigido inserindo a mensagem devolvida pelo servidor de imediato.
