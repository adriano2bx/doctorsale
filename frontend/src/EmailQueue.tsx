// Meus E-mails (EML-01, EML-06, EML-07, EML-08): fila local provider-neutral. Sem caixa real nesta fatia.
// Contrato: docs/contracts/LOCAL-EMAIL-QUEUE.md. Os textos seguem o mockup de referência (fila e filtros).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, api, can, type Me } from './api';
import { EmptyState, Icon } from './shell';
import './email-queue.css';

type View = 'recebidos' | 'enviados' | 'encerrados';
type ReadFilter = 'todos' | 'nao_lidos' | 'lidos';

interface Tag { id: string; name: string }
interface Reason { id: string; name: string }
interface QueueItem {
  id: string;
  direction: 'recebido' | 'enviado';
  subject: string;
  counterpartAddress: string;
  occurredAt: string;
  read: boolean;
  state: 'aberto' | 'encerrado';
  closedAt: string | null;
  version: number;
  closeReason: Reason | null;
  tags: Tag[];
}
interface DetailItem extends QueueItem { body: string }
interface QueueResponse {
  view: View;
  read: ReadFilter;
  counts: { recebidos: number; naoLidos: number; enviados: number; encerrados: number };
  items: QueueItem[];
}

const VIEW_LABEL: Record<View, string> = { recebidos: 'Recebidos', enviados: 'Enviados', encerrados: 'Encerrados' };
const READ_LABEL: Record<ReadFilter, string> = { todos: 'Todos', nao_lidos: 'Não lidos', lidos: 'Lidos' };

