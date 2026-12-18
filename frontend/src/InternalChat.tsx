import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ApiError, api } from './api';
import { isEvaluationBuild } from './deployment-mode';
import './internal-chat.css';

/*
 * Chat interno local (CHT-01 / MK-94): conversa direta 1:1 em texto.
 * Contrato: docs/contracts/LOCAL-INTERNAL-CHAT.md. Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (aditivo 2026-12-09).
 * Integração e limites: docs/contracts/LOCAL-INTERNAL-CHAT-UI.md.
 *
 * Regras de privacidade: o corpo das mensagens nunca vai para console, telemetria ou textos de erro.
 * Os textos de erro são fixos. Nenhum nome de participante é registrado fora da própria tela.
 */

export const INTERNAL_CHAT_BODY_MAX = 2000;
const PAGE_LIMIT = 50;
// NUL e surrogates isolados não são aceitos pelo servidor; detectar antes do envio evita 400 inútil.
const UNSUPPORTED_TEXT = /\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export interface InternalChatProps {
  /** Sessão já carregada pelo shell (GET /api/me). Só `permissions` é lido: sem `conv.chat`, nada é buscado. */
  me: { permissions: string[] };
  /** Chamado quando a API responde 401. O shell decide como encerrar a sessão. */
  onSessionExpired?: () => void;
}

export interface ChatParticipant {
  id: string;
  name: string;
}

export interface ChatMessage {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  own: boolean;
}

interface MessagePage {
  items: ChatMessage[];
  nextCursor: string | null;
}

/** Tentativa de envio. O mesmo clientMessageId é reutilizado em todo retry da mesma mensagem. */
interface Attempt {
  clientMessageId: string;
  body: string;
  state: 'sending' | 'failed';
}

type Failure = 'session' | 'forbidden' | 'origin' | 'not_found' | 'conflict' | 'validation' | 'network' | 'server';

const FAILURE_TEXT: Record<Failure, string> = {
  session: 'Sua sessão expirou. Entre novamente para continuar.',
  forbidden: 'Seu perfil não tem permissão para esta ação no chat interno.',
  origin: 'A requisição foi recusada pela proteção de origem. Recarregue a página.',
  not_found: 'Este participante não está disponível para conversa. A lista foi atualizada.',
  conflict: 'Este envio já foi usado com outro conteúdo. Escreva a mensagem novamente.',
  validation: 'A mensagem não pode ser enviada. Verifique o tamanho e os caracteres.',
  network: 'Não foi possível conectar ao servidor. Verifique a conexão e tente de novo.',
  server: 'Não foi possível concluir a operação agora. Tente novamente.',
};

function classify(err: unknown): Failure {
  if (!(err instanceof ApiError)) return 'network';
  if (err.status === 401) return 'session';
  if (err.status === 403) return err.code === 'origin_denied' ? 'origin' : 'forbidden';
  if (err.status === 404) return 'not_found';
  if (err.status === 409) return 'conflict';
  if (err.status === 400 || err.status === 415) return 'validation';
  return 'server';
}

/** UUID v4 com getRandomValues: funciona também em contexto não seguro (HTTP na rede local), onde randomUUID não existe. */
export function newClientMessageId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const countChars = (text: string) => [...text].length;

function mergeOlder(prev: ChatMessage[], older: ChatMessage[]): ChatMessage[] {
  const seen = new Set(prev.map((m) => m.id));
  return [...prev, ...older.filter((m) => !seen.has(m.id))];
}

