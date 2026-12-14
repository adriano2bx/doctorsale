import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, can, type Me } from './api';

type QuoteCategory = {
  id: string; name: string; title: string; presentationMessage: string; titleStyle: 'solid' | 'gradient';
  titleBackgroundStart: string; titleBackgroundEnd: string; titleColor: string; totalBandColor: string;
  actionColor: string; validityDays: number; isDefault: boolean; active: boolean;
};
type RequisitionCategory = {
  id: string; name: string; flowDefinitionId: string | null; flowName: string | null; flowActive: boolean | null;
  quoteDesignCategoryId: string; quoteDesignName: string; isDefault: boolean; active: boolean;
};
type Funnel = { id: string; name: string; active: boolean };
interface Data { categories: RequisitionCategory[]; quoteCategories: QuoteCategory[]; funnels: Funnel[] }

const blankQuote = (): Omit<QuoteCategory, 'id' | 'isDefault' | 'active'> => ({
  name: '', title: '', presentationMessage: '', titleStyle: 'solid', titleBackgroundStart: '#17324D',
  titleBackgroundEnd: '#2B5876', titleColor: '#FFFFFF', totalBandColor: '#17324D', actionColor: '#176B5B', validityDays: 7,
});

export function RequisitionSettings({ me }: { me: Me }) {
  const manage = can(me, 'flow.config.manage');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [flowId, setFlowId] = useState('');
  const [quoteId, setQuoteId] = useState('');
  const [quoteIdEditing, setQuoteIdEditing] = useState('');
  const [quote, setQuote] = useState(blankQuote());

  const load = async () => {
    setLoading(true); setError('');
    try {
      const result = await api<Data>('GET', '/api/settings/requisition-categories');
      setData(result);
      if (!categoryId) {
        const standard = result.categories.find((item) => item.isDefault) ?? result.categories[0];
        if (standard) {
          setCategoryId(standard.id); setCategoryName(standard.name);
          setFlowId(standard.flowDefinitionId ?? ''); setQuoteId(standard.quoteDesignCategoryId);
        }
      } else {
        const selected = result.categories.find((item) => item.id === categoryId);
        if (selected) {
          setCategoryName(selected.name); setFlowId(selected.flowDefinitionId ?? ''); setQuoteId(selected.quoteDesignCategoryId);
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar as categorias.');
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const editCategory = (item: RequisitionCategory) => {
    setCategoryId(item.id); setCategoryName(item.name); setFlowId(item.flowDefinitionId ?? ''); setQuoteId(item.quoteDesignCategoryId);
    setNotice('');
  };

  const saveCategory = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (categoryId) await api('PATCH', `/api/settings/requisition-categories/${categoryId}`, {
        flowDefinitionId: flowId || null, quoteDesignCategoryId: quoteId,
      });
      else {
        const created = await api<{ id: string }>('POST', '/api/settings/requisition-categories', {
          name: categoryName, flowDefinitionId: flowId || null, quoteDesignCategoryId: quoteId,
        });
        setCategoryId(created.id);
      }
      setNotice('Categoria de requisição salva.'); await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Não foi possível salvar a categoria.'); }
    finally { setBusy(false); }
  };

  const startNewCategory = () => { setCategoryId(''); setCategoryName(''); setFlowId(''); setQuoteId(data?.quoteCategories.find((q) => q.isDefault)?.id ?? ''); setNotice(''); };

  const editQuote = (item: QuoteCategory) => {
    setQuoteIdEditing(item.id);
    setQuote({ name: item.name, title: item.title, presentationMessage: item.presentationMessage, titleStyle: item.titleStyle,
      titleBackgroundStart: item.titleBackgroundStart, titleBackgroundEnd: item.titleBackgroundEnd,
      titleColor: item.titleColor, totalBandColor: item.totalBandColor, actionColor: item.actionColor, validityDays: item.validityDays });
  };

  const saveQuote = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (quoteIdEditing) await api('PATCH', `/api/settings/quote-design-categories/${quoteIdEditing}`, quote);
      else await api('POST', '/api/settings/quote-design-categories', quote);
      setNotice('Design de orçamento salvo.');
      setQuoteIdEditing(''); setQuote(blankQuote()); await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Não foi possível salvar o design.'); }
    finally { setBusy(false); }
  };

  if (!data && loading) return <section className="card"><h2>Requisição e Orçamento</h2><p className="muted">Carregando configurações…</p></section>;
  if (!data) return <section className="card"><h2>Requisição e Orçamento</h2>{error && <p className="notice error" role="alert">{error}<button type="button" className="ghost" onClick={() => void load()}>Tentar novamente</button></p>}</section>;

  return <div className="acc">
    <header className="acc-head"><div><h2>Requisição e Orçamento</h2><p className="muted small">Cada categoria liga um funil de oportunidade a um design de orçamento. Alterações valem para novas requisições.</p></div></header>
    {error && <p className="notice error" role="alert">{error}</p>}{notice && <p className="notice ok" role="status">{notice}</p>}
    <section className="card"><h3>Categorias de requisição</h3>
      <div className="provider-list">{data.categories.map((item) => <div className="row" key={item.id}>
        <span style={{ flex: 1 }}><strong>{item.name}</strong>{item.isDefault && <span className="badge">Padrão</span>}{!item.active && <span className="badge warn">Inativa</span>}
          <span className="muted small" style={{ display: 'block' }}>Funil: {item.flowName ?? 'não configurado'} · Orçamento: {item.quoteDesignName}</span></span>
        {manage && <button type="button" onClick={() => editCategory(item)}>Configurar</button>}
      </div>)}</div>
      {manage && <form className="card" onSubmit={saveCategory}>
        <h3>{categoryId ? `Configurar ${categoryName}` : 'Nova categoria'}</h3>
        {!categoryId && <label>Nome<input required minLength={3} maxLength={80} value={categoryName} onChange={(e) => setCategoryName(e.target.value)} /></label>}
        <div className="settings-grid">
          <label>Funil de oportunidade<select value={flowId} onChange={(e) => setFlowId(e.target.value)}>
            <option value="">Não configurado</option>{data.funnels.map((f) => <option key={f.id} value={f.id}>{f.name}{f.active ? '' : ' · inativo'}</option>)}
          </select></label>
          <label>Categoria do orçamento<select required value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
            <option value="">Selecione</option>{data.quoteCategories.filter((q) => q.active).map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
          </select></label>
        </div>
        <p className="muted small">O funil precisa ser criado e ativado em Flows. Sem funil associado, a categoria não pode iniciar uma oportunidade.</p>
        <button className="primary" disabled={busy || !quoteId || (!categoryId && categoryName.trim().length < 3)}>{busy ? 'Salvando…' : 'Salvar categoria'}</button>
        {categoryId && <button type="button" className="ghost" disabled={busy} onClick={startNewCategory}>Nova categoria</button>}
      </form>}
    </section>

    <section className="card"><h3>Designs de orçamento</h3>
      <p className="muted small">Configure título, apresentação, cores e validade por categoria. O envio do orçamento ainda depende dos gates do módulo.</p>
      <div className="provider-list">{data.quoteCategories.map((item) => <div className="row" key={item.id}>
        <span style={{ flex: 1 }}><strong>{item.name}</strong>{item.isDefault && <span className="badge">Padrão</span>}{!item.active && <span className="badge warn">Inativa</span>}
          <span className="muted small" style={{ display: 'block' }}>{item.title} · validade {item.validityDays} dias</span></span>
        {manage && <button type="button" onClick={() => editQuote(item)}>Editar design</button>}
      </div>)}</div>
      {manage && <form className="card" onSubmit={saveQuote}>
        <h3>{quoteIdEditing ? 'Editar design' : 'Novo design'}</h3>
        <div className="settings-grid">
          <label>Nome<input required minLength={3} maxLength={80} value={quote.name} onChange={(e) => setQuote({ ...quote, name: e.target.value })} disabled={data.quoteCategories.find((q) => q.id === quoteIdEditing)?.isDefault} /></label>
          <label>Título<input required maxLength={120} value={quote.title} onChange={(e) => setQuote({ ...quote, title: e.target.value })} /></label>
          <label>Estilo do título<select value={quote.titleStyle} onChange={(e) => setQuote({ ...quote, titleStyle: e.target.value as QuoteCategory['titleStyle'] })}><option value="solid">Cor sólida</option><option value="gradient">Degradê</option></select></label>
          <label>Validade (dias)<input type="number" min={1} max={365} required value={quote.validityDays} onChange={(e) => setQuote({ ...quote, validityDays: Number(e.target.value) })} /></label>
          <label>Apresentação<textarea maxLength={1000} value={quote.presentationMessage} onChange={(e) => setQuote({ ...quote, presentationMessage: e.target.value })} /></label>
          <label>Fundo inicial<input type="color" value={quote.titleBackgroundStart} onChange={(e) => setQuote({ ...quote, titleBackgroundStart: e.target.value })} /></label>
          <label>Fundo final<input type="color" value={quote.titleBackgroundEnd} onChange={(e) => setQuote({ ...quote, titleBackgroundEnd: e.target.value })} /></label>
          <label>Cor do título<input type="color" value={quote.titleColor} onChange={(e) => setQuote({ ...quote, titleColor: e.target.value })} /></label>
          <label>Faixa do total<input type="color" value={quote.totalBandColor} onChange={(e) => setQuote({ ...quote, totalBandColor: e.target.value })} /></label>
          <label>Botão de ação<input type="color" value={quote.actionColor} onChange={(e) => setQuote({ ...quote, actionColor: e.target.value })} /></label>
        </div>
        <button className="primary" disabled={busy || quote.name.trim().length < 3 || !quote.title.trim()}>{busy ? 'Salvando…' : 'Salvar design'}</button>
        {quoteIdEditing && <button type="button" className="ghost" disabled={busy} onClick={() => { setQuoteIdEditing(''); setQuote(blankQuote()); }}>Novo design</button>}
      </form>}
    </section>
  </div>;
}
