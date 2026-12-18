import React, { useState, useEffect, useRef } from 'react';
import { authFetch } from './api';
import { EmptyState, Icon, type IconName } from './shell';

interface Product {
  id: string;
  type: 'product' | 'service';
  name: string;
  sku?: string;
  description?: string;
  categoryId: string;
  familyId: string;
  defaultValueCents?: number;
  costCents?: number | null;
  grossMarginCents?: number | null;
  grossMarginPercent?: number | null;
  stockUnits?: number | null;
  capacityUnits?: number | null;
  /** Saldo/capacidade informados. Falso = "não informado", nunca zero conhecido (PRD-07). */
  stockInitialized?: boolean;
  /** Limite do item; null herda o padrão da organização. */
  stockLowThreshold?: number | null;
  stockLowThresholdEffective?: number;
  stockLow?: boolean;
  fileCounts?: { photo: number; video: number; manual: number; presentation: number };
  active: boolean;
  createdAt: string;
  everUsed?: boolean;
}

/** Configuração organizacional de estoque e vagas (PRD-07, REC §8.7). */
interface StockSettingsView { useProductStock: boolean; useServiceCapacity: boolean; defaultLowThreshold: number }

type ProductFileType = 'photo' | 'video' | 'manual' | 'presentation';
interface ProductFile { id: string; name: string; mimeType: string; sizeBytes: number; fileType: ProductFileType; createdAt: string }

const PRODUCT_FILE_TYPE_LABELS: Record<ProductFileType, string> = {
  photo: 'Foto', video: 'Vídeo', manual: 'Manual técnico', presentation: 'Apresentação comercial',
};

interface Category {
  id: string;
  name: string;
  description?: string;
  active: boolean;
  createdAt: string;
}

interface Family {
  id: string;
  categoryId: string;
  name: string;
  description?: string;
  active: boolean;
  createdAt: string;
}

interface PaymentRule {
  id: string;
  categoryId?: string | null;
  name: string;
  method: string;
  minValueCents: number;
  maxValueCents: number;
  parcelsMin: number;
  parcelsMax: number;
  parcelMinValueCents: number;
  ratePercent: number;
  monthlyInterestPercent: number;
  methodDiscountPercent?: number;
  interestFreeParcelsMax?: number;
  isDefault: boolean;
  active: boolean;
  createdAt: string;
}

interface DiscountPolicy {
  id: string;
  name: string;
  description?: string;
  priority: number;
  criteria: 'value_range' | 'category' | 'family';
  discountType: 'fixed_cents' | 'percent';
  discountAmount: number;
  applyRule: 'max_only' | 'sum';
  active: boolean;
}

interface UserContext {
  permissions: string[];
}

interface CrossSelling {
  id: string;
  targetProductId: string;
  displayOrder: number;
  product: {
    id: string;
    type: 'product' | 'service';
    name: string;
    sku?: string;
    description?: string;
    defaultValueCents?: number;
    active: boolean;
  };
}

type Tab = 'products' | 'services' | 'categories' | 'payment' | 'discount' | 'simulator';
// Abas com os ícones do shell (mesmo conjunto do menu lateral), sem emojis.
const PRD_TAB_LABEL: Record<Tab, string> = { products: 'Produtos', services: 'Serviços', categories: 'Categorias', payment: 'Pagamento', discount: 'Descontos', simulator: 'Simulador' };
const PRD_TAB_ICON: Record<Tab, IconName> = { products: 'box', services: 'tool', categories: 'folder', payment: 'card', discount: 'tag', simulator: 'calc' };

const SKU_PATTERN = /^[A-Z0-9_.-]{1,50}$/;

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo modal: foco inicial, Tab preso dentro do diálogo, Escape fecha e devolve o foco ao gatilho.
 * Irmãos do diálogo dentro da raiz da tela recebem `inert` enquanto ele estiver aberto.
 */