function mergeNewer(newer: ChatMessage[], prev: ChatMessage[]): ChatMessage[] {
  const seen = new Set(newer.map((m) => m.id));
  return [...newer, ...prev.filter((m) => !seen.has(m.id))];
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function InternalChat({ me, onSessionExpired }: InternalChatProps) {
  const allowed = me.permissions.includes('conv.chat');

  const [participants, setParticipants] = useState<ChatParticipant[]>([]);
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listError, setListError] = useState('');
  const [listReload, setListReload] = useState(0);

  const [peerId, setPeerId] = useState<string | null>(null);
  // Descendente por (createdAt, id), como a API devolve. A exibição inverte a ordem.
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [threadState, setThreadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [threadReload, setThreadReload] = useState(0);
  const [moreState, setMoreState] = useState<'idle' | 'loading' | 'error'>('idle');

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [attempts, setAttempts] = useState<Record<string, Attempt>>({});
  const [composerError, setComposerError] = useState('');
  const [notice, setNotice] = useState('');

  const activePeer = useRef<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const peer = participants.find((p) => p.id === peerId) ?? null;
  const draft = peerId ? drafts[peerId] ?? '' : '';
  const draftLength = countChars(draft);
  const overLimit = draftLength > INTERNAL_CHAT_BODY_MAX;
  const attempt = peerId ? attempts[peerId] : undefined;
  const chronological = useMemo(() => [...messages].reverse(), [messages]);
  const newestId = messages[0]?.id;

  // Lista de participantes elegíveis. Sem conv.chat, nenhuma requisição é feita.
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setListState('loading');
    setListError('');
    api<{ items: ChatParticipant[] }>('GET', '/api/chat/participants')
      .then((res) => {
        if (!active) return;
        setParticipants(res.items);
        setListState('ready');
      })
      .catch((err: unknown) => {
        if (!active) return;
        const kind = classify(err);
        if (kind === 'session') onSessionExpired?.();
        setListState('error');
        setListError(FAILURE_TEXT[kind]);
      });
    return () => {
      active = false;
    };
    // onSessionExpired é tratado como callback estável do shell; não reinicia a busca.
  }, [allowed, listReload]);

  // Histórico da primeira página do par ativo. Respostas de pares anteriores são descartadas.
  useEffect(() => {
    if (!allowed || !peerId) return;
    let active = true;
    const target = peerId;
    setThreadState('loading');
    api<MessagePage>('GET', `/api/chat/threads/${target}/messages?limit=${PAGE_LIMIT}`)
      .then((page) => {
        if (!active || activePeer.current !== target) return;
        setMessages(page.items);
        setCursor(page.nextCursor);
        setThreadState('ready');
      })
      .catch((err: unknown) => {
        if (!active || activePeer.current !== target) return;
        handleMissingPeer(classify(err), target);
      });
    return () => {
      active = false;
    };
  }, [allowed, peerId, threadReload]);

  // Mantém a última mensagem visível ao trocar de par ou receber envio, sem pular ao carregar páginas antigas.
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && threadState === 'ready') el.scrollTop = el.scrollHeight;
  }, [peerId, newestId, threadState, attempt?.state]);

  function handleMissingPeer(kind: Failure, target: string) {
    if (kind === 'session') {
      onSessionExpired?.();
      setThreadState('error');
      setNotice(FAILURE_TEXT.session);
      return;
    }
    if (kind === 'not_found') {
      // Par deixou de ser elegível: limpa a seleção e recarrega a lista.
      setPeerId(null);
      activePeer.current = null;
      setMessages([]);
      setCursor(null);
      setThreadState('idle');
      setNotice(FAILURE_TEXT.not_found);
      setListReload((n) => n + 1);
      setAttempts((prev) => withoutKey(prev, target));
      return;
    }
    setThreadState('error');
    setNotice(FAILURE_TEXT[kind]);
  }

  function selectPeer(id: string) {
    if (id === peerId) return;
    activePeer.current = id;
    setPeerId(id);
    setMessages([]);
    setCursor(null);
    setMoreState('idle');
    setNotice('');
    setComposerError('');
    setThreadState('loading');
  }

  async function loadOlder() {
    if (!peerId || !cursor || moreState === 'loading') return;
    const target = peerId;
    setMoreState('loading');
    try {
      const page = await api<MessagePage>(
        'GET',
        `/api/chat/threads/${target}/messages?limit=${PAGE_LIMIT}&cursor=${encodeURIComponent(cursor)}`,
      );
      if (activePeer.current !== target) return;
      setMessages((prev) => mergeOlder(prev, page.items));
      setCursor(page.nextCursor);
      setMoreState('idle');
    } catch (err: unknown) {
      if (activePeer.current !== target) return;
      const kind = classify(err);
      if (kind === 'session') onSessionExpired?.();
      setMoreState('error');
      setNotice(FAILURE_TEXT[kind]);
    }
  }

  // Após envio confirmado, busca a página mais recente e funde sem perder histórico já carregado.
  async function refreshLatest(target: string) {
    try {
      const page = await api<MessagePage>('GET', `/api/chat/threads/${target}/messages?limit=${PAGE_LIMIT}`);
      if (activePeer.current !== target) return;
      // Cursor não muda aqui: as páginas antigas continuam ancoradas na mesma posição.
      setMessages((prev) => mergeNewer(page.items, prev));
    } catch (err: unknown) {
      if (activePeer.current !== target) return;
      const kind = classify(err);
      if (kind === 'session') onSessionExpired?.();
      setNotice('A mensagem foi enviada, mas a conversa não pôde ser atualizada. Tente recarregar a lista.');
    }
  }

  async function submit(target: string, current: Attempt) {
    setAttempts((prev) => ({ ...prev, [target]: { ...current, state: 'sending' } }));
    setNotice('');
    try {
      // Resposta 201 (nova) ou 200 (repetição idêntica) têm o mesmo efeito para a tela.
      const res = await api<{ message: ChatMessage }>('POST', `/api/chat/threads/${target}/messages`, {
        clientMessageId: current.clientMessageId,
        body: current.body,
      });
      setAttempts((prev) => withoutKey(prev, target));
      setDrafts((prev) => ((prev[target] ?? '').trim() === current.body ? { ...prev, [target]: '' } : prev));
      if (activePeer.current === target) {
        // Mostra a mensagem confirmada já, sem intervalo até a atualização; a busca posterior só sincroniza.
        setMessages((prev) => mergeNewer([res.message], prev));
        void refreshLatest(target);
        composerRef.current?.focus();
      }
    } catch (err: unknown) {
      const kind = classify(err);
      if (kind === 'network' || kind === 'server') {
        // Envio não confirmado: a mesma tentativa poderá ser reenviada sem duplicar a mensagem.
        setAttempts((prev) => ({ ...prev, [target]: { ...current, state: 'failed' } }));
        setNotice('Envio não confirmado. Use "Tentar novamente" para reenviar sem duplicar a mensagem.');
        return;
      }
      setAttempts((prev) => withoutKey(prev, target));
      if (kind === 'session') onSessionExpired?.();
      if (kind === 'not_found') {
        handleMissingPeer(kind, target);
        return;
      }
      setNotice(FAILURE_TEXT[kind]);
    }
  }

  function validateDraft(raw: string): string | null {
    if (countChars(raw) > INTERNAL_CHAT_BODY_MAX) return `A mensagem tem mais de ${INTERNAL_CHAT_BODY_MAX} caracteres.`;
    if (raw.trim().length === 0) return 'Escreva uma mensagem antes de enviar.';
    if (UNSUPPORTED_TEXT.test(raw)) return 'A mensagem contém caracteres que não podem ser enviados.';
    return null;
  }

  function send() {
    if (!peer || !allowed || attempt) return;
    const error = validateDraft(draft);
    setComposerError(error ?? '');
    if (error) return;
    void submit(peer.id, { clientMessageId: newClientMessageId(), body: draft.trim(), state: 'sending' });
  }

  function retry() {
    if (!peer || !attempt || attempt.state !== 'failed') return;
    void submit(peer.id, attempt);
  }

  function discard() {
    if (!peer || !attempt) return;
    const { body } = attempt;
    setAttempts((prev) => withoutKey(prev, peer.id));
    setDrafts((prev) => (prev[peer.id] ? prev : { ...prev, [peer.id]: body }));
    setNotice('');
    composerRef.current?.focus();
  }

  function onComposerKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter envia; Shift+Enter quebra linha; durante composição de IME não envia.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  }

  if (!allowed) {
    return (
      <section className="ic" aria-labelledby="ic-title">
        <header className="ic-head">
          <h2 id="ic-title" className="ic-title">Chat interno</h2>
        </header>
        <p className="ic-state" role="status">
          O chat interno não está disponível para o seu perfil. Nenhum participante ou mensagem é carregado.
        </p>
      </section>
    );
  }

  const sendDisabled = !peer || !!attempt || draft.trim().length === 0 || overLimit;

  return (
    <section className="ic" aria-labelledby="ic-title">
      <header className="ic-head">
        <h2 id="ic-title" className="ic-title">Chat interno</h2>
        <p className="ic-notice">
          {isEvaluationBuild
            ? 'Ambiente de avaliação com dados sintéticos. Não registre dados de pacientes ou clientes nesta conversa.'
            : 'Chat interno da organização. Evite compartilhar dados pessoais ou de saúde desnecessários nesta conversa.'}
        </p>
      </header>

      <div className="ic-body">
        <nav className="ic-people" aria-label="Participantes elegíveis">
          <h3 className="ic-h3">Participantes</h3>
          {listState === 'loading' && <p className="ic-muted" role="status">Carregando participantes…</p>}
          {listState === 'error' && (
            <div className="ic-alert" role="alert">
              <p>{listError}</p>
              <button type="button" className="ic-btn" onClick={() => setListReload((n) => n + 1)}>Tentar novamente</button>
            </div>
          )}
          {listState === 'ready' && participants.length === 0 && (
            <p className="ic-muted">Nenhum participante elegível disponível.</p>
          )}
          {listState === 'ready' && participants.length > 0 && (
            <ul className="ic-people-list">
              {participants.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="ic-person"
                    aria-pressed={p.id === peerId}
                    onClick={() => selectPeer(p.id)}
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <div className="ic-thread" aria-labelledby={peer ? 'ic-thread-title' : undefined}>
          {notice && <p className="ic-alert" role="alert">{notice}</p>}

          {!peer && <p className="ic-muted ic-placeholder">Selecione um participante para ver a conversa.</p>}

          {peer && (
            <>
              <h3 id="ic-thread-title" className="ic-h3">Conversa com {peer.name}</h3>

              {threadState === 'loading' && <p className="ic-muted" role="status">Carregando mensagens…</p>}
              {threadState === 'error' && (
                <div className="ic-alert" role="alert">
                  <p>Não foi possível carregar as mensagens.</p>
                  <button type="button" className="ic-btn" onClick={() => setThreadReload((n) => n + 1)}>Tentar novamente</button>
                </div>
              )}

              {(threadState === 'ready' || threadState === 'loading') && (
                <div className="ic-log" role="log" aria-label={`Mensagens com ${peer.name}`} ref={logRef}>
                  {cursor && threadState === 'ready' && (
                    <div className="ic-more">
                      <button type="button" className="ic-btn" onClick={() => void loadOlder()} disabled={moreState === 'loading'}>
                        {moreState === 'loading' ? 'Carregando…' : 'Carregar mensagens anteriores'}
                      </button>
                      {moreState === 'error' && <span className="ic-muted">Tente novamente.</span>}
                    </div>
                  )}
                  {threadState === 'ready' && chronological.length === 0 && !attempt && (
                    <p className="ic-empty">Nenhuma mensagem ainda. Envie a primeira mensagem para iniciar a conversa.</p>
                  )}
                  <ul className="ic-messages">
                    {chronological.map((m) => (
                      <li key={m.id} className={m.own ? 'ic-msg ic-msg--own' : 'ic-msg'}>
                        <div className="ic-bubble">
                          <p className="ic-text">{m.body}</p>
                          <p className="ic-meta">
                            <span className="ic-sr">{m.own ? 'Você' : peer.name}, </span>
                            <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
                          </p>
                        </div>
                      </li>
                    ))}
                    {attempt && (
                      <li className="ic-msg ic-msg--own ic-msg--pending">
                        <div className="ic-bubble">
                          <p className="ic-text">{attempt.body}</p>
                          <p className="ic-meta">
                            {attempt.state === 'sending' ? 'Enviando…' : 'Não confirmado'}
                          </p>
                          {attempt.state === 'failed' && (
                            <div className="ic-actions">
                              <button type="button" className="ic-btn ic-btn--primary" onClick={retry}>Tentar novamente</button>
                              <button type="button" className="ic-btn" onClick={discard}>Editar ou descartar</button>
                            </div>
                          )}
                        </div>
                      </li>
                    )}
                  </ul>
                </div>
              )}

              <form className="ic-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <label className="ic-label" htmlFor="ic-composer">Mensagem para {peer.name}</label>
                <textarea
                  id="ic-composer"
                  ref={composerRef}
                  className="ic-textarea"
                  rows={3}
                  value={draft}
                  disabled={!!attempt}
                  aria-invalid={overLimit || undefined}
                  aria-describedby="ic-composer-help ic-counter"
                  onChange={(e) => {
                    setComposerError('');
                    setDrafts((prev) => ({ ...prev, [peer.id]: e.target.value }));
                  }}
                  onKeyDown={onComposerKey}
                />
                <div className="ic-foot">
                  <p id="ic-composer-help" className="ic-muted ic-help">
                    Enter envia. Shift+Enter quebra linha. Texto puro, até {INTERNAL_CHAT_BODY_MAX} caracteres.
                  </p>
                  <span id="ic-counter" className={overLimit ? 'ic-counter ic-counter--over' : 'ic-counter'}>
                    {draftLength}/{INTERNAL_CHAT_BODY_MAX}
                  </span>
                  <button type="submit" className="ic-btn ic-btn--primary" disabled={sendDisabled}>Enviar</button>
                </div>
                {composerError && <p className="ic-alert" role="alert">{composerError}</p>}
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export default InternalChat;