function fmt(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function errorText(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}

// Busca por texto (EML-15): mesma regra do servidor. Espaços são normalizados; vazio equivale a sem busca; máximo 200 caracteres.
const SEARCH_MAX = 200;
function normalizeSearch(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

// MK-83 (EML-15): os seis campos aparecem na dica. O nome do contato só é pesquisado com contact.read no servidor,
// por isso a dica diz isso em vez de prometer o campo a quem não vê contatos.
function searchHint(me: Me): string {
  return me.permissions.includes('contact.read')
    ? 'Busca em assunto, remetente, texto, respostas, nome das tags e nome do contato. Não diferencia maiúsculas.'
    : 'Busca em assunto, remetente, texto, respostas e nome das tags. Não diferencia maiúsculas.';
}

export function MeusEmails({ me }: { me: Me }) {
  const [view, setView] = useState<View>('recebidos');
  const [read, setRead] = useState<ReadFilter>('todos');
  const [tagId, setTagId] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [data, setData] = useState<QueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailItem | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [closing, setClosing] = useState(false);
  // Busca (EML-15): searchText é o que está no campo; q é a busca aplicada à fila.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [q, setQ] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchToggleRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const canClose = can(me, 'conv.close');
  // Acionador do popup de encerramento: o foco volta a ele ao fechar sem encerrar. Se o item saiu da visão (encerrado), volta à lista.
  const closeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);

  const loadCatalog = useCallback(() => {
    setCatalogError(null);
    Promise.all([api<{ items: Tag[] }>('GET', '/api/email/tags'), api<{ items: Reason[] }>('GET', '/api/email/close-reasons')])
      .then(([t, r]) => { setTags(t.items); setReasons(r.items); })
      .catch((e) => setCatalogError(errorText(e, 'Não foi possível carregar tags e motivos de encerramento.')));
  }, []);

  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const loadQueue = useCallback(() => {
    setLoading(true);
    setListError(null);
    const params = new URLSearchParams({ view, read });
    if (tagId) params.set('tagId', tagId);
    if (q) params.set('q', q);
    api<QueueResponse>('GET', `/api/email/queue?${params.toString()}`)
      .then((r) => setData(r))
      .catch((e) => setListError(errorText(e, 'Falha ao carregar a fila de e-mails.')))
      .finally(() => setLoading(false));
  }, [view, read, tagId, q]);

  useEffect(() => { loadQueue(); }, [loadQueue]);

  // Ao abrir a busca, o foco vai para o campo.
  useEffect(() => { if (searchOpen) searchInputRef.current?.focus(); }, [searchOpen]);

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    const norm = normalizeSearch(searchText);
    if (Array.from(norm).length > SEARCH_MAX) {
      setSearchError(`Use no máximo ${SEARCH_MAX} caracteres na busca.`);
      return;
    }
    setSearchError(null);
    setSearchText(norm);
    setQ(norm);
  };

  const clearSearch = () => {
    setSearchText('');
    setSearchError(null);
    setQ('');
  };

  // Fechar a busca limpa o campo e devolve o foco ao botão Buscar (o campo sai da tela).
  const closeSearch = () => {
    clearSearch();
    setSearchOpen(false);
    searchToggleRef.current?.focus();
  };

  const toggleSearch = () => {
    if (searchOpen) closeSearch();
    else setSearchOpen(true);
  };

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    setDetailError(null);
    api<DetailItem>('GET', `/api/email/items/${selectedId}`)
      .then(setDetail)
      .catch((e) => { setDetail(null); setDetailError(errorText(e, 'Não foi possível abrir o e-mail.')); });
  }, [selectedId]);

  const changeView = (v: View) => {
    setView(v);
    setSelectedId(null);
    setNotice(null);
  };

  const toggleRead = async () => {
    if (!detail) return;
    try {
      const r = await api<{ read: boolean }>('PATCH', `/api/email/items/${detail.id}/read`, { read: !detail.read });
      setDetail({ ...detail, read: r.read });
      loadQueue();
    } catch (e) {
      setNotice({ kind: 'error', text: errorText(e, 'Não foi possível alterar o estado de leitura.') });
    }
  };

  const onClosed = (text: string) => {
    setClosing(false);
    setNotice({ kind: 'ok', text });
    // Limpa o detalhe na mesma atualização: o acionador "Encerrar atendimento" sai da tela antes do foco voltar.
    setDetail(null);
    setSelectedId(null);
    loadQueue();
  };

  const counts = data?.counts;
  const items = data?.items ?? [];
  const showClose = detail && detail.direction === 'recebido' && detail.state === 'aberto' && canClose;

  return (
    <div className="cv email-queue">
      <section className="pnl email-list" aria-label="Fila Meus E-mails" ref={listRef} tabIndex={-1}>
        <div className="pnl-h"><h2>Meus E-mails</h2></div>
        {/* Aviso fixo e honesto: nesta versão não há conta/caixa conectada nem recebimento ou envio real. */}
        <p className="notice info email-local-notice" role="note">
          Fila local: nenhuma conta ou caixa de e-mail está conectada nesta versão. Mensagens externas não chegam aqui e nada é enviado.
        </p>
        <div className="q-tabs" role="tablist" aria-label="Filtros da fila">
          {(Object.keys(VIEW_LABEL) as View[]).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'qt on' : 'qt'}
              onClick={() => changeView(v)}>
              {VIEW_LABEL[v]}{counts && <span className="email-count"> {v === 'recebidos' ? counts.recebidos : v === 'enviados' ? counts.enviados : counts.encerrados}</span>}
            </button>
          ))}
        </div>
        <div className="email-filters" role="group" aria-label="Filtros de leitura e tag">
          {view === 'recebidos' && (
            <div className="email-read" role="group" aria-label="Estado de leitura">
              {(Object.keys(READ_LABEL) as ReadFilter[]).map((r) => (
                <button key={r} aria-pressed={read === r} className={read === r ? 'email-pill on' : 'email-pill'} onClick={() => setRead(r)}>
                  {READ_LABEL[r]}{r === 'nao_lidos' && counts ? ` (${counts.naoLidos})` : ''}
                </button>
              ))}
            </div>
          )}
          <label className="email-tag-filter">
            <span className="muted small">Tag</span>
            <select value={tagId} onChange={(e) => setTagId(e.target.value)} aria-label="Filtrar por tag de e-mail">
              <option value="">Todas as tags</option>
              {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <button type="button" ref={searchToggleRef} className={`ghost email-search-toggle${q ? ' on' : ''}`}
            aria-expanded={searchOpen} aria-controls={searchOpen ? 'email-search-form' : undefined} onClick={toggleSearch}>
            <Icon name="search" size={15} /> Buscar
          </button>
        </div>
        {searchOpen && (
          <form id="email-search-form" className="email-search" role="search" aria-label="Buscar em Meus E-mails" onSubmit={applySearch}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); } }}>
            <label className="email-search-field">
              <span className="muted small">Buscar e-mails</span>
              <input ref={searchInputRef} type="search" value={searchText} autoComplete="off"
                placeholder="Digite o termo da busca"
                aria-describedby={searchError ? 'email-search-error' : 'email-search-hint'}
                onChange={(e) => { setSearchText(e.target.value); if (searchError) setSearchError(null); }} />
            </label>
            <button type="submit" className="primary">Buscar</button>
            {(searchText !== '' || q !== '') && <button type="button" className="ghost" onClick={clearSearch}>Limpar busca</button>}
            {searchError
              ? <p id="email-search-error" className="error email-search-msg" role="alert">{searchError}</p>
              : <p id="email-search-hint" className="muted small email-search-msg">
                {searchHint(me)}
              </p>}
          </form>
        )}
        {catalogError && (
          <p className="notice error" role="alert">{catalogError} <button className="ghost" onClick={loadCatalog}>Tentar de novo</button></p>
        )}
        {notice && <p className={`notice ${notice.kind === 'ok' ? 'ok' : 'error'}`} role="status">{notice.text}</p>}
        {loading && !data && <EmptyState tone="loading" compact title="Carregando e-mails…" />}
        {listError && (
          <div className="notice error" role="alert">
            <p>{listError}</p>
            <button className="ghost" onClick={loadQueue}>Tentar de novo</button>
          </div>
        )}
        {!loading && !listError && items.length === 0 && (
          <EmptyState icon="mail" compact title={emptyText(view, read, tagId !== '', q !== '')} />
        )}
        {items.length > 0 && (
          <ul className="email-items" aria-label={`${VIEW_LABEL[view]}: ${items.length} e-mails`}>
            {items.map((it) => (
              <li key={it.id}>
                <button className={`email-row${selectedId === it.id ? ' on' : ''}${!it.read && view === 'recebidos' ? ' unread' : ''}`}
                  aria-pressed={selectedId === it.id} onClick={() => setSelectedId(it.id)}>
                  <span className="email-subject">{!it.read && view === 'recebidos' && <span className="email-dot" aria-label="não lido" />}{it.subject}</span>
                  <span className="muted small">{it.counterpartAddress} · {fmt(it.occurredAt)}</span>
                  {it.tags.length > 0 && <span className="email-tags">{it.tags.map((t) => <span key={t.id} className="chip">{t.name}</span>)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {loading && data && <p className="muted small" role="status">Atualizando…</p>}
      </section>

      <section className="pnl email-detail" aria-label="E-mail selecionado">
        {!selectedId && (
          <EmptyState icon="mail" tone="idle" title="Nenhum e-mail selecionado">
            Escolha um e-mail na lista para ler o conteúdo e ver as ações disponíveis.
          </EmptyState>
        )}
        {selectedId && detailError && <p className="notice error" role="alert">{detailError}</p>}
        {selectedId && !detail && !detailError && <EmptyState tone="loading" compact title="Carregando e-mail…" />}
        {detail && (
          <article>
            <header className="email-detail-head">
              <h3>{detail.subject}</h3>
              <p className="muted small">
                {detail.direction === 'recebido' ? 'De' : 'Para'}: {detail.counterpartAddress} · {fmt(detail.occurredAt)}
              </p>
              {detail.state === 'encerrado' && detail.closeReason && (
                <p className="small">Encerrado em {detail.closedAt ? fmt(detail.closedAt) : '—'} · Motivo: {detail.closeReason.name}</p>
              )}
              {detail.tags.length > 0 && <p className="email-tags">{detail.tags.map((t) => <span key={t.id} className="chip">{t.name}</span>)}</p>}
            </header>
            <p className="email-body">{detail.body}</p>
            {detail.direction === 'recebido' && detail.state === 'aberto' && (
              <div className="row end email-actions">
                <button className="ghost" onClick={toggleRead}>{detail.read ? 'Marcar como não lido' : 'Marcar como lido'}</button>
                {showClose && (
                  <button className="primary" onClick={(e) => { closeTriggerRef.current = e.currentTarget; setClosing(true); }}>
                    Encerrar atendimento
                  </button>
                )}
              </div>
            )}
          </article>
        )}
      </section>

      {closing && detail && (
        <CloseDialog
          item={detail}
          reasons={reasons}
          tags={tags}
          onCancel={() => setClosing(false)}
          onDone={onClosed}
          triggerRef={closeTriggerRef}
          fallbackRef={listRef}
        />
      )}
    </div>
  );
}

function emptyText(view: View, read: ReadFilter, filteredByTag: boolean, searching: boolean): string {
  if (searching) return 'Nenhum e-mail encontrado para a busca nesta visão. Limpe a busca ou ajuste os filtros.';
  if (filteredByTag) return 'Nenhum e-mail com esta tag nesta visão.';
  if (view === 'recebidos' && read === 'nao_lidos') return 'Nenhum e-mail não lido.';
  if (view === 'recebidos' && read === 'lidos') return 'Nenhum e-mail lido.';
  if (view === 'recebidos') return 'Nenhum e-mail recebido nesta fila local.';
  if (view === 'enviados') return 'Nenhum e-mail enviado nesta fila local.';
  return 'Nenhum e-mail encerrado nesta fila local.';
}

const FOCUSABLE = 'select:not([disabled]), button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Diálogo modal: foco inicial dentro, Tab/Shift+Tab contidos, Escape fecha (sem envio em andamento) e foco volta ao acionador. */
function CloseDialog({ item, reasons, tags, onCancel, onDone, triggerRef, fallbackRef }: {
  item: DetailItem;
  reasons: Reason[];
  tags: Tag[];
  onCancel: () => void;
  onDone: (text: string) => void;
  triggerRef: { current: HTMLElement | null };
  fallbackRef: { current: HTMLElement | null };
}) {
  const [reasonId, setReasonId] = useState('');
  const [tagId, setTagId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLFormElement | null>(null);

  // Foco inicial: primeiro campo do diálogo.
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, []);

  // Escape e contenção de Tab no documento, para que o foco não escape mesmo se estiver fora do diálogo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!busy) { e.preventDefault(); onCancel(); }
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      if (e.shiftKey) {
        if (!inside || active === first) { e.preventDefault(); last.focus(); }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  // Ao fechar (cancelar ou encerrar), o foco volta ao acionador se ele ainda estiver na tela; caso contrário, à lista.
  useEffect(() => () => {
    const target = triggerRef.current?.isConnected ? triggerRef.current : fallbackRef.current;
    target?.focus();
  }, [triggerRef, fallbackRef]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reasonId) { setError('Escolha o motivo de encerramento.'); return; }
    if (!tagId) { setError('Escolha a tag do e-mail.'); return; }
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/api/email/items/${item.id}/close`, { reasonId, tagId, version: item.version });
      onDone('E-mail encerrado. Ele está em Encerrados.');
    } catch (err) {
      setError(errorText(err, 'Não foi possível encerrar o e-mail.'));
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop email-backdrop" role="presentation">
      <form ref={dialogRef} className="modal email-close" role="dialog" aria-modal="true" aria-labelledby="email-close-title" onSubmit={submit}>
        <h3 id="email-close-title">Encerrar e-mail</h3>
        <p className="muted small">{item.subject}</p>
        <label>
          <span>Motivo de encerramento</span>
          <select value={reasonId} onChange={(e) => setReasonId(e.target.value)} required>
            <option value="">Selecione</option>
            {reasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label>
          <span>Tag do e-mail</span>
          <select value={tagId} onChange={(e) => setTagId(e.target.value)} required>
            <option value="">Selecione</option>
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Encerrando…' : 'Encerrar'}</button>
        </div>
      </form>
    </div>
  );
}
