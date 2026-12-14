/**
 * CONV-12 · Enviar conversa para pendentes (estado local, sem envio externo).
 * Contrato: docs/contracts/LOCAL-CONV-PENDING.md. Referência visual: docs/references/DoctorSale_v2.6.1.html (somente leitura):
 * modal "Enviar para pendentes" (A pendência é de quem? · Observação opcional), aba Pendentes com filtros e escopo.
 * "Lembrar em", alerta no sino e pendência no logout ficam fora desta fatia.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ApiError, api, can, type Me } from './api';
import './conv-pendentes.css';

export const PENDING_NOTE_MAX = 300;

export type PendencyVisibility = 'agente' | 'publica';

export interface PendencyInfo {
  visibility: PendencyVisibility;
  note: string | null;
  pendingSince: string;
  remindAt: string | null;
  windowOpen: boolean;
}

export interface PendingListItem {
  id: string;
  visibility: PendencyVisibility;
  note: string | null;
  pendingSince: string;
  remindAt: string | null;
  updatedAt: string;
  windowOpen: boolean;
  queue: { id: string; name: string };
  channel: { name: string };
  contact: { id: string; name: string; phoneMasked: string };
  assignedTo: string | null;
  assignedToMe: boolean;
}

type Kind = 'todas' | 'agente' | 'publicas';
type Scope = 'todos' | 'meus';

const KIND_LABEL: Record<Kind, string> = { todas: 'Todas', agente: 'Do agente', publicas: 'Públicas' };
const SCOPE_LABEL: Record<Scope, string> = { todos: 'Todos', meus: 'Meus' };

export function pendencyLabel(v: PendencyVisibility): string {
  return v === 'agente' ? 'Do agente' : 'Pública';
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '•';
}

/** Lista da aba Pendentes: filtros Todas/Do agente/Públicas e escopo Todos/Meus. A visibilidade vem do servidor. */
export function PendentesPanel({ selected, refresh, onSelect }: {
  selected: string | null;
  refresh: number;
  onSelect: (id: string) => void;
}) {
  const [kind, setKind] = useState<Kind>('todas');
  const [scope, setScope] = useState<Scope>('todos');
  const [items, setItems] = useState<PendingListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const qs = `?scope=${scope}&kind=${kind}`;
    api<{ items: PendingListItem[] }>('GET', `/api/conversations/pendentes${qs}`)
      .then((r) => { if (alive) { setItems(r.items); setError(null); } })
      .catch((e) => { if (alive) setError(e instanceof ApiError ? e.message : 'Não foi possível carregar as pendências.'); });
    return () => { alive = false; };
  }, [kind, scope, refresh]);

  return (
    <div className="cp-pendentes" aria-label="Pendentes">
      <div className="cp-filters">
        <div className="cp-seg" role="group" aria-label="Tipo de pendência">
          {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? 'cp-seg-btn on' : 'cp-seg-btn'}
              onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
          ))}
        </div>
        <div className="cp-seg" role="group" aria-label="Escopo">
          {(Object.keys(SCOPE_LABEL) as Scope[]).map((s) => (
            <button key={s} type="button" aria-pressed={scope === s} className={scope === s ? 'cp-seg-btn on' : 'cp-seg-btn'}
              onClick={() => setScope(s)}>{SCOPE_LABEL[s]}</button>
          ))}
        </div>
      </div>
      <p className="cp-hint muted small">Mostra as pendências das filas e canais que você pode atender. Pendência do agente aparece só para quem a enviou.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {items === null && !error && <p className="muted small">Carregando…</p>}
      {items !== null && items.length === 0 && <p className="muted empty">Nenhuma pendência nesta visão.</p>}
      <ul className="cp-list">
        {(items ?? []).map((it) => (
          <li key={it.id}>
            <button type="button" className={selected === it.id ? 'cp-item on' : 'cp-item'} aria-pressed={selected === it.id}
              onClick={() => onSelect(it.id)}>
              <span className="av" aria-hidden="true">{initialsOf(it.contact.name)}</span>
              <span className="cp-mid">
                <span className="nm">{it.contact.name}</span>
                <span className="sub">{it.contact.phoneMasked} · {it.queue.name} · {it.channel.name}</span>
                <span className="sub">{it.assignedToMe ? 'Enviada por você' : (it.assignedTo ?? 'Sem responsável')}{it.note ? ` · Observação: ${it.note}` : ''}</span>
                {it.remindAt && <span className="sub">Lembrar em {fmtDateTime(it.remindAt)}</span>}
              </span>
              <span className="cp-tags">
                <span className={it.visibility === 'agente' ? 'badge' : 'badge ok'}>{pendencyLabel(it.visibility)}</span>
                {!it.windowOpen && <span className="badge warn">Janela 24 h fechada</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Enviar para pendentes (CONV-12): modal com "A pendência é de quem?" e observação opcional limitada. */
export function SendToPendingControl({ id, queueName, onDone }: { id: string; queueName: string; onDone: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [visibility, setVisibility] = useState<PendencyVisibility>('agente');
  const [note, setNote] = useState('');
  const remindAtInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const close = () => { setOpen(false); setErr(null); };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const trimmed = note.trim();
      const remindAt = remindAtInput.current?.value ?? '';
      await api('POST', `/api/conversations/${id}/pending`, { visibility, note: trimmed === '' ? undefined : trimmed,
        remindAt: remindAt ? new Date(remindAt).toISOString() : undefined });
      setOpen(false);
      setNote('');
      if (remindAtInput.current) remindAtInput.current.value = '';
      onDone('Conversa enviada para pendentes. Ela não foi enviada ao contato.');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Não foi possível enviar para pendentes.');
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => { if (e.key === 'Escape') close(); };

  if (!open) return <button type="button" className="ghost" onClick={() => setOpen(true)}>Enviar para pendentes</button>;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pend-title" onKeyDown={onKey}>
      <form className="card modal cp-modal" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h3 id="pend-title">Enviar para pendentes</h3>
        <fieldset className="cp-choice">
          <legend>A pendência é de quem?</legend>
          <label className="cp-opt">
            <input type="radio" name={`pdv-${id}`} value="agente" checked={visibility === 'agente'} onChange={() => setVisibility('agente')} />
            <span><b>Do agente</b><small className="muted">Fica na sua lista de pendentes. Só você retoma.</small></span>
          </label>
          <label className="cp-opt">
            <input type="radio" name={`pdv-${id}`} value="publica" checked={visibility === 'publica'} onChange={() => setVisibility('publica')} />
            <span><b>Pública</b><small className="muted">Agentes com permissão de transferência da fila {queueName} podem retomar.</small></span>
          </label>
        </fieldset>
        <label>Observação (opcional)
          <textarea rows={2} maxLength={PENDING_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)}
            aria-describedby={`pend-count-${id}`} placeholder="Ex.: aguardando retorno do fornecedor" />
        </label>
        <label>Lembrar em (opcional)
          <input ref={remindAtInput} type="datetime-local" />
        </label>
        <p className="muted small">O aviso aparece no seu sino quando chegar o horário. É interno; nenhuma mensagem será enviada.</p>
        <p id={`pend-count-${id}`} className="muted small cp-count">{note.length}/{PENDING_NOTE_MAX} caracteres. A observação não aparece na linha do tempo nem na auditoria. Nunca insira dados de saúde, paciente ou informações sensíveis.</p>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={close}>Cancelar</button>
          <button className="primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar para pendentes'}</button>
        </div>
      </form>
    </div>
  );
}

/** Barra de uma conversa pendente: tipo, observação e retomada (conv.transfer). Janela 24 h fechada = gate, sem template. */
export function PendencyBar({ id, me, pendency, onResumed }: {
  id: string;
  me: Me;
  pendency: PendencyInfo;
  onResumed: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canResume = can(me, 'conv.transfer');

  const resume = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('POST', `/api/conversations/${id}/resume`);
      onResumed('Conversa retomada. Você é o responsável agora.');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Não foi possível retomar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cp-bar" aria-label="Pendência desta conversa">
      <div className="cp-bar-h">
        <span className={pendency.visibility === 'agente' ? 'badge' : 'badge ok'}>Pendente · {pendencyLabel(pendency.visibility)}</span>
        <span className="muted small">Enviada em {fmtDateTime(pendency.pendingSince)}</span>
        {pendency.remindAt && <span className="muted small">Lembrar em {fmtDateTime(pendency.remindAt)}</span>}
      </div>
      {pendency.note && <p className="cp-note"><b>Observação:</b> {pendency.note}</p>}
      {!pendency.windowOpen && (
        <p id={`gate-${id}`} className="notice warn cp-gate" role="note">
          Janela de 24 h fechada. A retomada fica bloqueada e nenhum template ou mensagem é criado nesta versão.
        </p>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="cp-bar-a">
        {canResume ? (
          <button type="button" className="accept" disabled={busy || !pendency.windowOpen} onClick={() => void resume()}
            aria-describedby={!pendency.windowOpen ? `gate-${id}` : undefined}>
            {busy ? 'Retomando…' : '✓ Retomar conversa'}
          </button>
        ) : (
          <span className="muted small">Você não pode retomar pendências (sem permissão de transferência).</span>
        )}
      </div>
    </section>
  );
}