function useModalDialog(
  open: boolean,
  dialogRef: { current: HTMLElement | null },
  rootRef: { current: HTMLElement | null },
  onClose: () => void,
  initialFocus: () => HTMLElement | null,
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const root = rootRef.current;
    const inerted = root ? Array.from(root.children).filter(el => !el.contains(dialog)) : [];
    inerted.forEach(el => el.setAttribute('inert', ''));
    const previous = document.activeElement as HTMLElement | null;
    (initialFocus() ?? dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      inerted.forEach(el => el.removeAttribute('inert'));
      previous?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

export default function Products({ settingsOnly = false }: { settingsOnly?: boolean } = {}) {
  const [tab, setTab] = useState<Tab>(settingsOnly ? 'payment' : 'products');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [paymentRules, setPaymentRules] = useState<PaymentRule[]>([]);
  const [discountPolicies, setDiscountPolicies] = useState<DiscountPolicy[]>([]);
  const [userContext, setUserContext] = useState<UserContext>({ permissions: [] });
  const [stockSettings, setStockSettings] = useState<StockSettingsView | null>(null);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedFamily, setSelectedFamily] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<{ file: File; csv: string; count: number } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [showProductForm, setShowProductForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [showFamilyForm, setShowFamilyForm] = useState(false);
  const [showPaymentRuleForm, setShowPaymentRuleForm] = useState(false);
  const [showDiscountPolicyForm, setShowDiscountPolicyForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingFamilyId, setEditingFamilyId] = useState<string | null>(null);
  const [editingPaymentRuleId, setEditingPaymentRuleId] = useState<string | null>(null);
  const [editingDiscountPolicyId, setEditingDiscountPolicyId] = useState<string | null>(null);

  const [newProduct, setNewProduct] = useState({
    categoryId: '',
    familyId: '',
    name: '',
    sku: '',
    description: '',
    defaultValueCents: 0,
    costCents: null as number | null,
    /** null = saldo não informado (não é zero) */
    stockUnits: null as number | null,
    /** null = herda o padrão da organização */
    stockLowThreshold: null as number | null,
    capacityUnits: null as number | null,
    capacityInformed: false,
  });

  const [newCategory, setNewCategory] = useState({ name: '', description: '' });
  const [newFamily, setNewFamily] = useState({ name: '', description: '', categoryId: '' });
  const [newPaymentRule, setNewPaymentRule] = useState({
    name: '',
    method: 'credit_card',
    categoryId: '',
    active: true,
    minValueCents: 0,
    maxValueCents: 1000000,
    parcelsMin: 1,
    parcelsMax: 12,
    parcelMinValueCents: 10000,
    ratePercent: 0,
    monthlyInterestPercent: 0,
    methodDiscountPercent: 0,
    interestFreeParcelsMax: 0,
  });
  const [newDiscountPolicy, setNewDiscountPolicy] = useState({
    name: '',
    description: '',
    criteria: 'value_range' as 'value_range' | 'category' | 'family',
    discountType: 'percent' as 'fixed_cents' | 'percent',
    discountAmount: 0,
  });

  // Valor total começa em branco: nenhum valor de exemplo é presumido.
  const [simulatorInput, setSimulatorInput] = useState({
    totalCents: null as number | null,
    categoryId: '',
    familyId: '',
  });
  const [simulatorResult, setSimulatorResult] = useState<any>(null);
  const [simulatorLoading, setSimulatorLoading] = useState(false);
  const [simulatorError, setSimulatorError] = useState('');

  // Cross-selling state
  const [crossSellingList, setCrossSellingList] = useState<CrossSelling[]>([]);
  const [crossSellSearch, setCrossSellSearch] = useState('');
  const [crossSellCandidates, setCrossSellCandidates] = useState<Product[]>([]);
  const [crossSellLoading, setCrossSellLoading] = useState(false);
  const [crossSellError, setCrossSellError] = useState('');
  const [crossSellSearchLoading, setCrossSellSearchLoading] = useState(false);
  const [crossSellSearchError, setCrossSellSearchError] = useState('');
  const crossSellSearchSequence = useRef(0);
  const [productFiles, setProductFiles] = useState<ProductFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [previewFile, setPreviewFile] = useState<{ id: string; url: string; mimeType: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // PRD-03 foto no cadastro novo: a foto escolhida fica só no navegador até o produto ter ID; o upload usa o endpoint de arquivos existente.
  const [createPhoto, setCreatePhoto] = useState<{ file: File; url: string } | null>(null);
  const [photoError, setPhotoError] = useState('');
  // Produto já criado cujo upload da foto falhou: mantém o cadastro aberto para retry sem novo POST.
  const [photoRetry, setPhotoRetry] = useState<{ productId: string; file: File; url: string; message: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const createPhotoInputRef = useRef<HTMLInputElement | null>(null);

  function hasPermission(perm: string): boolean {
    return userContext.permissions.includes(perm);
  }

  async function exportCatalog() {
    if (!hasPermission('products.export')) {
      setError('Sem permissão para exportar o catálogo');
      return;
    }
    setExporting(true);
    setError('');
    try {
      const params = new URLSearchParams({ type: tab === 'products' ? 'product' : 'service' });
      if (search.trim()) params.set('search', search.trim());
      if (selectedCategory) params.set('categoryId', selectedCategory);
      if (selectedFamily) params.set('familyId', selectedFamily);
      if (selectedStatus !== 'all') params.set('status', selectedStatus);
      const res = await authFetch(`/api/products/export.csv?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message || 'Falha ao exportar o catálogo');
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `doctorsale-${tab === 'products' ? 'produtos' : 'servicos'}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setSuccess('Catálogo exportado. Campos sensíveis só são incluídos com permissão específica.');
    } catch (err: any) {
      setError(err?.message || 'Falha ao exportar o catálogo');
    } finally {
      setExporting(false);
    }
  }

  function downloadImportTemplate() {
    const csv = '\uFEFFTipo,SKU,Nome,Descrição,Categoria,Família,Valor padrão (centavos)\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'doctorsale-modelo-importacao.csv';
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function previewImport(file?: File) {
    if (!file) return;
    setError(''); setSuccess(''); setImportPreview(null);
    if (file.size > 1024 * 1024) { setError('O arquivo CSV deve ter até 1 MiB.'); return; }
    setImporting(true);
    try {
      const csv = await file.text();
      const res = await authFetch('/api/products/import.csv?preview=true', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error?.message || 'Não foi possível validar o CSV');
      setImportPreview({ file, csv, count: data.count });
    } catch (err: any) {
      setError(err?.message || 'Não foi possível validar o CSV');
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  }

  async function commitImport() {
    if (!importPreview) return;
    setImporting(true); setError(''); setSuccess('');
    try {
      const res = await authFetch('/api/products/import.csv', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv: importPreview.csv }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error?.message || 'Não foi possível importar o catálogo');
      setSuccess(`${data.count} ${data.count === 1 ? 'item importado' : 'itens importados'}. Estoque e custo não foram alterados.`);
      setImportPreview(null);
      await loadAllData();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível importar o catálogo');
    } finally { setImporting(false); }
  }

  async function postProductFile(productId: string, file: File) {
    const res = await authFetch(`/api/products/${productId}/files`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }, body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || 'Falha ao anexar arquivo');
  }

  function discardCreatePhoto() {
    if (createPhoto) URL.revokeObjectURL(createPhoto.url);
    setCreatePhoto(null);
    setPhotoError('');
  }

  function discardPhotoRetry() {
    if (photoRetry) URL.revokeObjectURL(photoRetry.url);
    setPhotoRetry(null);
  }

  /** Valida tipo e tamanho no navegador antes do cadastro; o servidor continua validando conteúdo e limite no envio. */
  function handleCreatePhotoChange(file: File | undefined, input: HTMLInputElement) {
    if (!file) return;
    input.value = '';
    const typeOk = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
    // Escolha inválida descarta a seleção anterior: a prévia sempre mostra o arquivo que será enviado.
    if (!typeOk) { discardCreatePhoto(); setPhotoError('Use uma foto PNG, JPEG ou WebP.'); return; }
    if (file.size > 20 * 1024 * 1024) { discardCreatePhoto(); setPhotoError('A foto deve ter até 20 MiB.'); return; }
    discardCreatePhoto();
    setCreatePhoto({ file, url: URL.createObjectURL(file) });
  }

  function continueWithoutPhoto() {
    discardPhotoRetry();
    setSuccess('Produto criado sem foto. Anexe a foto pela edição do item.');
  }

  /** Reenvia somente a foto do produto já criado: nunca cria outro cadastro. */
  async function retryPhotoUpload() {
    if (!photoRetry) return;
    setPhotoBusy(true);
    try {
      await postProductFile(photoRetry.productId, photoRetry.file);
      discardPhotoRetry();
      setSuccess('Foto enviada ao produto');
      await loadProductFiles(photoRetry.productId);
    } catch (err: any) {
      setPhotoRetry(prev => prev ? { ...prev, message: err.message || 'Falha ao anexar arquivo' } : prev);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function loadProductFiles(productId: string) {
    setFilesLoading(true); setFilesError('');
    try {
      const res = await authFetch(`/api/products/${productId}/files`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || 'Falha ao listar arquivos');
      setProductFiles(data.items || []);
    } catch (err: any) { setFilesError(err.message || 'Falha ao listar arquivos'); }
    finally { setFilesLoading(false); }
  }

  async function uploadProductFile(file?: File) {
    if (!file || !editingProductId) return;
    setFileBusy(true); setFilesError('');
    try {
      await postProductFile(editingProductId, file);
      await loadProductFiles(editingProductId);
    } catch (err: any) { setFilesError(err.message || 'Falha ao anexar arquivo'); }
    finally { setFileBusy(false); if (fileInputRef.current) fileInputRef.current.value = ''; }
  }

  async function removeProductFile(file: ProductFile) {
    setFileBusy(true); setFilesError('');
    try {
      const res = await authFetch(`/api/products/files/${file.id}`, { method: 'DELETE' });
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error?.message || 'Falha ao remover arquivo'); }
      if (previewFile?.id === file.id) { URL.revokeObjectURL(previewFile.url); setPreviewFile(null); }
      if (editingProductId) await loadProductFiles(editingProductId);
    } catch (err: any) { setFilesError(err.message || 'Falha ao remover arquivo'); }
    finally { setFileBusy(false); }
  }

  async function previewProductFile(file: ProductFile) {
    setFilesError('');
    try {
      const res = await authFetch(`/api/products/files/${file.id}/content`);
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error?.message || 'Falha ao abrir arquivo'); }
      const url = URL.createObjectURL(await res.blob());
      if (previewFile?.url.startsWith('blob:')) URL.revokeObjectURL(previewFile.url);
      setPreviewFile({ id: file.id, url, mimeType: file.mimeType, name: file.name });
    } catch (err: any) { setFilesError(err.message || 'Falha ao abrir arquivo'); }
  }

  async function downloadProductFile(file: ProductFile) {
    setFilesError('');
    try {
      const res = await authFetch(`/api/products/files/${file.id}/content`);
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.error?.message || 'Falha ao baixar arquivo'); }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a'); link.href = url; link.download = file.name; link.click();
      URL.revokeObjectURL(url);
    } catch (err: any) { setFilesError(err.message || 'Falha ao baixar arquivo'); }
  }

  useEffect(() => {
    if (showProductForm && editingProductId && hasPermission('products.files.manage')) void loadProductFiles(editingProductId);
    else { setProductFiles([]); setFilesError(''); if (previewFile) URL.revokeObjectURL(previewFile.url); setPreviewFile(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProductForm, editingProductId, userContext.permissions]);

  async function loadCrossSellingList(productId: string) {
    setCrossSellLoading(true);
    setCrossSellError('');
    try {
      const res = await authFetch(`/api/products/${productId}/cross-selling`);
      if (res.status === 401 || res.status === 403) {
        setCrossSellError('Sem permissão para acessar sugestões de cross-selling');
        setCrossSellingList([]);
        return;
      } else if (res.ok) {
        const data = await res.json();
        setCrossSellingList(data.items || []);
      } else {
        setCrossSellError('Falha ao carregar as sugestões vinculadas');
      }
    } catch {
      setCrossSellError('Erro ao carregar as sugestões vinculadas');
    } finally {
      setCrossSellLoading(false);
    }
  }

  async function searchCrossSellCandidates(query: string, productId: string) {
    const sequence = ++crossSellSearchSequence.current;
    if (query.length < 1) {
      setCrossSellCandidates([]);
      setCrossSellSearchError('');
      setCrossSellSearchLoading(false);
      return;
    }
    setCrossSellSearchLoading(true);
    setCrossSellSearchError('');
    try {
      const res = await authFetch(`/api/products?search=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error('Falha ao pesquisar itens');
      const data = await res.json();
      if (sequence !== crossSellSearchSequence.current) return;
      const linkedIds = new Set(crossSellingList.map(item => item.targetProductId));
      const candidates = (data.items || []).filter((p: Product) => p.id !== productId && p.active && !linkedIds.has(p.id));
      setCrossSellCandidates(candidates);
    } catch {
      if (sequence === crossSellSearchSequence.current) {
        setCrossSellCandidates([]);
        setCrossSellSearchError('Não foi possível pesquisar itens. Tente novamente.');
      }
    } finally {
      if (sequence === crossSellSearchSequence.current) setCrossSellSearchLoading(false);
    }
  }

  async function addCrossSellingLink(sourceProductId: string, targetProductId: string) {
    setCrossSellLoading(true);
    setCrossSellError('');
    try {
      const res = await authFetch(`/api/products/${sourceProductId}/cross-selling`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetProductId, displayOrder: crossSellingList.length + 1 })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao adicionar cross-selling');
      }
      setCrossSellSearch('');
      setCrossSellCandidates([]);
      await loadCrossSellingList(sourceProductId);
    } catch (err: any) {
      setCrossSellError(err.message || 'Erro ao adicionar cross-selling');
    }
    setCrossSellLoading(false);
  }

  async function removeCrossSellingLink(crossSellingId: string, sourceProductId: string) {
    setCrossSellLoading(true);
    setCrossSellError('');
    try {
      const res = await authFetch(`/api/products/cross-selling/${crossSellingId}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Falha ao remover cross-selling');
      await loadCrossSellingList(sourceProductId);
    } catch (err: any) {
      setCrossSellError(err.message || 'Erro ao remover cross-selling');
    }
    setCrossSellLoading(false);
  }

  async function updateCrossSellingOrder(crossSellingId: string, displayOrder: number, sourceProductId: string) {
    setCrossSellLoading(true);
    setCrossSellError('');
    try {
      const res = await authFetch(`/api/products/cross-selling/${crossSellingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayOrder })
      });
      if (!res.ok) throw new Error('Falha ao atualizar ordem');
      await loadCrossSellingList(sourceProductId);
    } catch (err: any) {
      setCrossSellError(err.message || 'Erro ao atualizar ordem');
    }
    setCrossSellLoading(false);
  }

  function clearCrossSellingState() {
    crossSellSearchSequence.current += 1;
    setCrossSellingList([]);
    setCrossSellSearch('');
    setCrossSellCandidates([]);
    setCrossSellError('');
    setCrossSellSearchError('');
    setCrossSellSearchLoading(false);
  }

  useEffect(() => {
    loadAllData();
    loadUserContext();
    if (!settingsOnly) void loadStockSettings();
  }, []);

  async function loadStockSettings() {
    try {
      const res = await authFetch('/api/products/stock-settings');
      if (res.ok) setStockSettings(await res.json());
    } catch { /* sem configuração carregada: a lista não mostra colunas de estoque */ }
  }

  async function loadUserContext() {
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = await res.json();
        setUserContext({ permissions: data.permissions || [] });
      }
    } catch (err) {
      console.error('Failed to load user context:', err);
    }
  }

  async function loadAllData() {
    setLoading(true);
    setError('');
    const errors: string[] = [];

    if (settingsOnly) {
      try {
        const [rulesRes, categoriesRes] = await Promise.all([
          authFetch('/api/products/payment-rules'),
          authFetch('/api/products/payment-rule-categories'),
        ]);
        if (rulesRes.ok) setPaymentRules((await rulesRes.json()).items || []);
        else errors.push(rulesRes.status === 403 ? 'Sem permissão para gerenciar regras de pagamento' : 'Falha ao carregar regras de pagamento');
        if (categoriesRes.ok) setCategories((await categoriesRes.json()).items || []);
        else errors.push(categoriesRes.status === 403 ? 'Sem permissão para listar categorias' : 'Falha ao carregar categorias');
        if (errors.length) setError(errors.join('; '));
      } catch {
        setError('Erro de conexão ao carregar regras de pagamento');
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const [productsRes, categoriesRes, familiesRes, rulesRes, discountRes] = await Promise.all([
        authFetch('/api/products'),
        authFetch('/api/products/categories'),
        authFetch('/api/products/families'),
        authFetch('/api/products/payment-rules'),
        authFetch('/api/products/discount-policies'),
      ]);

      if (productsRes.status === 401) {
        errors.push('Autenticação necessária para acessar produtos');
      } else if (productsRes.status === 403) {
        errors.push('Sem permissão para visualizar produtos');
      } else if (!productsRes.ok) {
        errors.push('Falha ao carregar produtos');
      } else {
        setProducts(await productsRes.json().then(r => r.items || []));
      }

      if (categoriesRes.status === 403) {
        errors.push('Sem permissão para visualizar categorias');
      } else if (!categoriesRes.ok && categoriesRes.status !== 401) {
        errors.push('Falha ao carregar categorias');
      } else if (categoriesRes.ok) {
        setCategories(await categoriesRes.json().then(r => r.items || []));
      }

      if (familiesRes.status === 403) {
        errors.push('Sem permissão para visualizar famílias');
      } else if (!familiesRes.ok && familiesRes.status !== 401) {
        errors.push('Falha ao carregar famílias');
      } else if (familiesRes.ok) {
        setFamilies(await familiesRes.json().then(r => r.items || []));
      }

      if (rulesRes.status === 403) {
        errors.push('Sem permissão para visualizar regras de pagamento');
      } else if (!rulesRes.ok && rulesRes.status !== 401) {
        errors.push('Falha ao carregar regras de pagamento');
      } else if (rulesRes.ok) {
        setPaymentRules(await rulesRes.json().then(r => r.items || []));
      }

      if (discountRes.status === 403) {
        errors.push('Sem permissão para visualizar políticas de desconto');
      } else if (!discountRes.ok && discountRes.status !== 401) {
        errors.push('Falha ao carregar políticas de desconto');
      } else if (discountRes.ok) {
        setDiscountPolicies(await discountRes.json().then(r => r.items || []));
      }

      if (errors.length > 0) {
        setError(errors.join('; '));
      }
    } catch (err: any) {
      setError('Erro de conexão ao carregar dados');
      console.error(err);
    }
    setLoading(false);
  }

  async function handleCreateOrUpdateProduct() {
    setProductSaveError('');
    if (!hasPermission(editingProductId ? 'products.edit' : 'products.create')) {
      setProductSaveError('Sem permissão para esta ação');
      return;
    }
    const errs = validateProductForm();
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) {
      // Foco no primeiro campo com erro, depois que o formulário repintar com as mensagens
      setTimeout(() => productDialogRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setLoading(true);
    setSuccess('');
    setError('');
    try {
      const method = editingProductId ? 'PUT' : 'POST';
      const url = editingProductId ? `/api/products/${editingProductId}` : '/api/products';
      const body: any = {
        type: tab === 'services' ? 'service' : 'product',
        sku: newProduct.sku.trim(),
        name: newProduct.name.trim(),
        description: newProduct.description,
        defaultValueCents: Math.round(Number(newProduct.defaultValueCents) || 0),
        categoryId: newProduct.categoryId,
        familyId: newProduct.familyId,
      };
      if (hasPermission('products.cost.view')) body.costCents = newProduct.costCents;
      // Campos ocultos ficam fora do payload para preservar a posição e o limite armazenados.
      // F-02/F-03: campo em branco não é enviado (não informado). Só valor explícito inicializa; "Ilimitado" envia null.
      if (canEditItemStock && tab === 'products') {
        if (newProduct.stockUnits !== null) body.stockUnits = newProduct.stockUnits;
        body.stockLowThreshold = newProduct.stockLowThreshold;
      }
      if (canEditItemStock && tab === 'services') {
        if (newProduct.capacityInformed) body.capacityUnits = newProduct.capacityUnits;
        body.stockLowThreshold = newProduct.stockLowThreshold;
      }

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data.error?.code === 'duplicate_sku') {
          // Recuperável: mantém o cadastro aberto, mostra a mensagem no campo SKU e devolve o foco a ele
          setFormErrors({ sku: 'Este SKU já existe nesta organização. Informe outro.' });
          setLoading(false);
          skuRef.current?.focus();
          return;
        }
        throw new Error(data.error?.message || 'Falha na operação');
      }
      const savedItem = method === 'POST' ? await res.json().catch(() => ({})) : null;
      const photo = !editingProductId ? createPhoto : null;
      if (photo) {
        // A foto só é enviada depois que o POST devolve o ID do produto criado.
        const newId: string | undefined = savedItem?.id;
        if (!newId) {
          discardCreatePhoto();
          setShowProductForm(false);
          setEditingProductId(null);
          resetProductForm();
          setSuccess('Produto criado sem foto: a resposta não trouxe o identificador. Confira a lista antes de cadastrar de novo.');
          await loadAllData();
          setLoading(false);
          return;
        }
        try {
          await postProductFile(newId, photo.file);
        } catch (uploadErr: any) {
          // Produto salvo: mantém o cadastro aberto em modo edição, com retry da foto e sem novo POST.
          setCreatePhoto(null);
          setPhotoRetry({ productId: newId, file: photo.file, url: photo.url, message: uploadErr.message || 'Falha ao anexar arquivo' });
          setEditingProductId(newId);
          setFormErrors({});
          setSuccess('Produto criado');
          await loadAllData();
          setLoading(false);
          return;
        }
        URL.revokeObjectURL(photo.url);
        setCreatePhoto(null);
        setPhotoError('');
      }
      const pendingPhotoNotice = photoRetry ? '. A foto pendente não foi enviada.' : '';
      if (photoRetry) discardPhotoRetry();
      setSuccess((editingProductId ? 'Produto atualizado' : 'Produto criado') + pendingPhotoNotice);
      setShowProductForm(false);
      setEditingProductId(null);
      setFormErrors({});
      resetProductForm();
      await loadAllData();
    } catch (err: any) {
      setProductSaveError(err.message || 'Falha ao salvar produto');
    }
    setLoading(false);
  }

  /** Validação local antes da chamada (PRD-03: SKU obrigatório só para produto; nome e categoria obrigatórios; família exigida pela API). */
  function validateProductForm(): Record<string, string> {
    const errs: Record<string, string> = {};
    const sku = newProduct.sku.trim();
    // PRD-03: SKU obrigatório para produto; para serviço é opcional, mas se preenchido segue o mesmo formato.
    if (!sku && tab === 'products') errs.sku = 'Informe o SKU do produto.';
    else if (sku && !SKU_PATTERN.test(sku)) errs.sku = 'Use até 50 letras maiúsculas, números, hífen, underline ou ponto (ex.: PROD-001).';
    if (!newProduct.name.trim()) errs.name = 'Informe o nome do item.';
    // F-04: em item com saldo já informado, campo vazio não apaga o saldo em silêncio: erro local.
    const editing = editingProductId ? products.find(p => p.id === editingProductId) : undefined;
    if (editing && tab === 'products' && canEditItemStock
      && editing.stockInitialized !== false && newProduct.stockUnits === null) {
      errs.stockUnits = 'Informe o saldo (número inteiro, zero incluído). Campo vazio não apaga o saldo atual.';
    }
    if (!newProduct.categoryId) errs.categoryId = 'Selecione a categoria.';
    if (!newProduct.familyId) errs.familyId = 'Selecione a família.';
    return errs;
  }

  async function handleCreateOrUpdateCategory() {
    if (!hasPermission('products.categories.manage')) {
      setError('Sem permissão para gerenciar categorias');
      return;
    }
    if (!newCategory.name) {
      setError('Preencha o nome da categoria');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const method = editingCategoryId ? 'PUT' : 'POST';
      const url = editingCategoryId ? `/api/products/categories/${editingCategoryId}` : '/api/products/categories';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCategory),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao salvar categoria');
      }
      setSuccess(editingCategoryId ? 'Categoria atualizada' : 'Categoria criada');
      setShowCategoryForm(false);
      setEditingCategoryId(null);
      setNewCategory({ name: '', description: '' });
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleInactivateCategory(categoryId: string, currentActive: boolean) {
    if (!hasPermission('products.categories.manage')) {
      setError('Sem permissão para gerenciar categorias');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const res = await authFetch(`/api/products/categories/${categoryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newCategory, active: !currentActive }),
      });
      if (!res.ok) throw new Error('Falha ao alterar categoria');
      setSuccess(currentActive ? 'Categoria inativada' : 'Categoria ativada');
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleCreateOrUpdateFamily() {
    if (!hasPermission('products.categories.manage')) {
      setError('Sem permissão para gerenciar famílias');
      return;
    }
    if (!newFamily.name || !selectedCategory) {
      setError('Selecione uma categoria e preencha o nome da família');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const method = editingFamilyId ? 'PUT' : 'POST';
      const url = editingFamilyId ? `/api/products/families/${editingFamilyId}` : '/api/products/families';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newFamily, categoryId: selectedCategory }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao salvar família');
      }
      setSuccess(editingFamilyId ? 'Família atualizada' : 'Família criada');
      setShowFamilyForm(false);
      setEditingFamilyId(null);
      setNewFamily({ name: '', description: '', categoryId: '' });
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleInactivateFamily(familyId: string, currentActive: boolean) {
    if (!hasPermission('products.categories.manage')) {
      setError('Sem permissão para gerenciar famílias');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const res = await authFetch(`/api/products/families/${familyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newFamily, active: !currentActive }),
      });
      if (!res.ok) throw new Error('Falha ao alterar família');
      setSuccess(currentActive ? 'Família inativada' : 'Família ativada');
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleInactivateProduct(productId: string, currentActive: boolean) {
    if (!hasPermission('products.inactivate')) {
      setError('Sem permissão para inativar produtos');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const res = await authFetch(`/api/products/${productId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !currentActive }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao alterar status');
      }
      setSuccess(currentActive ? 'Produto descontinuado' : 'Produto reativado');
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleDeleteProduct(product: Product) {
    if (!hasPermission('products.delete')) {
      setError('Sem permissão para excluir produtos');
      return;
    }
    if (product.everUsed !== false) {
      setError('Item já utilizado não pode ser excluído; descontinue-o para preservar o histórico.');
      return;
    }
    if (!window.confirm(`Excluir definitivamente "${product.name}"? Esta ação não pode ser desfeita.`)) return;
    setLoading(true);
    setSuccess('');
    try {
      const res = await authFetch(`/api/products/${product.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message || 'Falha ao excluir produto');
      }
      setSuccess('Produto excluído');
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleCreateOrUpdatePaymentRule() {
    if (!hasPermission('products.payment.manage')) {
      setError('Sem permissão para gerenciar regras de pagamento');
      return;
    }
    if (!newPaymentRule.name) {
      setError('Preencha o nome da regra');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const method = editingPaymentRuleId ? 'PUT' : 'POST';
      const url = editingPaymentRuleId ? `/api/products/payment-rules/${editingPaymentRuleId}` : '/api/products/payment-rules';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newPaymentRule),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao salvar regra');
      }
      setSuccess(editingPaymentRuleId ? 'Regra atualizada' : 'Regra criada');
      setShowPaymentRuleForm(false);
      setEditingPaymentRuleId(null);
      setNewPaymentRule({
        name: '',
        method: 'credit_card',
        categoryId: '',
        active: true,
        minValueCents: 0,
        maxValueCents: 1000000,
        parcelsMin: 1,
        parcelsMax: 12,
        parcelMinValueCents: 10000,
        ratePercent: 0,
        monthlyInterestPercent: 0,
        methodDiscountPercent: 0,
        interestFreeParcelsMax: 0,
      });
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleCreateOrUpdateDiscountPolicy() {
    if (!hasPermission('products.discount.manage')) {
      setError('Sem permissão para gerenciar políticas de desconto');
      return;
    }
    if (!newDiscountPolicy.name) {
      setError('Preencha o nome da política');
      return;
    }
    setLoading(true);
    setSuccess('');
    try {
      const method = editingDiscountPolicyId ? 'PUT' : 'POST';
      const url = editingDiscountPolicyId ? `/api/products/discount-policies/${editingDiscountPolicyId}` : '/api/products/discount-policies';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newDiscountPolicy),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Falha ao salvar política');
      }
      setSuccess(editingDiscountPolicyId ? 'Política atualizada' : 'Política criada');
      setShowDiscountPolicyForm(false);
      setEditingDiscountPolicyId(null);
      setNewDiscountPolicy({
        name: '',
        description: '',
        criteria: 'value_range',
        discountType: 'percent',
        discountAmount: 0,
      });
      await loadAllData();
    } catch (err: any) {
      setError(err.message);
    }
    setLoading(false);
  }

  async function handleRunSimulator() {
    setSimulatorLoading(true);
    setSimulatorError('');
    setSimulatorResult(null);
    try {
      const body: any = { totalCents: simulatorInput.totalCents };
      if (simulatorInput.categoryId) body.categoryId = simulatorInput.categoryId;
      if (simulatorInput.familyId) body.familyId = simulatorInput.familyId;

      const res = await authFetch('/api/products/pricing-simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Erro na simulação');
      }
      const data = await res.json();
      setSimulatorResult(data);
    } catch (err: any) {
      setSimulatorError(err.message || 'Falha ao executar simulação');
    }
    setSimulatorLoading(false);
  }

  function resetProductForm() {
    setNewProduct({
      categoryId: '',
      familyId: '',
      name: '',
      sku: '',
      description: '',
      defaultValueCents: 0,
      costCents: null,
      stockUnits: null,
      stockLowThreshold: null,
      capacityUnits: null,
      capacityInformed: false,
    });
  }

  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  const drawerNameRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const productDialogRef = useRef<HTMLElement | null>(null);
  const crossSellSearchRef = useRef<HTMLInputElement | null>(null);
  const skuRef = useRef<HTMLInputElement | null>(null);
  const categoryRef = useRef<HTMLSelectElement | null>(null);
  const familyRef = useRef<HTMLSelectElement | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [productSaveError, setProductSaveError] = useState('');


  function categoryName(id: string): string {
    return categories.find(c => c.id === id)?.name ?? '—';
  }

  function familyName(id: string): string {
    return families.find(f => f.id === id)?.name ?? '—';
  }

  function openNewProductForm(e: React.MouseEvent<HTMLButtonElement>) {
    setFormErrors({});
    setProductSaveError('');
    drawerTriggerRef.current = e.currentTarget;
    discardCreatePhoto();
    setEditingProductId(null);
    resetProductForm();
    setShowProductForm(true);
  }

  function openEditProductForm(product: Product, trigger: HTMLElement) {
    setFormErrors({});
    setProductSaveError('');
    drawerTriggerRef.current = trigger;
    discardCreatePhoto();
    setEditingProductId(product.id);
    setNewProduct({
      categoryId: product.categoryId,
      familyId: product.familyId,
      name: product.name,
      sku: product.sku || '',
      description: product.description || '',
      defaultValueCents: product.defaultValueCents ?? 0,
      costCents: product.costCents ?? null,
      stockUnits: product.stockInitialized === false ? null : (product.stockUnits ?? null),
      stockLowThreshold: product.stockLowThreshold ?? null,
      capacityUnits: product.capacityUnits ?? null,
      capacityInformed: product.stockInitialized ?? (product.capacityUnits !== undefined),
    });
    setShowProductForm(true);
  }

  function closeProductForm() {
    setFormErrors({});
    discardCreatePhoto();
    if (photoRetry) {
      // O produto já existe; a foto não enviada é descartada e o aviso diz isso explicitamente.
      discardPhotoRetry();
      setSuccess('Produto criado sem foto. Anexe a foto pela edição do item.');
    }
    setShowProductForm(false);
    setEditingProductId(null);
    clearCrossSellingState();
    resetProductForm();
    drawerTriggerRef.current?.focus();
  }

  const stockReadOnly = !!editingProductId && !hasPermission('products.stock.adjust');
  // Diálogos: foco, Tab preso, Escape fecha, irmãos inertes (ver useModalDialog)
  useModalDialog(showProductForm, productDialogRef, rootRef, closeProductForm, () => drawerNameRef.current);

  useEffect(() => {
    if (!showProductForm || !editingProductId) {
      clearCrossSellingState();
      return;
    }
    setCrossSellSearch('');
    setCrossSellCandidates([]);
    setCrossSellSearchError('');
    if (hasPermission('products.view')) void loadCrossSellingList(editingProductId);
    else {
      setCrossSellingList([]);
      setCrossSellError('Sem permissão para acessar sugestões de cross-selling');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProductForm, editingProductId, userContext.permissions]);

  const filteredProducts = products.filter(p => {
    const matchesTab = tab === 'products' ? p.type === 'product' : p.type === 'service';
    const matchesSearch = !search || p.name.toLowerCase().includes(search.toLowerCase()) || (p.sku?.toLowerCase().includes(search.toLowerCase()));
    const matchesCategory = !selectedCategory || p.categoryId === selectedCategory;
    const matchesFamily = !selectedFamily || p.familyId === selectedFamily;
    const matchesStatus = selectedStatus === 'all' || (selectedStatus === 'active' && p.active) || (selectedStatus === 'inactive' && !p.active);
    return matchesTab && matchesSearch && matchesCategory && matchesFamily && matchesStatus;
  });

  // Indicadores da aba atual (PRD-01): ativos, categorias, estoque baixo e descontinuados; não mudam com a busca.
  const tabItems = products.filter(p => (tab === 'products' ? p.type === 'product' : p.type === 'service'));
  // Estoque/vagas só entram nos indicadores e colunas quando a posição do tipo está ligada (PRD-07).
  const stockOn = tab === 'products' ? !!stockSettings?.useProductStock : !!stockSettings?.useServiceCapacity;
  // F-01: a posição ligada não basta; sem products.stock.view nenhum valor, coluna, KPI ou selo derivado aparece.
  const stockShown = stockOn && hasPermission('products.stock.view');
  const canEditItemStock = stockShown && !stockReadOnly;
  const stats = {
    active: tabItems.filter(p => p.active).length,
    categories: new Set(tabItems.map(p => p.categoryId)).size,
    inactive: tabItems.filter(p => !p.active).length,
    lowStock: tabItems.filter(p => p.stockLow === true && p.active).length,
  };


  const activeFamilies = selectedCategory ? families.filter(f => f.categoryId === selectedCategory && f.active) : [];
  // Famílias do formulário dependem da categoria escolhida no próprio formulário, não do filtro da lista.
  const formCategories = categories.filter(c => c.active || c.id === newProduct.categoryId);
  // Na edição, mantém a família atual mesmo se estiver inativa, para o select não ficar vazio.
  const formFamilies = newProduct.categoryId ? families.filter(f => f.categoryId === newProduct.categoryId && (f.active || f.id === newProduct.familyId)) : [];

  return (
    <div ref={rootRef} className="prd-root">
      {!settingsOnly && <header className="prd-header">
        <span className="cfg-page-icon" aria-hidden="true"><Icon name="box" size={20} /></span>
        <div>
          <h1>Produtos e Serviços</h1>
          <p>Catálogo, regras de pagamento e políticas de desconto usados em propostas e conversas</p>
        </div>
      </header>}

      {error && (
        <div className="prd-banner prd-banner-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Fechar mensagem">✕</button>
        </div>
      )}
      {success && (
        <div className="prd-banner prd-banner-success" role="status">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess('')} aria-label="Fechar mensagem">✕</button>
        </div>
      )}

      {!settingsOnly && <nav className="prd-tabs" aria-label="Seções de Produtos e Serviços">
        {(['products', 'services', 'categories', 'payment', 'discount', 'simulator'] as Tab[]).map(t => (
          <button
            key={t}
            type="button"
            aria-current={tab === t ? 'page' : undefined}
            onClick={() => { setTab(t); setSearch(''); setSelectedCategory(''); setShowProductForm(false); }}
            className={`prd-tab${tab === t ? ' on' : ''}`}
          >
            <Icon name={PRD_TAB_ICON[t]} size={16} />
            {PRD_TAB_LABEL[t]}
          </button>
        ))}
      </nav>}

      {loading && tab !== 'simulator' && (
        <EmptyState tone="loading" title="Carregando catálogo…" />
      )}

      {/* Products & Services Tab */}
      {(tab === 'products' || tab === 'services') && !loading && (
        <section className="prd-section" aria-label={tab === 'products' ? 'Produtos' : 'Serviços'}>
          {/* Indicadores como no mockup: ícone discreto (decorativo, aria-hidden) antes do rótulo; textos e cálculos inalterados. */}
          <div className="prd-kpis prd-kpis-catalog">
            <div className="prd-kpi"><span className="prd-kpi-label"><Icon name="box" size={15} />{tab === 'products' ? 'Produtos ativos' : 'Serviços ativos'}</span><b>{stats.active}</b></div>
            <div className="prd-kpi"><span className="prd-kpi-label"><Icon name="tag" size={15} />Categorias</span><b>{stats.categories}</b></div>
            {stockShown && (
              <div className={`prd-kpi${stats.lowStock > 0 ? ' warn' : ''}`}><span className="prd-kpi-label"><Icon name="alert" size={15} />{tab === 'products' ? 'Estoque baixo' : 'Vagas baixas'}</span><b>{stats.lowStock}</b></div>
            )}
            <div className="prd-kpi"><span className="prd-kpi-label"><Icon name="pause" size={15} />Descontinuados</span><b>{stats.inactive}</b></div>
          </div>

          <div className="prd-toolbar">
            <input
              type="search"
              aria-label="Buscar por nome ou SKU"
              placeholder="Buscar por nome ou SKU..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="prd-search"
            />
            <select
              aria-label="Filtrar por categoria"
              value={selectedCategory}
              onChange={e => { setSelectedCategory(e.target.value); setSelectedFamily(''); }}
            >
              <option value="">Todas categorias</option>
              {categories.filter(c => c.active).map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por família"
              value={selectedFamily}
              onChange={e => setSelectedFamily(e.target.value)}
              disabled={!selectedCategory}
            >
              <option value="">Todas famílias</option>
              {activeFamilies.map(f => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por status"
              value={selectedStatus}
              onChange={e => setSelectedStatus(e.target.value as 'all' | 'active' | 'inactive')}
            >
              <option value="all">Todos</option>
              <option value="active">Ativos</option>
              <option value="inactive">Descontinuados</option>
            </select>
            {hasPermission('products.export') && (
              <button type="button" onClick={() => void exportCatalog()} disabled={exporting}>
                {exporting ? 'Exportando…' : 'Exportar CSV'}
              </button>
            )}
            {hasPermission('products.import') && hasPermission('products.create') && (
              <>
                <input ref={importInputRef} className="prd-file-input" type="file" accept=".csv,text/csv" onChange={e => void previewImport(e.target.files?.[0])} aria-label="Selecionar arquivo CSV para importar" />
                <button type="button" onClick={downloadImportTemplate}>Baixar modelo CSV</button>
                <button type="button" onClick={() => importInputRef.current?.click()} disabled={importing}>
                  {importing ? 'Validando…' : 'Importar CSV'}
                </button>
              </>
            )}
            {hasPermission('products.create') && (
              <button type="button" className="primary" onClick={openNewProductForm}>
                + {tab === 'products' ? 'Novo Produto' : 'Novo Serviço'}
              </button>
            )}
          </div>

          {importPreview && (
            <div className="prd-import-preview" role="status" aria-live="polite">
              <p><b>{importPreview.file.name}</b>: {importPreview.count} {importPreview.count === 1 ? 'item válido' : 'itens válidos'}.</p>
              <p>Serão criados somente itens novos. Custo, estoque, capacidade e outros metadados serão ignorados.</p>
              <button type="button" className="primary" onClick={() => void commitImport()} disabled={importing}>
                {importing ? 'Importando…' : `Confirmar importação (${importPreview.count})`}
              </button>
              <button type="button" onClick={() => setImportPreview(null)} disabled={importing}>Cancelar</button>
            </div>
          )}

          {/* Lista (PRD-01): foto, SKU, nome, categoria, família, descrição, Valor Padrão, estoque/vagas, status e ações */}
          {filteredProducts.length === 0 ? (
            <div className="prd-empty">
              {search || selectedCategory || selectedFamily
                ? <EmptyState icon={PRD_TAB_ICON[tab]} compact title="Nenhum item encontrado">Revise a busca ou os filtros de categoria e família.</EmptyState>
                : <EmptyState icon={PRD_TAB_ICON[tab]} compact title={tab === 'products' ? 'Nenhum produto cadastrado' : 'Nenhum serviço cadastrado'}>
                    {hasPermission('products.create') ? `Use “${tab === 'products' ? 'Novo Produto' : 'Novo Serviço'}” para cadastrar o primeiro.` : 'Itens cadastrados pela sua equipe aparecem aqui.'}
                  </EmptyState>}
            </div>
          ) : (
            <div className="prd-table-wrap">
              <table className="prd-table">
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Foto</span></th>
                    <th scope="col">SKU</th>
                    <th scope="col">{tab === 'products' ? 'Produto' : 'Serviço'}</th>
                    <th scope="col">Categoria</th>
                    <th scope="col">Família</th>
                    <th scope="col">Descrição</th>
                    <th scope="col" className="num">Valor Padrão</th>
                    {hasPermission('products.cost.view') && <><th scope="col" className="num">Custo</th><th scope="col" className="num">Margem bruta</th></>}
                    {hasPermission('products.files.manage') && <th scope="col">Arquivos</th>}
                    {stockShown && <th scope="col" className="num">{tab === 'products' ? 'Estoque' : 'Posição de estoque'}</th>}
                    <th scope="col">Status</th>
                    <th scope="col"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map(product => {
                    const low = product.stockLow === true;
                    return (
                      <tr
                        key={product.id}
                        className={`${product.active ? '' : 'prd-inactive'}${hasPermission('products.edit') ? ' prd-row-open' : ''}`}
                        onClick={hasPermission('products.edit') ? (e) => openEditProductForm(product, e.currentTarget) : undefined}
                      >
                        <td data-label="Foto"><span className="prd-thumb" aria-hidden="true" /></td>
                        <td className="prd-mono" data-label="SKU">{product.sku || '—'}</td>
                        <td data-label={tab === 'products' ? 'Produto' : 'Serviço'}><b>{product.name}</b></td>
                        <td data-label="Categoria">{categoryName(product.categoryId)}</td>
                        <td data-label="Família">{familyName(product.familyId)}</td>
                        <td className="prd-desc" data-label="Descrição" title={product.description || undefined}>{product.description || '—'}</td>
                        <td className="num" data-label="Valor Padrão">R$ {((product.defaultValueCents ?? 0) / 100).toFixed(2)}</td>
                        {hasPermission('products.cost.view') && <>
                          <td className="num" data-label="Custo">{product.costCents == null ? 'Não informado' : `R$ ${(product.costCents / 100).toFixed(2)}`}</td>
                          <td className="num" data-label="Margem bruta">{product.grossMarginCents == null ? '—' : `R$ ${(product.grossMarginCents / 100).toFixed(2)} (${product.grossMarginPercent?.toFixed(2) ?? '—'}%)`}</td>
                        </>}
                        {hasPermission('products.files.manage') && <td data-label="Arquivos">{product.fileCounts ? <span aria-label={`Fotos ${product.fileCounts.photo}, vídeos ${product.fileCounts.video}, manuais técnicos ${product.fileCounts.manual}, apresentações comerciais ${product.fileCounts.presentation}`}>
                          F {product.fileCounts.photo} · V {product.fileCounts.video} · M {product.fileCounts.manual} · A {product.fileCounts.presentation}
                        </span> : '—'}</td>}
                        {stockShown && (
                          <td className="num" data-label={tab === 'products' ? 'Estoque' : 'Posição de estoque'}>
                            {product.stockInitialized === false
                              ? <span className="muted">{tab === 'products' ? 'Saldo não informado' : 'Vagas não informadas'}</span>
                              : product.type === 'product'
                                ? (<>
                                    {product.stockUnits ?? 0} un
                                    {low && product.active && <span className="badge warn" style={{ marginLeft: 6 }}>Baixo</span>}
                                  </>)
                                : (product.capacityUnits == null ? 'Ilimitado' : (<>
                                    {product.capacityUnits} vagas
                                    {low && product.active && <span className="badge warn" style={{ marginLeft: 6 }}>Baixo</span>}
                                  </>))}
                          </td>
                        )}
                        <td data-label="Status"><span className={`prd-status${product.active ? ' ok' : ''}`}>{product.active ? '✓ Ativo' : '✕ Descontinuado'}</span></td>
                        <td className="prd-cell-acts">
                          <div className="prd-acts">
                            {hasPermission('products.edit') && product.active && (
                              <button type="button" onClick={e => { e.stopPropagation(); openEditProductForm(product, e.currentTarget); }}>
                                ✎ Editar
                              </button>
                            )}
                            {hasPermission('products.inactivate') && (
                              <button type="button" onClick={e => { e.stopPropagation(); handleInactivateProduct(product.id, product.active); }}>
                                {product.active ? 'Descontinuar' : 'Reativar'}
                              </button>
                            )}
                            {hasPermission('products.delete') && product.everUsed === false && (
                              <button type="button" className="prd-btn-danger" onClick={e => { e.stopPropagation(); void handleDeleteProduct(product); }}>
                                Excluir
                              </button>
                            )}
                            {hasPermission('products.edit') && (
                              <button type="button" onClick={e => { e.stopPropagation(); openEditProductForm(product, e.currentTarget); }}>
                                🔗 Cross-sell
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Cadastro lateral (PRD-03/PRD-04): diálogo modal; foto opcional no cadastro novo, enviada após o POST */}
      {showProductForm && (
        <aside
          ref={productDialogRef}
          className="prd-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prd-drawer-title"
          aria-describedby="prd-drawer-photo-note"
        >
          <header className="prd-drawer-h">
            <div>
              <h2 id="prd-drawer-title">{editingProductId ? 'Editar' : 'Novo'} {tab === 'products' ? 'produto' : 'serviço'}</h2>
              <p>
                {editingProductId
                  ? `${newProduct.sku || 'Sem SKU'} · ${categoryName(newProduct.categoryId)}`
                  : 'Preencha os dados do cadastro'}
              </p>
            </div>
            <button type="button" className="prd-x" onClick={closeProductForm} aria-label="Fechar cadastro">✕</button>
          </header>

          <div className="prd-drawer-b">
            <div className="prd-form">
              <section className="prd-product-files" aria-labelledby="prd-files-title">
                <div className="prd-row-between"><h3 id="prd-files-title" className="prd-h3">{editingProductId ? 'Arquivos do item' : 'Foto do item (opcional)'}</h3>
                  {editingProductId && hasPermission('products.files.manage') && <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => fileInputRef.current?.click()} disabled={fileBusy}>Anexar arquivo</button>}
                  {!editingProductId && hasPermission('products.files.manage') && <div className="prd-row">
                    <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => createPhotoInputRef.current?.click()} disabled={loading}>{createPhoto ? 'Trocar foto' : 'Escolher foto'}</button>
                    {createPhoto && <button type="button" className="prd-btn-sm prd-btn-danger" onClick={discardCreatePhoto} disabled={loading}>Remover foto</button>}
                  </div>}
                </div>
                {photoRetry && photoRetry.productId === editingProductId && <div className="prd-banner prd-banner-error prd-photo-alert" role="alert">
                  <span>Produto criado, mas a foto não foi enviada: {photoRetry.message}. O cadastro já está salvo; tentar de novo não cria outro produto.</span>
                  <div className="prd-row">
                    <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => void retryPhotoUpload()} disabled={photoBusy}>{photoBusy ? 'Enviando foto…' : 'Tentar enviar a foto novamente'}</button>
                    <button type="button" className="prd-btn-sm" onClick={continueWithoutPhoto} disabled={photoBusy}>Continuar sem foto</button>
                  </div>
                  <div className="prd-file-preview" aria-label={`Foto pendente: ${photoRetry.file.name}`}>
                    {photoRetry.file.type.startsWith('image/') && <img src={photoRetry.url} alt={`Pré-visualização da foto pendente ${photoRetry.file.name}`} />}
                  </div>
                </div>}
                {!editingProductId && !hasPermission('products.files.manage') && <p className="prd-note" id="prd-drawer-photo-note">Anexe arquivos depois de salvar o item, com a permissão de gerenciamento de arquivos.</p>}
                {!editingProductId && hasPermission('products.files.manage') && <>
                  <input ref={createPhotoInputRef} className="prd-file-input" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e => handleCreatePhotoChange(e.target.files?.[0], e.target)} aria-label="Selecionar foto PNG, JPEG ou WebP" />
                  <p className="prd-note" id="prd-drawer-photo-note">PNG, JPEG ou WebP · até 20 MiB. A foto é enviada depois que o produto for salvo.</p>
                  {photoError && <div className="prd-banner prd-banner-error" role="alert"><span>{photoError}</span></div>}
                  {createPhoto && <div className="prd-file-preview" aria-label={`Pré-visualização de ${createPhoto.file.name}`}>
                    <img src={createPhoto.url} alt={`Pré-visualização da foto ${createPhoto.file.name}`} />
                    <span className="prd-note">{createPhoto.file.name} · {(createPhoto.file.size / 1024 / 1024).toFixed(2)} MiB</span>
                  </div>}
                </>}
                {editingProductId && hasPermission('products.files.manage') ? <>
                  <input ref={fileInputRef} className="prd-file-input" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.mp4,.webm,.pptx,application/pdf,image/png,image/jpeg,image/webp,video/mp4,video/webm,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={e => void uploadProductFile(e.target.files?.[0])} aria-label="Selecionar foto, vídeo, manual técnico ou apresentação comercial" />
                  <p className="prd-note">Fotos (PNG, JPEG, WebP), vídeos (MP4, WebM), manuais técnicos (PDF) e apresentações comerciais (PPTX) · até 20 MiB por arquivo. Assinatura conferida no servidor; sem varredura antimalware.</p>
                  {filesError && <div className="prd-banner prd-banner-error" role="alert"><span>{filesError}</span><button type="button" onClick={() => void loadProductFiles(editingProductId)} disabled={filesLoading}>Tentar novamente</button></div>}
                  {filesLoading ? <div className="prd-empty" role="status">Carregando arquivos…</div> : productFiles.length === 0 ? <div className="prd-empty">Nenhum arquivo anexado</div> : <ul className="prd-file-list">
                    {productFiles.map(file => <li key={file.id} className="prd-file-row">
                      <div className="prd-grow"><strong>{file.name}</strong><span>{PRODUCT_FILE_TYPE_LABELS[file.fileType]} · {file.mimeType} · {(file.sizeBytes / 1024 / 1024).toFixed(2)} MiB</span></div>
                      <div className="prd-row"><button type="button" className="prd-btn-sm" onClick={() => void previewProductFile(file)}>Visualizar</button><button type="button" className="prd-btn-sm" onClick={() => void downloadProductFile(file)}>Baixar</button><button type="button" className="prd-btn-sm prd-btn-danger" onClick={() => void removeProductFile(file)} disabled={fileBusy}>Remover</button></div>
                    </li>)}
                  </ul>}
                  {previewFile && <div className="prd-file-preview" aria-label={`Visualização de ${previewFile.name}`}>
                    <a href={previewFile.url} target="_blank" rel="noopener noreferrer">Abrir {previewFile.name}</a>
                    {previewFile.mimeType.startsWith('image/') && <img src={previewFile.url} alt={previewFile.name} />}
                    {previewFile.mimeType.startsWith('video/') && <video src={previewFile.url} controls preload="metadata">Seu navegador não consegue reproduzir este vídeo.</video>}
                  </div>}
                </> : editingProductId ? <p className="prd-note" id="prd-drawer-photo-note">Anexe arquivos depois de salvar o item, com a permissão de gerenciamento de arquivos.</p> : null}
              </section>

              <div className="prd-fields">
                <div className="prd-field">
                  <label>
                    {tab === 'products' ? 'SKU *' : 'SKU (opcional)'}
                    <input
                      ref={skuRef}
                      type="text"
                      placeholder={tab === 'products' ? 'Ex.: PROD-001' : 'Opcional, ex.: SRV-001'}
                      value={newProduct.sku}
                      onChange={e => { setNewProduct({ ...newProduct, sku: e.target.value }); if (formErrors.sku) setFormErrors({ ...formErrors, sku: '' }); }}
                      aria-invalid={formErrors.sku ? true : undefined}
                      aria-describedby={formErrors.sku ? 'prd-err-sku' : undefined}
                    />
                  </label>
                  {formErrors.sku && <span id="prd-err-sku" className="prd-field-error" role="alert">{formErrors.sku}</span>}
                </div>

                <div className="prd-field">
                  <label>
                    Nome *
                    <input
                      ref={drawerNameRef}
                      type="text"
                      placeholder={tab === 'products' ? 'Nome do produto' : 'Nome do serviço'}
                      value={newProduct.name}
                      onChange={e => { setNewProduct({ ...newProduct, name: e.target.value }); if (formErrors.name) setFormErrors({ ...formErrors, name: '' }); }}
                      aria-invalid={formErrors.name ? true : undefined}
                      aria-describedby={formErrors.name ? 'prd-err-name' : undefined}
                    />
                  </label>
                  {formErrors.name && <span id="prd-err-name" className="prd-field-error" role="alert">{formErrors.name}</span>}
                </div>

                <div className="prd-field">
                  <label>
                    Categoria *
                    <select
                      ref={categoryRef}
                      value={newProduct.categoryId}
                      onChange={e => { setNewProduct({ ...newProduct, categoryId: e.target.value, familyId: '' }); if (formErrors.categoryId) setFormErrors({ ...formErrors, categoryId: '' }); }}
                      aria-invalid={formErrors.categoryId ? true : undefined}
                      aria-describedby={formErrors.categoryId ? 'prd-err-category' : undefined}
                    >
                      <option value="">Selecione...</option>
                      {formCategories.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                  {formErrors.categoryId && <span id="prd-err-category" className="prd-field-error" role="alert">{formErrors.categoryId}</span>}
                </div>

                <div className="prd-field">
                  <label>
                    Família *
                    <select
                      ref={familyRef}
                      value={newProduct.familyId}
                      onChange={e => { setNewProduct({ ...newProduct, familyId: e.target.value }); if (formErrors.familyId) setFormErrors({ ...formErrors, familyId: '' }); }}
                      disabled={!newProduct.categoryId}
                      aria-invalid={formErrors.familyId ? true : undefined}
                      aria-describedby={formErrors.familyId ? 'prd-err-family' : undefined}
                    >
                      <option value="">{newProduct.categoryId ? 'Selecione a família...' : 'Selecione a categoria...'}</option>
                      {formFamilies.map(f => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                  {formErrors.familyId && <span id="prd-err-family" className="prd-field-error" role="alert">{formErrors.familyId}</span>}
                </div>

                <div className="prd-field">
                  <label>
                    Valor Padrão (R$)
                    <input
                      type="number"
                      placeholder="0.00"
                      value={(newProduct.defaultValueCents ?? 0) / 100}
                      onChange={e => setNewProduct({ ...newProduct, defaultValueCents: Math.round(parseFloat(e.target.value) * 100) || 0 })}
                      step="0.01"
                      min="0"
                    />
                  </label>
                </div>

                {hasPermission('products.cost.view') && <div className="prd-field">
                  <label>
                    Custo (R$)
                    <input
                      type="number"
                      placeholder="Não informado"
                      value={newProduct.costCents == null ? '' : newProduct.costCents / 100}
                      onChange={e => setNewProduct({ ...newProduct, costCents: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })}
                      step="0.01"
                      min="0"
                      max="21474836.47"
                    />
                  </label>
                  <small className="muted">Margem bruta calculada pelo preço padrão menos o custo.</small>
                </div>}

                {stockShown && tab === 'products' && (
                  <>
                    <div className="prd-field">
                      <label>
                        Estoque (unidades)
                        <input
                          type="number"
                          placeholder={newProduct.stockUnits === null && editingProductId ? 'Não informado' : '0'}
                          value={newProduct.stockUnits ?? ''}
                          onChange={e => setNewProduct({ ...newProduct, stockUnits: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          min="0"
                          disabled={stockReadOnly}
                          aria-invalid={formErrors.stockUnits ? 'true' : undefined}
                          aria-describedby={formErrors.stockUnits ? 'prd-err-stock' : undefined}
                        />
                      </label>
                      {formErrors.stockUnits && <span id="prd-err-stock" className="prd-field-error" role="alert">{formErrors.stockUnits}</span>}
                    </div>
                    <div className="prd-field">
                      <label>
                        Alerta de estoque baixo (até)
                        <input
                          type="number"
                          placeholder={String(stockSettings?.defaultLowThreshold ?? 10)}
                          value={newProduct.stockLowThreshold ?? ''}
                          onChange={e => setNewProduct({ ...newProduct, stockLowThreshold: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          min="0"
                          disabled={stockReadOnly}
                          aria-describedby="prd-threshold-hint"
                        />
                      </label>
                      <span id="prd-threshold-hint" className="prd-note">Vazio usa o padrão da organização ({stockSettings?.defaultLowThreshold ?? 10} unidades).</span>
                    </div>
                  </>
                )}

                {stockShown && tab === 'services' && (
                  <>
                    <div className="prd-field">
                      <label>
                        Posição de estoque (vagas)
                        <select
                          value={!newProduct.capacityInformed ? '' : newProduct.capacityUnits === null ? 'unlimited' : newProduct.capacityUnits}
                          disabled={stockReadOnly}
                          onChange={e => {
                            if (e.target.value === '') {
                              setNewProduct({ ...newProduct, capacityUnits: null, capacityInformed: false });
                            } else if (e.target.value === 'unlimited') {
                              setNewProduct({ ...newProduct, capacityUnits: null, capacityInformed: true });
                            } else {
                              setNewProduct({ ...newProduct, capacityUnits: parseInt(e.target.value, 10) || 0, capacityInformed: true });
                            }
                          }}
                        >
                          {!newProduct.capacityInformed && <option value="">Não informada</option>}
                          <option value="unlimited">Ilimitado</option>
                          {Array.from({ length: 100 }, (_, i) => i + 1).map(n => (
                            <option key={n} value={n}>{n} vagas</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="prd-field">
                      <label>
                        Alerta de estoque baixo (até)
                        <input
                          type="number"
                          placeholder={String(stockSettings?.defaultLowThreshold ?? 10)}
                          value={newProduct.stockLowThreshold ?? ''}
                          onChange={e => setNewProduct({ ...newProduct, stockLowThreshold: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
                          min="0"
                          disabled={stockReadOnly}
                        />
                      </label>
                    </div>
                  </>
                )}

                {!stockOn && (hasPermission('products.stock.view') || !editingProductId) && (
                  <div className="prd-field prd-full">
                    <p className="prd-note">Posição de estoque desativada para {tab === 'products' ? 'produtos' : 'serviços'} nas Configurações. Campos e alertas não aparecem.</p>
                  </div>
                )}

                {stockShown && stockReadOnly && (
                  <p className="prd-note prd-full">Estoque, capacidade e alerta podem ser vistos, mas só quem tem permissão de ajuste altera estes campos.</p>
                )}

                <div className="prd-field prd-full">
                  <label>
                    Descrição
                    <textarea
                      placeholder={tab === 'products' ? 'Descrição do produto' : 'Descrição do serviço'}
                      value={newProduct.description}
                      onChange={e => setNewProduct({ ...newProduct, description: e.target.value })}
                      rows={3}
                    />
                  </label>
                </div>
              </div>

              <section className="prd-product-cross-sell" aria-labelledby="prd-crosssell-title">
                <div className="prd-cross-sell-heading">
                  <div>
                    <h3 id="prd-crosssell-title" className="prd-h3">Cross-selling</h3>
                    <p className="prd-muted">Itens que podem ser sugeridos junto com este item. A sugestão não altera preço, pedido ou oferta automaticamente.</p>
                  </div>
                  {editingProductId && <span className="prd-cross-sell-count" aria-label={`${crossSellingList.length} sugestões vinculadas`}>{crossSellingList.length}</span>}
                </div>

                {!editingProductId ? (
                  <p className="prd-note">Salve o item para vincular sugestões.</p>
                ) : <>
                  {crossSellError && (
                    <div className="prd-banner prd-banner-error" role="alert">
                      <span>{crossSellError}</span>
                      <button type="button" className="prd-btn-sm" onClick={() => void loadCrossSellingList(editingProductId)} disabled={crossSellLoading}>Tentar novamente</button>
                    </div>
                  )}

                  {hasPermission('products.edit') && (
                    <div className="prd-cross-sell-search prd-stack">
                      <label className="prd-field">
                        Buscar produto ou serviço ativo por nome ou SKU
                        <input
                          type="search"
                          ref={crossSellSearchRef}
                          aria-label="Buscar item ativo para sugerir"
                          placeholder="Buscar por nome ou SKU..."
                          value={crossSellSearch}
                          onChange={e => {
                            setCrossSellSearch(e.target.value);
                            void searchCrossSellCandidates(e.target.value, editingProductId);
                          }}
                        />
                      </label>
                      {crossSellSearchError && (
                        <div className="prd-banner prd-banner-error" role="alert">
                          <span>{crossSellSearchError}</span>
                          <button type="button" className="prd-btn-sm" onClick={() => void searchCrossSellCandidates(crossSellSearch, editingProductId)} disabled={crossSellSearchLoading}>Tentar novamente</button>
                        </div>
                      )}
                      {crossSellSearchLoading && <div className="prd-note" role="status">Pesquisando itens…</div>}
                      {!crossSellSearchLoading && crossSellSearch.length > 0 && !crossSellSearchError && crossSellCandidates.length === 0 && (
                        <div className="prd-empty">Nenhum item ativo disponível para sugerir.</div>
                      )}
                      {crossSellCandidates.length > 0 && (
                        <div className="prd-results" aria-label="Resultados da busca">
                          {crossSellCandidates.map(candidate => (
                            <div key={candidate.id} className="prd-result">
                              <div className="prd-grow">
                                <div className="prd-strong">{candidate.name}</div>
                                {candidate.sku && <div className="prd-small">SKU: {candidate.sku}</div>}
                                <div className="prd-small">{candidate.type === 'product' ? 'Produto' : 'Serviço'} · Ativo</div>
                              </div>
                              <button type="button" className="prd-btn-sm prd-btn-ok" onClick={() => void addCrossSellingLink(editingProductId, candidate.id)} disabled={crossSellLoading}>
                                + Adicionar
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="prd-stack" aria-live="polite">
                    <h4 className="prd-h3">Sugestões vinculadas</h4>
                    {crossSellLoading && <div className="prd-empty" role="status">Carregando sugestões…</div>}
                    {!crossSellLoading && !crossSellError && crossSellingList.length === 0 && (
                      <div className="prd-empty">Nenhuma sugestão de cross-selling vinculada</div>
                    )}
                    {!crossSellLoading && crossSellingList.length > 0 && (
                      <div className="prd-list">
                        {crossSellingList.map((cs, idx) => (
                          <div key={cs.id} className="prd-card prd-cross-sell-item">
                            <div className="prd-grow">
                              <div className="prd-strong">{cs.product.name}</div>
                              {cs.product.sku && <div className="prd-small">SKU: {cs.product.sku}</div>}
                              {cs.product.description && <div className="prd-muted">{cs.product.description}</div>}
                              <div className="prd-small">{cs.product.type === 'product' ? 'Produto' : 'Serviço'}{!cs.product.active && ' · Descontinuado'}</div>
                            </div>
                            {hasPermission('products.edit') && (
                              <div className="prd-cross-sell-actions">
                                <div className="prd-row">
                                  {idx > 0 && <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => void updateCrossSellingOrder(cs.id, cs.displayOrder - 1, editingProductId)} disabled={crossSellLoading} title="Mover acima" aria-label={`Mover ${cs.product.name} acima`}>↑</button>}
                                  {idx < crossSellingList.length - 1 && <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => void updateCrossSellingOrder(cs.id, cs.displayOrder + 1, editingProductId)} disabled={crossSellLoading} title="Mover abaixo" aria-label={`Mover ${cs.product.name} abaixo`}>↓</button>}
                                </div>
                                <button type="button" className="prd-btn-sm prd-btn-danger" onClick={() => void removeCrossSellingLink(cs.id, editingProductId)} disabled={crossSellLoading}>Remover</button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>}
              </section>
            </div>
          </div>

          {productSaveError && <p className="prd-banner prd-banner-error" role="alert">{productSaveError}</p>}
          <footer className="prd-drawer-f">
            <button type="button" onClick={closeProductForm}>Cancelar</button>
            <button type="button" className="primary" onClick={handleCreateOrUpdateProduct} disabled={loading}>
              {editingProductId ? 'Atualizar' : 'Criar'}
            </button>
          </footer>
        </aside>
      )}

      {/* Categories Tab */}
      {/* Durante o carregamento só o indicador global aparece, sem mensagens de vazio simultâneas. */}
      {tab === 'categories' && !loading && (
        <section className="prd-section" aria-label="Categorias e famílias">
          {hasPermission('products.categories.manage') && (
            <div className="prd-row">
              <button
                type="button"
                className="primary"
                onClick={() => { setShowCategoryForm(true); setEditingCategoryId(null); setNewCategory({ name: '', description: '' }); }}
              >
                + Nova Categoria
              </button>
            </div>
          )}

          {showCategoryForm && (
            <div className="prd-panel prd-stack">
              <div className="prd-between">
                <h3 className="prd-h3">{editingCategoryId ? 'Editar' : 'Nova'} Categoria</h3>
                <button type="button" className="prd-x" onClick={() => { setShowCategoryForm(false); setEditingCategoryId(null); setNewCategory({ name: '', description: '' }); }} aria-label="Fechar formulário de categoria">✕</button>
              </div>
              <label>
                Nome da categoria *
                <input type="text" placeholder="Nome da categoria" value={newCategory.name} onChange={e => setNewCategory({ ...newCategory, name: e.target.value })} />
              </label>
              <label>
                Descrição
                <textarea placeholder="Descrição (opcional)" value={newCategory.description} onChange={e => setNewCategory({ ...newCategory, description: e.target.value })} rows={3} />
              </label>
              <div className="prd-row">
                <button type="button" className="primary" onClick={handleCreateOrUpdateCategory} disabled={loading}>
                  {editingCategoryId ? 'Atualizar' : 'Criar'}
                </button>
                <button type="button" onClick={() => { setShowCategoryForm(false); setEditingCategoryId(null); setNewCategory({ name: '', description: '' }); }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {categories.length === 0 && !showCategoryForm && !loading && (
            <div className="prd-empty">
              <EmptyState icon="folder" compact title="Nenhuma categoria cadastrada">
                Categorias e famílias organizam o catálogo e são usadas por regras de pagamento e políticas de desconto.
              </EmptyState>
            </div>
          )}
          <div className="prd-list">
            {categories.map(cat => (
              <div key={cat.id} className="prd-card">
                <div className="prd-between prd-start">
                  <div className="prd-stack prd-grow">
                    <div className="prd-strong">{cat.name}</div>
                    {cat.description && <div className="prd-muted">{cat.description}</div>}
                    <div className="prd-row">
                      <span className={`badge ${cat.active ? 'ok' : ''}`}>{cat.active ? 'Ativo' : 'Inativo'}</span>
                      <span className="prd-small">{families.filter(f => f.categoryId === cat.id).length} famílias</span>
                    </div>
                  </div>
                  {hasPermission('products.categories.manage') && (
                    <div className="prd-stack prd-acts-col">
                      <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => { setEditingCategoryId(cat.id); setNewCategory({ name: cat.name, description: cat.description || '' }); setShowCategoryForm(true); }}>
                        ✎ Editar
                      </button>
                      <button type="button" className={`prd-btn-sm ${cat.active ? 'prd-btn-danger' : 'prd-btn-ok'}`} onClick={() => handleInactivateCategory(cat.id, cat.active)}>
                        {cat.active ? 'Inativar' : 'Ativar'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Gestão de famílias: sem nenhuma categoria, o vazio acima já orienta e esta seção não repete a mensagem. */}
          {categories.length > 0 && <div className="prd-subsection">
            <h3 className="prd-h3">Gerenciar Famílias</h3>
            <div className="prd-row">
              <select aria-label="Categoria das famílias" value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)} className="prd-grow">
                <option value="">Selecione uma categoria...</option>
                {categories.filter(c => c.active).map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {hasPermission('products.categories.manage') && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => { setShowFamilyForm(true); setEditingFamilyId(null); setNewFamily({ name: '', description: '', categoryId: selectedCategory }); }}
                  disabled={!selectedCategory}
                >
                  + Nova Família
                </button>
              )}
            </div>

            {showFamilyForm && selectedCategory && (
              <div className="prd-panel prd-stack">
                <div className="prd-between">
                  <h3 className="prd-h3">{editingFamilyId ? 'Editar' : 'Nova'} Família</h3>
                  <button type="button" className="prd-x" onClick={() => { setShowFamilyForm(false); setEditingFamilyId(null); setNewFamily({ name: '', description: '', categoryId: '' }); }} aria-label="Fechar formulário de família">✕</button>
                </div>
                <label>
                  Nome da família *
                  <input type="text" placeholder="Nome da família" value={newFamily.name} onChange={e => setNewFamily({ ...newFamily, name: e.target.value })} />
                </label>
                <label>
                  Descrição
                  <textarea placeholder="Descrição (opcional)" value={newFamily.description} onChange={e => setNewFamily({ ...newFamily, description: e.target.value })} rows={3} />
                </label>
                <div className="prd-row">
                  <button type="button" className="primary" onClick={handleCreateOrUpdateFamily} disabled={loading}>
                    {editingFamilyId ? 'Atualizar' : 'Criar'}
                  </button>
                  <button type="button" onClick={() => { setShowFamilyForm(false); setEditingFamilyId(null); setNewFamily({ name: '', description: '', categoryId: '' }); }}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {!selectedCategory && (
              <p className="prd-muted">{categories.some(c => c.active) ? 'Selecione uma categoria para ver e gerenciar as famílias dela.' : 'Cadastre uma categoria ativa para criar famílias.'}</p>
            )}
            {selectedCategory && families.every(f => f.categoryId !== selectedCategory) && !showFamilyForm && (
              <p className="prd-muted">Nenhuma família nesta categoria.</p>
            )}
            {selectedCategory && (
              <div className="prd-list">
                {families.filter(f => f.categoryId === selectedCategory).map(fam => (
                  <div key={fam.id} className="prd-card">
                    <div className="prd-between prd-start">
                      <div className="prd-stack prd-grow">
                        <div className="prd-strong">{fam.name}</div>
                        {fam.description && <div className="prd-muted">{fam.description}</div>}
                        <div className="prd-row">
                          <span className={`badge ${fam.active ? 'ok' : ''}`}>{fam.active ? 'Ativa' : 'Inativa'}</span>
                        </div>
                      </div>
                      {hasPermission('products.categories.manage') && (
                        <div className="prd-stack prd-acts-col">
                          <button type="button" className="prd-btn-sm prd-btn-info" onClick={() => { setEditingFamilyId(fam.id); setNewFamily({ name: fam.name, description: fam.description || '', categoryId: fam.categoryId }); setShowFamilyForm(true); }}>
                            ✎ Editar
                          </button>
                          <button type="button" className={`prd-btn-sm ${fam.active ? 'prd-btn-danger' : 'prd-btn-ok'}`} onClick={() => handleInactivateFamily(fam.id, fam.active)}>
                            {fam.active ? 'Inativar' : 'Ativar'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>}
        </section>
      )}

      {/* Payment Rules Tab */}
      {tab === 'payment' && (
        <section className="prd-section" aria-label="Regras de pagamento">
          <div className="prd-panel prd-panel-info">
            <h3 className="prd-h3">Regras de Pagamento</h3>
            <p className="prd-muted">Configure métodos aceitos, categoria, faixa do pedido, parcelamento, juros, taxa e desconto por forma de pagamento.</p>
          </div>

          {hasPermission('products.payment.manage') && (
            <div className="prd-row">
              <button
                type="button"
                className="primary"
                onClick={() => { setShowPaymentRuleForm(true); setEditingPaymentRuleId(null); setNewPaymentRule({ name: '', method: 'credit_card', categoryId: '', active: true, minValueCents: 0, maxValueCents: 1000000, parcelsMin: 1, parcelsMax: 12, parcelMinValueCents: 10000, ratePercent: 0, monthlyInterestPercent: 0, methodDiscountPercent: 0, interestFreeParcelsMax: 0 }); }}
              >
                + Nova Regra
              </button>
            </div>
          )}

          {showPaymentRuleForm && (
            <div className="prd-panel prd-stack">
              <div className="prd-between">
                <h3 className="prd-h3">{editingPaymentRuleId ? 'Editar' : 'Nova'} Regra de Pagamento</h3>
                <button type="button" className="prd-x" onClick={() => { setShowPaymentRuleForm(false); setEditingPaymentRuleId(null); }} aria-label="Fechar formulário de regra">✕</button>
              </div>
              <div className="prd-grid-2">
                <label>
                  Nome da regra
                  <input type="text" placeholder="Nome da regra" value={newPaymentRule.name} onChange={e => setNewPaymentRule({ ...newPaymentRule, name: e.target.value })} />
                </label>
                <label>
                  Método
                  <select value={newPaymentRule.method} onChange={e => setNewPaymentRule({ ...newPaymentRule, method: e.target.value })}>
                    <option value="credit_card">Cartão de Crédito</option>
                    <option value="debit">Débito</option>
                    <option value="pix">PIX</option>
                    <option value="boleto">Boleto</option>
                    <option value="bank_transfer">Transferência</option>
                    <option value="cash">Dinheiro</option>
                  </select>
                </label>
                <label>
                  Categoria
                  <select value={newPaymentRule.categoryId} onChange={e => setNewPaymentRule({ ...newPaymentRule, categoryId: e.target.value })}>
                    <option value="">Todas as categorias</option>
                    {categories.filter(category => category.active).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
                {editingPaymentRuleId && <label>
                  Status
                  <select value={newPaymentRule.active ? 'active' : 'inactive'} onChange={e => setNewPaymentRule({ ...newPaymentRule, active: e.target.value === 'active' })}>
                    <option value="active">Ativa</option>
                    <option value="inactive">Inativa</option>
                  </select>
                </label>}
                <label>
                  Valor mínimo (R$)
                  <input type="number" placeholder="Valor mínimo (R$)" value={newPaymentRule.minValueCents / 100} onChange={e => setNewPaymentRule({ ...newPaymentRule, minValueCents: parseInt(e.target.value) * 100 })} step="0.01" min="0" />
                </label>
                <label>
                  Valor máximo (R$)
                  <input type="number" placeholder="Valor máximo (R$)" value={newPaymentRule.maxValueCents / 100} onChange={e => setNewPaymentRule({ ...newPaymentRule, maxValueCents: parseInt(e.target.value) * 100 })} step="0.01" min="0" />
                </label>
                <label>
                  Mín parcelas
                  <input type="number" placeholder="Mín parcelas" value={newPaymentRule.parcelsMin} onChange={e => setNewPaymentRule({ ...newPaymentRule, parcelsMin: parseInt(e.target.value) })} min="1" />
                </label>
                <label>
                  Máx parcelas
                  <input type="number" placeholder="Máx parcelas" value={newPaymentRule.parcelsMax} onChange={e => setNewPaymentRule({ ...newPaymentRule, parcelsMax: parseInt(e.target.value) })} min="1" />
                </label>
                <label>
                  Valor mín parcela (R$)
                  <input type="number" placeholder="Valor mín parcela (R$)" value={newPaymentRule.parcelMinValueCents / 100} onChange={e => setNewPaymentRule({ ...newPaymentRule, parcelMinValueCents: parseInt(e.target.value) * 100 })} step="0.01" min="0" />
                </label>
                <label>
                  Taxa (%)
                  <input type="number" placeholder="Taxa %" value={newPaymentRule.ratePercent} onChange={e => setNewPaymentRule({ ...newPaymentRule, ratePercent: parseFloat(e.target.value) })} step="0.1" min="0" max="100" />
                </label>
                <label>
                  Juros ao mês (%)
                  <input type="number" placeholder="Juros ao mês %" value={newPaymentRule.monthlyInterestPercent} onChange={e => setNewPaymentRule({ ...newPaymentRule, monthlyInterestPercent: parseFloat(e.target.value) })} step="0.1" min="0" max="100" />
                </label>
                <label>
                  Parcelas sem juros até
                  <input type="number" value={newPaymentRule.interestFreeParcelsMax} onChange={e => setNewPaymentRule({ ...newPaymentRule, interestFreeParcelsMax: parseInt(e.target.value, 10) || 0 })} min="0" max={newPaymentRule.parcelsMax} />
                </label>
                <label>
                  Desconto por forma de pagamento (%)
                  <input type="number" value={newPaymentRule.methodDiscountPercent} onChange={e => setNewPaymentRule({ ...newPaymentRule, methodDiscountPercent: parseFloat(e.target.value) || 0 })} step="0.1" min="0" max="100" />
                </label>
              </div>
              <div className="prd-row">
                <button type="button" className="primary" onClick={handleCreateOrUpdatePaymentRule} disabled={loading}>
                  {editingPaymentRuleId ? 'Atualizar' : 'Criar'}
                </button>
                <button type="button" onClick={() => { setShowPaymentRuleForm(false); setEditingPaymentRuleId(null); }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {paymentRules.length === 0 && !showPaymentRuleForm && !loading && (
            <div className="prd-empty">
              <EmptyState icon="card" compact title="Nenhuma regra de pagamento cadastrada">
                Regras definem formas de pagamento aceitas, faixas de valor, parcelamento, juros e taxas.
              </EmptyState>
            </div>
          )}
          <div className="prd-list">
            {paymentRules.map(rule => (
              <div key={rule.id} className="prd-card">
                <div className="prd-between prd-start">
                  <div className="prd-stack prd-grow">
                    <div className="prd-strong">{rule.name}</div>
                    <div className="prd-stack prd-small-gap">
                      <div>💳 Método: {rule.method}</div>
                      <div>🏷️ Categoria: {rule.categoryId ? categories.find(category => category.id === rule.categoryId)?.name || 'Categoria inativa' : 'Todas'}</div>
                      <div>💰 Valor: R$ {(rule.minValueCents / 100).toFixed(2)} - R$ {(rule.maxValueCents / 100).toFixed(2)}</div>
                      <div>🔢 Parcelas: {rule.parcelsMin}x até {rule.parcelsMax}x (mín R$ {(rule.parcelMinValueCents / 100).toFixed(2)})</div>
                      <div>📊 Taxa: {rule.ratePercent}% + {rule.monthlyInterestPercent}% a.m.</div>
                      <div>💸 Desconto: {rule.methodDiscountPercent || 0}% · Sem juros até {rule.interestFreeParcelsMax || 0}x</div>
                    </div>
                  </div>
                  {hasPermission('products.payment.manage') && (
                    <div className="prd-stack prd-acts-col">
                      <button
                        type="button"
                        className="prd-btn-sm prd-btn-info"
                        onClick={() => {
                          setEditingPaymentRuleId(rule.id);
                          setNewPaymentRule({
                            name: rule.name,
                            method: rule.method,
                            categoryId: rule.categoryId || '',
                            active: rule.active,
                            minValueCents: rule.minValueCents,
                            maxValueCents: rule.maxValueCents,
                            parcelsMin: rule.parcelsMin,
                            parcelsMax: rule.parcelsMax,
                            parcelMinValueCents: rule.parcelMinValueCents,
                            ratePercent: rule.ratePercent,
                            monthlyInterestPercent: rule.monthlyInterestPercent,
                            methodDiscountPercent: rule.methodDiscountPercent || 0,
                            interestFreeParcelsMax: rule.interestFreeParcelsMax || 0,
                          });
                          setShowPaymentRuleForm(true);
                        }}
                      >
                        ✎ Editar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Discount Policies Tab */}
      {tab === 'discount' && (
        <section className="prd-section" aria-label="Políticas de desconto">
          <div className="prd-panel prd-panel-info">
            <h3 className="prd-h3">Políticas de Desconto</h3>
            <p className="prd-muted">Configure descontos por faixa de valor, categoria ou família.</p>
          </div>

          {hasPermission('products.discount.manage') && (
            <div className="prd-row">
              <button
                type="button"
                className="primary"
                onClick={() => { setShowDiscountPolicyForm(true); setEditingDiscountPolicyId(null); setNewDiscountPolicy({ name: '', description: '', criteria: 'value_range', discountType: 'percent', discountAmount: 0 }); }}
              >
                + Nova Política
              </button>
            </div>
          )}

          {showDiscountPolicyForm && (
            <div className="prd-panel prd-stack">
              <div className="prd-between">
                <h3 className="prd-h3">{editingDiscountPolicyId ? 'Editar' : 'Nova'} Política de Desconto</h3>
                <button type="button" className="prd-x" onClick={() => { setShowDiscountPolicyForm(false); setEditingDiscountPolicyId(null); }} aria-label="Fechar formulário de política">✕</button>
              </div>
              <div className="prd-grid-2">
                <label>
                  Nome da política
                  <input type="text" placeholder="Nome da política" value={newDiscountPolicy.name} onChange={e => setNewDiscountPolicy({ ...newDiscountPolicy, name: e.target.value })} />
                </label>
                <label>
                  Critério
                  <select value={newDiscountPolicy.criteria} onChange={e => setNewDiscountPolicy({ ...newDiscountPolicy, criteria: e.target.value as any })}>
                    <option value="value_range">Faixa de Valor</option>
                    <option value="category">Categoria</option>
                    <option value="family">Família</option>
                  </select>
                </label>
                <label className="prd-full">
                  Descrição
                  <textarea placeholder="Descrição (opcional)" value={newDiscountPolicy.description} onChange={e => setNewDiscountPolicy({ ...newDiscountPolicy, description: e.target.value })} rows={2} />
                </label>
                <label>
                  Tipo
                  <select value={newDiscountPolicy.discountType} onChange={e => setNewDiscountPolicy({ ...newDiscountPolicy, discountType: e.target.value as any })}>
                    <option value="percent">Percentual (%)</option>
                    <option value="fixed_cents">Valor Fixo (R$)</option>
                  </select>
                </label>
                <label>
                  Valor do desconto
                  <input type="number" placeholder="Valor do desconto" value={newDiscountPolicy.discountAmount} onChange={e => setNewDiscountPolicy({ ...newDiscountPolicy, discountAmount: parseFloat(e.target.value) || 0 })} step="0.1" min="0" />
                </label>
              </div>
              <div className="prd-row">
                <button type="button" className="primary" onClick={handleCreateOrUpdateDiscountPolicy} disabled={loading}>
                  {editingDiscountPolicyId ? 'Atualizar' : 'Criar'}
                </button>
                <button type="button" onClick={() => { setShowDiscountPolicyForm(false); setEditingDiscountPolicyId(null); }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {discountPolicies.length === 0 && !showDiscountPolicyForm && !loading && (
            <div className="prd-empty">
              <EmptyState icon="tag" compact title="Nenhuma política de desconto cadastrada">
                Políticas definem descontos por faixa de valor, categoria ou família.
              </EmptyState>
            </div>
          )}
          <div className="prd-list">
            {discountPolicies.map(policy => (
              <div key={policy.id} className="prd-card">
                <div className="prd-between prd-start">
                  <div className="prd-stack prd-grow">
                    <div className="prd-strong">{policy.name}</div>
                    {policy.description && <div className="prd-muted">{policy.description}</div>}
                    <div className="prd-stack prd-small-gap">
                      <div>Critério: {policy.criteria === 'value_range' ? 'Faixa de Valor' : policy.criteria === 'category' ? 'Categoria' : 'Família'}</div>
                      <div>Desconto: {policy.discountType === 'percent' ? `${policy.discountAmount}%` : `R$ ${(policy.discountAmount / 100).toFixed(2)}`}</div>
                      <div>Regra: {policy.applyRule === 'max_only' ? 'Maior desconto' : 'Somar descontos'}</div>
                    </div>
                  </div>
                  {hasPermission('products.discount.manage') && (
                    <div className="prd-stack prd-acts-col">
                      <button
                        type="button"
                        className="prd-btn-sm prd-btn-info"
                        onClick={() => {
                          setEditingDiscountPolicyId(policy.id);
                          setNewDiscountPolicy({ name: policy.name, description: policy.description || '', criteria: policy.criteria, discountType: policy.discountType, discountAmount: policy.discountAmount });
                          setShowDiscountPolicyForm(true);
                        }}
                      >
                        ✎ Editar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Simulator Tab */}
      {tab === 'simulator' && (
        <section className="prd-section prd-narrow" aria-label="Simulador de preços e pagamento">
          <div className="prd-panel prd-panel-info">
            <h3 className="prd-h3">Simulador de Preços e Pagamento</h3>
            <p className="prd-muted">Simule descontos elegíveis e formas de pagamento para um valor total.</p>
          </div>

          {simulatorError && (
            <div className="prd-banner prd-banner-error" role="alert">
              <span>{simulatorError}</span>
              <button type="button" onClick={() => setSimulatorError('')} aria-label="Fechar mensagem">✕</button>
            </div>
          )}

          <div className="prd-panel prd-stack">
            <label>
              Valor Total (R$) *
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Informe o valor"
                required
                aria-required="true"
                aria-describedby="prd-sim-total-help"
                value={simulatorInput.totalCents === null ? '' : simulatorInput.totalCents / 100}
                onChange={e => {
                  const totalCents = e.target.value === '' || Number.isNaN(parseFloat(e.target.value)) ? null : Math.round(parseFloat(e.target.value) * 100);
                  setSimulatorInput({ ...simulatorInput, totalCents });
                  // Sem valor, o resultado anterior deixa de corresponder ao formulário e é limpo.
                  if (totalCents === null) setSimulatorResult(null);
                }}
              />
            </label>
            <p id="prd-sim-total-help" className="prd-muted">
              {simulatorInput.totalCents === null ? 'Campo obrigatório: informe o valor total para simular. Sem ele, “Simular” fica indisponível.' : 'Valor informado; ajuste categoria e família, se quiser, e simule.'}
            </p>

            <div className="prd-grid-2">
              <label>
                Categoria (opcional)
                <select value={simulatorInput.categoryId} onChange={e => setSimulatorInput({ ...simulatorInput, categoryId: e.target.value, familyId: '' })}>
                  <option value="">Todas categorias</option>
                  {categories.filter(c => c.active).map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>

              <label>
                Família (opcional)
                <select value={simulatorInput.familyId} onChange={e => setSimulatorInput({ ...simulatorInput, familyId: e.target.value })} disabled={!simulatorInput.categoryId}>
                  <option value="">Todas famílias</option>
                  {simulatorInput.categoryId && families.filter(f => f.categoryId === simulatorInput.categoryId && f.active).map(f => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <button type="button" className="primary prd-wide" onClick={handleRunSimulator} disabled={simulatorLoading || simulatorInput.totalCents === null} aria-describedby="prd-sim-total-help">
                {simulatorLoading ? 'Simulando...' : 'Simular'}
              </button>
            </div>
          </div>

          {simulatorResult && (
            <div className="prd-stack">
              <div className="prd-panel prd-panel-info prd-stack">
                <h4 className="prd-h3">Resumo da Simulação</h4>
                <div className="prd-kpis">
                  <div className="prd-kpi"><span>Valor Original</span><b>R$ {(simulatorResult.originalTotalCents / 100).toFixed(2)}</b></div>
                  <div className="prd-kpi"><span>Desconto Aplicado</span><b>-R$ {(simulatorResult.appliedDiscountCents / 100).toFixed(2)}</b></div>
                  <div className="prd-kpi"><span>% Desconto</span><b>{simulatorResult.discountPercentApplied}%</b></div>
                  <div className="prd-kpi"><span>Valor Final</span><b>R$ {(simulatorResult.finalTotalCents / 100).toFixed(2)}</b></div>
                </div>
                {simulatorResult.note && <div className="prd-muted">📝 {simulatorResult.note}</div>}
              </div>

              {simulatorResult.discountPolicies && simulatorResult.discountPolicies.length > 0 && (
                <div className="prd-panel prd-stack">
                  <h4 className="prd-h3">💰 Descontos Aplicados</h4>
                  <div className="prd-list">
                    {simulatorResult.discountPolicies.map((policy: any, idx: number) => (
                      <div key={idx} className="prd-row-between prd-inset">
                        <span>{policy.policyName || `Política #${policy.policyId}`}</span>
                        <span className="prd-strong">-R$ {(policy.discountValue / 100).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {simulatorResult.paymentMethods && simulatorResult.paymentMethods.length > 0 ? (
                <div className="prd-panel prd-stack">
                  <h4 className="prd-h3">💳 Métodos de Pagamento Elegíveis</h4>
                  {simulatorResult.paymentMethods.map((pm: any, pmIdx: number) => (
                    <div key={pmIdx} className="prd-card prd-stack">
                      <div className="prd-strong">
                        {pm.method === 'credit_card' && '💳 Cartão de Crédito'}
                        {pm.method === 'debit' && '💳 Débito'}
                        {pm.method === 'pix' && '🔄 PIX'}
                        {pm.method === 'boleto' && '📄 Boleto'}
                        {pm.method === 'bank_transfer' && '🏦 Transferência'}
                        {pm.method === 'cash' && '💵 Dinheiro'}
                      </div>

                      {pm.eligibleParcels && pm.eligibleParcels.length > 0 ? (
                        <div className="prd-list">
                          {pm.eligibleParcels.map((parcelOption: any, idx: number) => (
                            <div key={idx} className="prd-inset prd-stack">
                              <div className="prd-row-between">
                                <span>{parcelOption.parcels}x</span>
                                <span className="prd-strong">R$ {(parcelOption.totalFinalCents / 100).toFixed(2)}</span>
                              </div>
                              {parcelOption.installments && parcelOption.installments.length > 0 && (
                                <div className="prd-small prd-scroll-short">
                                  {parcelOption.installments.slice(0, 3).map((inst: any, iIdx: number) => (
                                    <div key={iIdx} className="prd-row-between">
                                      <span>Parc. {inst.parcel}</span>
                                      <span>R$ {(inst.total / 100).toFixed(2)}</span>
                                    </div>
                                  ))}
                                  {parcelOption.installments.length > 3 && (
                                    <div className="prd-muted">... mais {parcelOption.installments.length - 3}</div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="prd-inset prd-muted">Nenhuma parcela elegível para este método</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="prd-panel prd-panel-warn">
                  <div>⚠️ Nenhum método de pagamento elegível para o valor simulado</div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

    </div>
  );
}

/** Configurações › Produtos e Serviços › Regras de pagamento (C-11). */
export function PaymentRulesSettingsPanel() {
  return <Products settingsOnly />;
}

/**
 * Configurações › Cadastros › Produtos e Serviços › Estoque (PRD-07, mockup v2.6.1 `CFS.pr` / `PS.useEst`).
 * Leitura com products.view; alterações exigem products.stock.adjust. Desligar uma posição oculta coluna, KPI,
 * alerta e campo na lista e no cadastro, mas não apaga nem zera valores armazenados.
 */
export function ProductStockSettingsPanel({ permissions }: { permissions: string[] }) {
  const canRead = permissions.includes('products.view');
  const canAdjust = permissions.includes('products.stock.adjust');
  const [settings, setSettings] = useState<StockSettingsView | null>(null);
  const [threshold, setThreshold] = useState('');
  const [thresholdInvalid, setThresholdInvalid] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!canRead) return;
    let alive = true;
    authFetch('/api/products/stock-settings').then(async res => {
      if (!alive) return;
      if (!res.ok) throw new Error('Falha ao carregar a configuração de estoque');
      const data: StockSettingsView = await res.json();
      setSettings(data);
      setThreshold(String(data.defaultLowThreshold));
    }).catch(() => { if (alive) { setLoadFailed(true); setError('Não foi possível carregar a configuração de estoque. Tente recarregar a página.'); } });
    return () => { alive = false; };
  }, [canRead]);

  async function save(patch: Partial<StockSettingsView>, okMessage: string) {
    setBusy(true); setError(''); setNotice('');
    setThresholdInvalid(false);
    try {
      const res = await authFetch('/api/products/stock-settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || 'Não foi possível salvar. Nada foi alterado.');
      // Confirmação só depois da resposta 200 do servidor
      setSettings(data as StockSettingsView);
      setThreshold(String((data as StockSettingsView).defaultLowThreshold));
      setNotice(okMessage);
    } catch (err: any) {
      setError(err.message || 'Não foi possível salvar. Nada foi alterado.');
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: 'useProductStock' | 'useServiceCapacity') {
    if (!settings || !canAdjust || busy) return;
    const next = !settings[key];
    const label = key === 'useProductStock' ? 'produtos' : 'serviços';
    void save({ [key]: next }, next ? `Posição de estoque ativada para ${label}.` : `Posição de estoque desativada para ${label}. Valores armazenados foram preservados.`);
  }

  function saveThreshold(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = Number(threshold);
    if (threshold.trim() === '' || !Number.isInteger(value) || value < 0 || value > 100000) {
      setNotice('');
      setThresholdInvalid(true);
      setError('Informe um número inteiro entre 0 e 100000.');
      e.currentTarget.querySelector('input')?.focus();
      return;
    }
    void save({ defaultLowThreshold: value }, 'Alerta de estoque baixo padrão atualizado. Itens com limite próprio mantêm o seu.');
  }

  return (
    <section className="prd-settings" aria-labelledby="prd-stock-settings-title">
      <header className="prd-settings-head">
        <h2 id="prd-stock-settings-title">Estoque</h2>
        <p className="prd-note">Cada opção vale para a lista e o cadastro. Desligar oculta colunas, indicadores, alertas e campos; os valores continuam guardados.</p>
      </header>
      {error && <p id="prd-stock-settings-error" className="prd-banner prd-banner-error" role="alert">{error}</p>}
      {notice && <p className="prd-banner prd-banner-success" role="status">{notice}</p>}
      {!canRead && <p className="prd-empty">Seu perfil não tem permissão para ver a configuração de estoque.</p>}
      {canRead && !settings && !loadFailed && <p className="prd-empty">Carregando configuração…</p>}
      {settings && (
        <div className="prd-settings-body">
          {canAdjust ? (
            <>
              <div className="prd-settings-row">
                <span id="prd-use-product-label">Usar posição de estoque em <b>produtos</b></span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.useProductStock}
                  aria-labelledby="prd-use-product-label"
                  className={`prd-switch${settings.useProductStock ? ' on' : ''}`}
                  disabled={!canAdjust || busy}
                  onClick={() => toggle('useProductStock')}
                >
                  <span className="prd-switch-knob" aria-hidden="true" />
                  <span className="sr-only">{settings.useProductStock ? 'Ligado' : 'Desligado'}</span>
                </button>
              </div>
              <div className="prd-settings-row">
                <span id="prd-use-service-label">Usar posição de estoque em <b>serviços</b> (vagas)</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.useServiceCapacity}
                  aria-labelledby="prd-use-service-label"
                  className={`prd-switch${settings.useServiceCapacity ? ' on' : ''}`}
                  disabled={!canAdjust || busy}
                  onClick={() => toggle('useServiceCapacity')}
                >
                  <span className="prd-switch-knob" aria-hidden="true" />
                  <span className="sr-only">{settings.useServiceCapacity ? 'Ligado' : 'Desligado'}</span>
                </button>
              </div>
              <form className="prd-settings-threshold" onSubmit={saveThreshold} noValidate>
              <label>
                Alerta de estoque baixo (padrão)
                <input
                  type="number"
                  min="0"
                  max="100000"
                  step="1"
                  value={threshold}
                  aria-invalid={thresholdInvalid || undefined}
                  aria-describedby={thresholdInvalid ? 'prd-stock-settings-error' : undefined}
                  onChange={e => {
                    setThreshold(e.target.value);
                    if (thresholdInvalid) {
                      setThresholdInvalid(false);
                      setError('');
                    }
                  }}
                />
              </label>
              <span className="muted">unidades</span>
              <button type="submit" className="primary" disabled={busy || threshold === String(settings.defaultLowThreshold)}>Salvar alerta padrão</button>
            </form>
            </>
          ) : (
            <p className="prd-note">Alerta padrão: {settings.defaultLowThreshold} unidades. Só quem tem permissão de ajuste de estoque altera esta configuração.</p>
          )}
          <p className="prd-note">A baixa automática por pedido confirmado e a integração com ERP/estoque ainda não estão disponíveis nesta versão.</p>
        </div>
      )}
    </section>
  );
}
