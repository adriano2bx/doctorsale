/**
 * FLW-12 · Iniciar conversa a partir do flow (interface local).
 * Contrato: docs/contracts/LOCAL-FLOWS.md, seção 17. Backend: GET/POST /api/flows/:id/conversation-start.
 * Não envia mensagem: template e envio aguardam canal conectado (provedor não autorizado neste ambiente).
 * Janela de 24 horas e consentimento não são verificados (sem fonte persistida) e não são afirmados.
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ApiError, api } from './api';

interface ChannelOption { id: string; name: string; availability: 'local_simulated' | 'unavailable'; queues: Array<{ id: string; name: string }> }
interface OpenConversation { id: string | null; queueName: string | null; assignedTo: string | null; visible: boolean }
interface StartOptions {
  flow: { id: string; title: string; status: string; version: number; contact: { id: string; name: string } | null };
  channels: ChannelOption[];
  template: { status: string; message: string };
  openConversation: OpenConversation | null;
  canStart: boolean;
  blockedReason: string | null;
}
interface StartResult {
  conversation: { id: string; status: string; assignedToMe: boolean; queue: { id: string; name: string }; channel: { id: string; name: string } };
  origin: { type: 'flow'; flowId: string; flowTitle: string; label: string };
  send: { status: string; message: string };
  replayed: boolean;
}

const BLOCK_TEXT: Record<string, string> = {
  channel_unavailable: 'O canal local simulado está indisponível neste ambiente.',
  flow_closed: 'Flow encerrado não inicia conversa.',
  flow_without_contact: 'Vincule um contato ao flow antes de iniciar conversa.',
};

const ERROR_TEXT: Record<string, string> = {
  conversation_in_progress: 'Este contato já está em atendimento. Nenhum protocolo novo foi aberto.',
  route_unavailable: 'Canal ou fila indisponível para o seu usuário. Escolha outra opção.',
  channel_unavailable: BLOCK_TEXT.channel_unavailable,
  idempotency_conflict: 'A chave deste início está vinculada a outra operação. Feche o diálogo para revisar o Flow.',
  flow_closed: 'Flow encerrado não inicia conversa.',
  flow_without_contact: 'Vincule um contato ao flow antes de iniciar conversa.',
  forbidden: 'Sem permissão para iniciar conversa com este contato.',
  not_found: 'Flow indisponível para o seu usuário.',
  validation_error: 'Revise os campos antes de tentar de novo.',
};

const ACTION_BLOCKED = 'Iniciar conversa aguarda uma definição aprovada de permissão.';
const START_UNCONFIRMED = 'Não foi possível confirmar o início. Tente novamente neste diálogo. A tentativa usa a mesma chave para evitar um protocolo duplicado.';

/** UUID v4 sem depender de crypto.randomUUID (indisponível fora de contexto seguro). */
export function newIdempotencyKey(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function FlowConversationStart({ flowId, onOpenConversation, onClose }: {
  flowId: string; onOpenConversation: (conversationId: string) => void; onClose: () => void;
}) {
  const [options, setOptions] = useState<StartOptions | null>(null);
  const [actionBlocked, setActionBlocked] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [channelId, setChannelId] = useState('');
  const [queueId, setQueueId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [result, setResult] = useState<StartResult | null>(null);
  // Uma chave por abertura do diálogo: duplo clique e retry reutilizam a mesma operação no servidor.
  const keyRef = useRef(newIdempotencyKey());
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = async () => {
    setLoadError('');
    setActionBlocked(false);
    try {
      const data = await api<StartOptions>('GET', `/api/flows/${flowId}/conversation-start`);
      setOptions(data);
      const available = data.channels.filter((c) => c.availability === 'local_simulated');
      const ch = available.find((c) => c.id === channelId) ?? available[0];
      setChannelId(ch?.id ?? '');
      setQueueId(ch?.queues.some((q) => q.id === queueId) ? queueId : ch?.queues[0]?.id ?? '');
    } catch (e) {
      setOptions(null);
      if (e instanceof ApiError && e.code === 'conversation_start_blocked') {
        setActionBlocked(true);
        return;
      }
      setLoadError(e instanceof ApiError && e.status === 403 ? 'Sem permissão para iniciar conversa a partir deste flow.'
        : e instanceof ApiError && e.status === 404 ? 'Flow indisponível para o seu usuário.'
          : 'Não foi possível carregar as opções de início.');
    }
  };

  useEffect(() => { void load(); }, [flowId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { headingRef.current?.focus(); }, []);

  // Escape fecha o diálogo (sem sair durante uma operação). O evento não sobe ao painel do flow.
  const onDialogKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (!busy) onClose();
  };

  const channel = options?.channels.find((c) => c.id === channelId);
  const queues = channel?.queues ?? [];

  const start = async (e: FormEvent) => {
    e.preventDefault();
    if (!options?.canStart || busy || channel?.availability !== 'local_simulated' || !queues.some((q) => q.id === queueId)) return;
    setBusy(true);
    setError('');
    try {
      const out = await api<StartResult>('POST', `/api/flows/${flowId}/conversation-start`,
        { channelId, queueId, idempotencyKey: keyRef.current });
      setResult(out);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (code === 'conversation_start_blocked') {
        setOptions(null);
        setActionBlocked(true);
        return;
      }
      if (code === 'conversation_in_progress' || code === 'flow_closed' || code === 'flow_without_contact') {
        // Estado mudou: recarrega as opções para mostrar o motivo atual, sem protocolo novo.
        await load();
      }
      const message = ERROR_TEXT[code];
      if (!message) setUnconfirmed(true);
      setError(message ?? START_UNCONFIRMED);
    } finally {
      setBusy(false);
    }
  };

  const blocked = options?.blockedReason ?? null;
  const open = options?.openConversation ?? null;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section className="card modal fl-conv-modal" role="dialog" aria-modal="true" aria-labelledby="fl-conv-title" aria-busy={busy || undefined} onKeyDown={onDialogKey}>
        <header className="fl-conv-head">
          <h2 id="fl-conv-title" tabIndex={-1} ref={headingRef}>Iniciar conversa</h2>
          <button type="button" className="ghost" onClick={onClose} disabled={busy} aria-label="Fechar iniciar conversa">Fechar</button>
        </header>
        {options && <p className="muted small">Flow: {options.flow.title}{options.flow.contact ? ` · Contato: ${options.flow.contact.name}` : ''}</p>}

        {actionBlocked && <p className="notice" role="status">{ACTION_BLOCKED}</p>}
        {loadError && <p className="notice error" role="alert">{loadError} <button className="ghost" onClick={() => void load()}>Tentar novamente</button></p>}
        {!options && !loadError && !actionBlocked && <p className="muted" role="status">Carregando opções…</p>}

        {result && (
          <div className="fl-conv-result">
            <p className="notice ok" role="status">
              {result.replayed
                ? 'Este início já estava registrado. Nenhum protocolo novo foi criado.'
                : `Protocolo aberto em Minhas Conversas: ${result.origin.label}.`}
            </p>
            <p className="notice" role="note">Nenhuma mensagem foi enviada ao contato. Envio: {result.send.message}.</p>
            <div className="fl-conv-actions">
              <button type="button" className="primary" onClick={() => onOpenConversation(result.conversation.id)}>Abrir em Minhas Conversas</button>
              <button type="button" className="ghost" onClick={onClose}>Voltar ao flow</button>
            </div>
          </div>
        )}

        {options && !result && blocked === 'conversation_in_progress' && (
          <div className="fl-conv-block">
            <p className="notice" role="status">
              Este contato já está em atendimento{open?.visible && open.queueName ? ` na fila ${open.queueName}` : ''}
              {open?.visible && open.assignedTo ? ` com ${open.assignedTo}` : ''}. Não é possível abrir outro protocolo para o mesmo contato.
            </p>
            {open?.visible && open.id ? (
              <button type="button" className="primary" onClick={() => onOpenConversation(open.id as string)}>Abrir conversa existente</button>
            ) : (
              <p className="muted small">A conversa aberta está fora do seu escopo.</p>
            )}
          </div>
        )}
        {options && !result && blocked && blocked !== 'conversation_in_progress' && (
          <p className="notice" role="status">{BLOCK_TEXT[blocked] ?? 'Não é possível iniciar conversa agora.'}</p>
        )}

        {options && !result && options.canStart && (
          <form className="fl-conv-form" onSubmit={(e) => void start(e)} aria-describedby="fl-conv-note">
            <label>Canal
              <select value={channelId} onChange={(e) => {
                setChannelId(e.target.value);
                setQueueId(options.channels.find((c) => c.id === e.target.value)?.queues[0]?.id ?? '');
              }} required disabled={busy || unconfirmed}>
                {options.channels.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.availability !== 'local_simulated'}>
                    {c.name}{c.availability === 'local_simulated' ? ' · simulado local' : ' · indisponível neste ambiente'}
                  </option>
                ))}
              </select>
            </label>
            <label>Fila
              <select value={queueId} onChange={(e) => setQueueId(e.target.value)} required disabled={busy || unconfirmed || queues.length === 0}>
                {queues.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            </label>
            <label>Template WhatsApp
              <select value="" disabled aria-describedby="fl-conv-template">
                <option value="">Nenhum template aprovado neste ambiente</option>
              </select>
            </label>
            <p id="fl-conv-template" className="muted small">{options.template.message}</p>
            <p id="fl-conv-note" className="muted small">
              Janela de 24 horas e consentimento do contato: não verificados neste ambiente. Nenhuma mensagem é enviada por esta ação.
            </p>
            {error && <p className="notice error" role="alert">{error}</p>}
            <div className="fl-conv-actions">
              <button type="submit" className="primary" disabled={busy || !queueId || channel?.availability !== 'local_simulated'}>
                {busy ? 'Abrindo protocolo…' : 'Iniciar conversa'}
              </button>
            </div>
            <p className="muted small" role="note">Ação do envio: Aguardando canal conectado/envio não disponível neste ambiente.</p>
          </form>
        )}
        {options && !result && !options.canStart && error && <p className="notice error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
