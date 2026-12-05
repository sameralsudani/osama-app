import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  FiArchive,
  FiBarChart2,
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiCommand,
  FiDownload,
  FiFileText,
  FiHome,
  FiPrinter,
  FiSearch,
  FiShoppingBag,
  FiTrash2,
  FiTruck,
  FiUploadCloud,
  FiRotateCcw,
  FiX,
} from 'react-icons/fi';
import * as XLSX from 'xlsx';
import categoryTags from '../electron/assets/category-tags.json';
import { getNextLanguage, localizeError, messages } from './i18n.js';
import { getImportOrders, removeUploadedCategory, uploadImportOrders, withMissingExpirationDate } from './import-queue.js';
import { cardExportRows, filePart, formatCardTxt, formatOrderDate, getCategoryLabel, hasSingleCardCategory, maskPin, parseUploadedSheet, parseUploadedTextFile, pdfFileName, txtFileName } from './utils.js';
import './App.css';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const navigation = [
  { id: 'home', icon: FiHome },
  { id: 'inventory', icon: FiArchive },
  { id: 'bulkSale', icon: FiShoppingBag },
  { id: 'bulkReturn', icon: FiRotateCcw },
  { id: 'import', icon: FiUploadCloud },
  { id: 'orders', icon: FiFileText },
  { id: 'suppliers', icon: FiTruck },
  { id: 'sales', icon: FiShoppingBag },
  { id: 'reports', icon: FiBarChart2 },
];

const csvValue = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const encodeBase64 = (value) => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
};

function CopyableIdentifier({ value, label, className, t, onCopy }) {
  const [copied, setCopied] = useState(null);
  const popupRef = useRef(null);

  useEffect(() => {
    if (!copied) return undefined;
    const timeout = setTimeout(() => setCopied(null), 3000);
    return () => clearTimeout(timeout);
  }, [copied]);

  useLayoutEffect(() => {
    if (!copied) return;
    const popup = popupRef.current;
    popup.style.bottom = '';
    popup.style.top = '';
    popup.style.left = '';
    const table = popup.closest('.table-scroll').getBoundingClientRect();
    const content = popup.closest('.page-content')?.getBoundingClientRect();
    const bounds = {
      left: Math.max(0, table.left, content?.left ?? 0),
      right: Math.min(window.innerWidth, table.right, content?.right ?? window.innerWidth),
      top: Math.max(0, table.top, content?.top ?? 0),
    };
    const rect = popup.getBoundingClientRect();
    if (rect.top < bounds.top) {
      popup.style.bottom = 'auto';
      popup.style.top = 'calc(100% + 5px)';
    }
    const offset = Math.max(0, bounds.left - rect.left) - Math.max(0, rect.right - bounds.right);
    if (offset) popup.style.left = `calc(50% + ${offset}px)`;
  }, [copied]);

  return (
    <span className="copyable-identifier">
      <button type="button" className={`copy-identifier ${className}`} dir="ltr"
        title={t.copyIdentifier(label)} aria-label={`${t.copyIdentifier(label)}: ${value}`}
        onClick={async () => { setCopied(null); if (await onCopy(value)) setCopied({}); }}>{value}</button>
      <span ref={popupRef} className="copy-confirmation" role="status" aria-live="polite" dir="auto">{copied && t.identifierCopied}</span>
    </span>
  );
}

function App() {
  const [language, setLanguage] = useState('ar');
  const t = messages[language];
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const [activePage, setActivePage] = useState('home');
  const [appVersion, setAppVersion] = useState(null);
  const [versionError, setVersionError] = useState(false);
  const [cards, setCards] = useState([]);
  const [totalCards, setTotalCards] = useState(0);
  const [dashboard, setDashboard] = useState({ total: 0, available: 0, sold: 0, soldToday: 0, categories: [] });
  const [sales, setSales] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [orderSupplier, setOrderSupplier] = useState('');
  const [orderOffset, setOrderOffset] = useState(0);
  const [orderPageSize, setOrderPageSize] = useState(25);
  const orderPageOffset = Math.min(orderOffset, Math.max(0, Math.ceil(orders.length / orderPageSize) - 1) * orderPageSize);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const ordersRequest = useRef(0);
  const [orderAction, setOrderAction] = useState(null);
  const [orderActionError, setOrderActionError] = useState('');
  const [orderFiles, setOrderFiles] = useState([]);
  const [orderExpirationDate, setOrderExpirationDate] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierStatus, setSupplierStatus] = useState('');
  const [supplierOffset, setSupplierOffset] = useState(0);
  const [supplierPageSize, setSupplierPageSize] = useState(25);
  const matchingSuppliers = useMemo(() => suppliers.filter((supplier) =>
    supplier.name.toLocaleLowerCase().includes(supplierSearch.trim().toLocaleLowerCase()) &&
    (!supplierStatus || supplier.active === (supplierStatus === 'active'))),
  [suppliers, supplierSearch, supplierStatus]);
  const supplierPageOffset = Math.min(supplierOffset, Math.max(0, Math.ceil(matchingSuppliers.length / supplierPageSize) - 1) * supplierPageSize);
  const [loadingSuppliers, setLoadingSuppliers] = useState(false);
  const suppliersRequest = useRef(0);
  const [supplierForm, setSupplierForm] = useState(null);
  const [supplierToToggle, setSupplierToToggle] = useState(null);
  const [supplierError, setSupplierError] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [salesSearch, setSalesSearch] = useState('');
  const [salesOffset, setSalesOffset] = useState(0);
  const [salesPageSize, setSalesPageSize] = useState(25);
  const [saleCardsOffset, setSaleCardsOffset] = useState(0);
  const [saleCardsPageSize, setSaleCardsPageSize] = useState(25);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const inventoryRequest = useRef(0);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [automaticBackup, setAutomaticBackup] = useState(null);
  const [configuringBackup, setConfiguringBackup] = useState(false);
  const [loadingImportFiles, setLoadingImportFiles] = useState(false);
  const [uploadingAll, setUploadingAll] = useState(false);
  const uploadingAllRef = useRef(false);
  const [importStatuses, setImportStatuses] = useState(() => new Map());
  const [completedImports, setCompletedImports] = useState(() => new Map());
  const [resetQueueConfirmation, setResetQueueConfirmation] = useState(false);
  const [duplicateReview, setDuplicateReview] = useState(null);
  const [duplicateSearch, setDuplicateSearch] = useState('');
  const [duplicateOffset, setDuplicateOffset] = useState(0);
  const [notice, setNotice] = useState(null);
  const [copyNotice, setCopyNotice] = useState(null);
  const [importRows, setImportRows] = useState([]);
  const [importBatches, setImportBatches] = useState(() => new Map());
  const [importExpirationDates, setImportExpirationDates] = useState(() => new Map());
  const [importMetadata, setImportMetadata] = useState({ supplierId: '' });
  const [pastedText, setPastedText] = useState('');
  const [pasteCategory, setPasteCategory] = useState('');
  const nextImportRowId = useRef(0);
  const importOrders = useMemo(() => getImportOrders(importRows, importBatches), [importRows, importBatches]);
  const matchingDuplicates = useMemo(() => {
    if (!duplicateReview) return [];
    const query = duplicateSearch.trim().toLowerCase();
    return duplicateReview.cards.filter((card) =>
      card.serial.toLowerCase().includes(query) || card.cardId.toLowerCase().includes(query));
  }, [duplicateReview, duplicateSearch]);
  const [saleDialogOpen, setSaleDialogOpen] = useState(false);
  const [saleForm, setSaleForm] = useState({ company: '', source: '', saleDate: today() });
  const [pendingSaleExport, setPendingSaleExport] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const [saleCards, setSaleCards] = useState([]);
  const [saleCategory, setSaleCategory] = useState('');
  const [savingSale, setSavingSale] = useState(false);
  const [printingSale, setPrintingSale] = useState(false);
  const [bulkSaleForm, setBulkSaleForm] = useState({ category: '', quantity: '', company: '', source: '', saleDate: today(), exportFormat: 'pdf' });
  const [savingBulkSale, setSavingBulkSale] = useState(false);
  const [returningCard, setReturningCard] = useState(null);
  const [savingReturn, setSavingReturn] = useState(false);
  const [returnFilters, setReturnFilters] = useState({ query: '', category: '', offset: 0, pageSize: 25, range: null });
  const [returnMethod, setReturnMethod] = useState('selection');
  const [returnRangeForm, setReturnRangeForm] = useState({ type: 'serial', from: '', to: '' });
  const [returnPrintId, setReturnPrintId] = useState('');
  const [returnSingleIdentifier, setReturnSingleIdentifier] = useState('');
  const [rangeMatches, setRangeMatches] = useState(null);
  const [pendingRangeReturn, setPendingRangeReturn] = useState(null);
  const [returnIds, setReturnIds] = useState([]);
  const [bulkReturnOpen, setBulkReturnOpen] = useState(false);
  const [savingBulkReturn, setSavingBulkReturn] = useState(false);
  const rangeReturnMode = returnMethod !== 'selection';
  const isBulkReturn = activePage === 'bulkReturn';
  const cardQuery = isBulkReturn ? returnFilters.query : search;
  const cardCategory = isBulkReturn ? returnFilters.category : categoryFilter;
  const cardOffset = isBulkReturn ? returnFilters.offset : offset;
  const cardPageSize = isBulkReturn ? returnFilters.pageSize : pageSize;
  const cardReturnRange = isBulkReturn ? returnFilters.range : null;

  const toggleLanguage = () => {
    setLanguage(getNextLanguage);
  };

  const loadData = useCallback(async () => {
    if (!window.cardApp) {
      setLoading(false);
      setNotice({ type: 'error', text: t.noDesktopBridge });
      return;
    }

    const requestId = ++inventoryRequest.current;
    setLoading(true);
    try {
      if (cardReturnRange && typeof window.cardApp.returnCardsByRange !== 'function') throw new Error(t.bulkReturnRestart);
      const [summary, inventory, salesList] = await Promise.all([
        window.cardApp.getDashboard(),
        window.cardApp.listCards({
          query: cardQuery,
          status: isBulkReturn ? 'sold' : statusFilter,
          category: cardCategory,
          limit: cardPageSize,
          offset: cardOffset,
          returnRange: cardReturnRange,
        }),
        window.cardApp.listSales({ query: salesSearch, fromDate, toDate }),
      ]);
      if (requestId !== inventoryRequest.current) return;
      if (cardReturnRange && !Array.isArray(inventory.returnMatches)) throw new Error(t.bulkReturnRestart);
      const lastOffset = Math.max(0, (Math.ceil(inventory.total / cardPageSize) - 1) * cardPageSize);
      if (cardOffset > lastOffset) {
        if (isBulkReturn) setReturnFilters((current) => ({ ...current, offset: lastOffset }));
        else setOffset(lastOffset);
        return;
      }
      setDashboard({
        ...summary,
        total: summary.total || 0,
        available: summary.available || 0,
        sold: summary.sold || 0,
        soldToday: summary.soldToday || 0,
      });
      setCards(inventory.cards);
      setTotalCards(inventory.total);
      setSales(salesList);
      if (isBulkReturn) setRangeMatches(cardReturnRange ? inventory.returnMatches : null);
    } catch (error) {
      if (requestId !== inventoryRequest.current) return;
      if (cardReturnRange) setRangeMatches(null);
      console.error('Unable to load card inventory', error);
      setNotice({ type: 'error', text: t.loadFailed(localizeError(error, language)) });
    } finally {
      if (requestId === inventoryRequest.current) setLoading(false);
    }
  }, [cardCategory, cardOffset, cardPageSize, cardQuery, cardReturnRange, fromDate, isBulkReturn, language, salesSearch, statusFilter, t, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadOrders = useCallback(async () => {
    const requestId = ++ordersRequest.current;
    setLoadingOrders(true);
    try {
      if (typeof window.cardApp?.listOrders !== 'function') throw new Error(t.ordersRestart);
      const result = await window.cardApp.listOrders({
        query: orderSearch, status: orderStatus, supplierId: orderSupplier ? Number(orderSupplier) : null,
      });
      if (requestId === ordersRequest.current) setOrders(result);
    } catch (error) {
      if (requestId !== ordersRequest.current) return;
      console.error('Unable to load supplier orders', error);
      setOrders([]);
      setNotice({ type: 'error', text: t.orderFailed(localizeError(error, language)) });
    } finally {
      if (requestId === ordersRequest.current) setLoadingOrders(false);
    }
  }, [language, orderSearch, orderStatus, orderSupplier, t]);

  useEffect(() => {
    if (activePage === 'orders') loadOrders();
  }, [activePage, loadOrders]);

  const loadSuppliers = useCallback(async () => {
    const requestId = ++suppliersRequest.current;
    setLoadingSuppliers(true);
    try {
      if (typeof window.cardApp?.listSuppliers !== 'function') throw new Error(t.suppliersRestart);
      const result = await window.cardApp.listSuppliers();
      if (requestId !== suppliersRequest.current) return;
      setSuppliers(result);
      setImportMetadata((current) => current.supplierId && !result.some((supplier) =>
        supplier.id === Number(current.supplierId) && supplier.active) ? { supplierId: '' } : current);
    } catch (error) {
      if (requestId !== suppliersRequest.current) return;
      console.error('Unable to load suppliers', error);
      setSuppliers([]);
      setNotice({ type: 'error', text: t.suppliersLoadFailed(localizeError(error, language)) });
    } finally {
      if (requestId === suppliersRequest.current) setLoadingSuppliers(false);
    }
  }, [language, t]);

  useEffect(() => {
    if (['suppliers', 'import', 'orders'].includes(activePage)) loadSuppliers();
  }, [activePage, loadSuppliers]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
    document.title = t.documentTitle;
  }, [direction, language, t]);

  useEffect(() => {
    setSalesOffset(0);
  }, [salesSearch, fromDate, toDate]);

  useEffect(() => {
    setOrderOffset(orderPageOffset);
  }, [orderPageOffset]);

  useEffect(() => {
    setSupplierOffset(supplierPageOffset);
  }, [supplierPageOffset]);

  useEffect(() => {
    const beforePrint = () => flushSync(() => setPreparingPrint(true));
    const afterPrint = () => setPreparingPrint(false);
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, []);

  useEffect(() => {
    if (!window.cardApp) return undefined;
    let active = true;
    const loadVersion = async () => {
      try {
        if (typeof window.cardApp.getVersion !== 'function') throw new Error('App version bridge is unavailable.');
        const version = await window.cardApp.getVersion();
        if (typeof version !== 'string' || !version.trim()) throw new Error('App version is invalid.');
        if (active) setAppVersion(version);
      } catch (error) {
        console.error('Unable to load app version', error);
        if (active) setVersionError(true);
      }
    };
    void loadVersion();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (notice?.type !== 'success') return undefined;
    const timeout = setTimeout(() => {
      setNotice((current) => current === notice ? null : current);
    }, 5000);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!window.cardApp) return undefined;
    if (typeof window.cardApp.getAutomaticBackupStatus !== 'function' ||
        typeof window.cardApp.onAutomaticBackupStatus !== 'function') {
      setAutomaticBackup({ restartRequired: true });
      return undefined;
    }
    let active = true;
    let receivedUpdate = false;
    const unsubscribe = window.cardApp.onAutomaticBackupStatus((status) => {
      receivedUpdate = true;
      if (active) setAutomaticBackup(status);
    });
    window.cardApp.getAutomaticBackupStatus().then((status) => {
      if (active && !receivedUpdate) setAutomaticBackup(status);
    }).catch((error) => {
      console.error('Unable to load automatic backup status', error);
      if (active && !receivedUpdate) setAutomaticBackup({ error: error.message });
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  const reportByCompany = useMemo(() => {
    const groups = new Map();
    sales.forEach((sale) => {
      const entry = groups.get(sale.company) || { company: sale.company, transactions: 0, cards: 0 };
      entry.transactions += 1;
      entry.cards += sale.count;
      groups.set(sale.company, entry);
    });
    return [...groups.values()].sort((a, b) => b.cards - a.cards);
  }, [sales]);
  const selectedSaleRecord = useMemo(
    () => sales.find((sale) => sale.id === selectedSale),
    [sales, selectedSale]
  );
  const saleCategories = useMemo(() => [...new Set(saleCards.map((card) => card.category))], [saleCards]);
  const visibleSaleCards = saleCategories.length > 1
    ? (saleCategory ? saleCards.filter((card) => card.category === saleCategory) : [])
    : saleCards;
  const salesPageOffset = Math.min(salesOffset, Math.max(0, Math.ceil(sales.length / salesPageSize) - 1) * salesPageSize);
  const saleCardsPageOffset = Math.min(saleCardsOffset, Math.max(0, Math.ceil(visibleSaleCards.length / saleCardsPageSize) - 1) * saleCardsPageSize);

  const flash = (type, text) => setNotice({ type, text });

  const copyIdentifier = async (value) => {
    try {
      if (typeof window.cardApp?.copyIdentifier !== 'function') throw new Error('Clipboard bridge is unavailable.');
      await window.cardApp.copyIdentifier(value);
      setCopyNotice(null);
      return true;
    } catch (error) {
      console.error('Unable to copy identifier', error);
      setCopyNotice({ type: 'error', text: t.identifierCopyFailed });
      return false;
    }
  };

  const renderIdentifier = (value, label, className = '') => value ? (
    <CopyableIdentifier key={value} value={value} label={label} className={className} t={t} onCopy={copyIdentifier} />
  ) : '—';

  const backupDatabase = async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      if (typeof window.cardApp.backupDatabase !== 'function') throw new Error(t.backupRestart);
      const result = await window.cardApp.backupDatabase();
      if (!result.canceled) {
        if (typeof result.filePath !== 'string' || !result.filePath) throw new Error(t.backupInvalidResult);
        flash('success', t.backupSaved(result.filePath));
      }
    } catch (error) {
      console.error('Unable to back up database', error);
      flash('error', t.backupFailed(localizeError(error, language)));
    } finally {
      setBackingUp(false);
    }
  };

  const restoreDatabase = async () => {
    if (restoring || backingUp || resetting) return;
    setRestoring(true);
    try {
      if (typeof window.cardApp?.restoreDatabase !== 'function') throw new Error(t.restoreRestart);
      const result = await window.cardApp.restoreDatabase(language);
      if (!result.canceled) flash('warning', t.restoreRestarting);
    } catch (error) {
      console.error('Unable to restore database', error);
      flash('error', t.restoreFailed(localizeError(error, language)));
    } finally {
      setRestoring(false);
    }
  };

  const resetDatabase = async () => {
    if (resetting || backingUp || restoring || configuringBackup || automaticBackup?.running) return;
    setResetting(true);
    try {
      if (typeof window.cardApp?.resetDatabase !== 'function') throw new Error(t.resetRestart);
      const result = await window.cardApp.resetDatabase(language);
      if (!result.canceled) flash('warning', t.resetRestarting);
    } catch (error) {
      console.error('Unable to reset database', error);
      flash('error', t.resetFailed(localizeError(error, language)));
    } finally {
      setResetting(false);
    }
  };

  const configureAutomaticBackup = async () => {
    if (configuringBackup || backingUp || restoring || resetting || automaticBackup?.running) return;
    setConfiguringBackup(true);
    try {
      if (typeof window.cardApp?.configureAutomaticBackup !== 'function') throw new Error(t.backupRestart);
      const result = await window.cardApp.configureAutomaticBackup();
      if (!result.canceled) setAutomaticBackup(result.status);
    } catch (error) {
      console.error('Unable to configure automatic backup', error);
      flash('error', t.automaticBackupFailed(localizeError(error, language)));
    } finally {
      setConfiguringBackup(false);
    }
  };

  const parseFile = async (file) => {
    const extension = file.name.split('.').pop()?.toLowerCase();
    let rows = [];
    if (extension === 'txt' || extension === 'csv') {
      rows = parseUploadedTextFile(await file.text(), file.name).rows;
    } else if (['xls', 'xlsx'].includes(extension)) {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
      rows = workbook.SheetNames.flatMap((sheetName) =>
        parseUploadedSheet(workbook.Sheets[sheetName]).rows
      );
    } else {
      throw new Error(t.unsupportedFile);
    }

    return rows.map((row) => {
      const [serial, pin, expiresOn, category] = row.split(',');
      return { serial, pin, expiresOn, category };
    });
  };

  const reserveImportBatch = async () => {
    try {
      const batchNumber = await window.cardApp.reserveBatchNumber();
      if (!batchNumber) throw new Error('No batch number was returned.');
      return { batchNumber };
    } catch (error) {
      console.error('Unable to generate card batch number', error);
      return { errorMessage: t.batchGenerationFailed(localizeError(error, language)) };
    }
  };

  const addImportFiles = async (event, kind) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    if (!files.length || !window.cardApp || uploadingAllRef.current) return;

    setCompletedImports(new Map());
    setImportStatuses(new Map());
    setLoadingImportFiles(true);
    setNotice(null);
    const newRows = [];
    const batches = new Map(importBatches);
    for (const file of files) {
      let cards = [];
      let errorMessage = '';

      try {
        cards = await parseFile(file);
        if (!cards.length) errorMessage = t.noValidCardsInFile(file.name);
        else if (cards.some((card) => !card.category)) {
          cards = [];
          errorMessage = t.missingFileCategory;
        }
      } catch (error) {
        errorMessage = error.message === 'Unsupported file format.'
          ? t.unsupportedFile
          : localizeError(error, language);
      }

      for (const category of new Set(cards.map((card) => card.category))) {
        if (!batches.has(category)) batches.set(category, await reserveImportBatch());
      }

      newRows.push({
        id: ++nextImportRowId.current,
        file,
        kind,
        cards,
        errorMessage,
      });
    }

    setImportRows((current) => [...current, ...newRows]);
    setImportBatches(batches);
    setLoadingImportFiles(false);
  };

  const retryImportBatch = async (category) => {
    if (uploadingAllRef.current) return;
    setLoadingImportFiles(true);
    const batch = await reserveImportBatch();
    setImportBatches((current) => new Map(current).set(category, batch));
    setImportStatuses((current) => {
      const next = new Map(current);
      next.delete(category);
      return next;
    });
    setLoadingImportFiles(false);
  };

  const addPastedContent = async (event) => {
    event.preventDefault();
    if (loadingImportFiles || uploadingAllRef.current || !window.cardApp) return;
    if (!pastedText.trim() || !pasteCategory) {
      flash('error', t.pasteContentRequired);
      return;
    }

    setLoadingImportFiles(true);
    setNotice(null);
    try {
      const { rows } = parseUploadedTextFile(pastedText, '', pasteCategory);
      if (!rows.length) {
        flash('error', t.noValidPastedCards);
        return;
      }
      const cards = rows.map((row) => {
        const [serial, pin, expiresOn, category] = row.split(',');
        return { serial, pin, expiresOn, category };
      });
      const batches = new Map(importBatches);
      if (!batches.has(pasteCategory)) batches.set(pasteCategory, await reserveImportBatch());
      setCompletedImports(new Map());
      setImportStatuses(new Map());
      setImportRows((current) => [...current, {
        id: ++nextImportRowId.current,
        file: { name: t.pastedContent },
        kind: 'paste',
        cards,
        errorMessage: '',
      }]);
      setImportBatches(batches);
      setPastedText('');
      flash('warning', t.pastedCardsPrepared(cards.length));
    } catch (error) {
      console.error('Unable to prepare pasted cards', error);
      flash('error', t.importFailed(localizeError(error, language)));
    } finally {
      setLoadingImportFiles(false);
    }
  };

  const uploadAllImports = async () => {
    if (!importOrders.length || !window.cardApp || uploadingAllRef.current || loadingImportFiles) return;
    uploadingAllRef.current = true;
    setUploadingAll(true);
    setNotice(null);
    try {
      const succeeded = await uploadImportOrders(importOrders, async (row) => {
        if (row.errorMessage) throw new Error(row.errorMessage);
        if (!row.batchNumber) throw new Error(t.batchMissing);
        if (row.hasPastedContent && !importMetadata.supplierId) throw new Error(t.pasteSupplierRequired);
        if (typeof window.cardApp.listSuppliers !== 'function') throw new Error(t.suppliersRestart);
        const cards = withMissingExpirationDate(row.cards, importExpirationDates.get(row.category) || '');
        const result = await window.cardApp.importCards(cards, {
          ...importMetadata,
          supplierId: importMetadata.supplierId ? Number(importMetadata.supplierId) : null,
          batch: row.batchNumber,
        });
        setCompletedImports((current) => new Map(current).set(row.category, row));
        setImportRows((current) => removeUploadedCategory(current, row.category));
        setImportBatches((current) => {
          const next = new Map(current);
          next.delete(row.category);
          return next;
        });
        setImportExpirationDates((current) => {
          const next = new Map(current);
          next.delete(row.category);
          return next;
        });
        return result;
      }, (row, status) => {
        if (status.state === 'failed') console.error(`Unable to import category ${row.category}`, status.error);
        setImportStatuses((current) => new Map(current).set(row.category, status));
      });
      if (succeeded) {
        setSelectedIds([]);
        setOffset(0);
        await loadData();
      }
    } finally {
      uploadingAllRef.current = false;
      setUploadingAll(false);
    }
  };

  const removeImportRow = (rowId) => {
    if (uploadingAllRef.current || loadingImportFiles) return;
    const remaining = importRows.filter((row) => row.id !== rowId);
    const categories = new Set(remaining.flatMap((row) => row.cards.map((card) => card.category)));
    setImportRows(remaining);
    setImportBatches((current) => new Map([...current].filter(([category]) => categories.has(category))));
    setImportExpirationDates((current) => new Map([...current].filter(([category]) => categories.has(category))));
    setCompletedImports(new Map());
    setImportStatuses(new Map());
  };

  const resetImportQueue = () => {
    if (uploadingAllRef.current || loadingImportFiles) return;
    setImportRows([]);
    setImportBatches(new Map());
    setImportExpirationDates(new Map());
    setImportStatuses(new Map());
    setCompletedImports(new Map());
    setDuplicateReview(null);
    setDuplicateSearch('');
    setDuplicateOffset(0);
    setResetQueueConfirmation(false);
  };

  const confirmOrderAction = async (event) => {
    event.preventDefault();
    if (savingOrder || !orderAction) return;
    setSavingOrder(true);
    setOrderActionError('');
    try {
      const { order, kind } = orderAction;
      if (kind === 'fulfill') {
        if (typeof window.cardApp.fulfillOrder !== 'function') throw new Error(t.ordersRestart);
        const receivedCards = [];
        for (const file of orderFiles) {
          const parsed = await parseFile(file);
          if (!parsed.length) throw new Error(t.noValidCardsInFile(file.name));
          for (const card of parsed) receivedCards.push(card);
        }
        await window.cardApp.fulfillOrder(order.id, withMissingExpirationDate(receivedCards, orderExpirationDate));
        setSelectedIds([]);
        setOffset(0);
        await loadData();
      } else if (kind === 'delete') {
        if (typeof window.cardApp.deleteOrder !== 'function') throw new Error(t.ordersRestart);
        const result = await window.cardApp.deleteOrder(order.id, order.linkedCardCount);
        setSelectedIds([]);
        setReturnIds([]);
        setRangeMatches(null);
        setPendingRangeReturn(null);
        setOffset(0);
        setOrderAction(null);
        flash('success', t.orderDeleted(order.orderNumber, result.deletedCards));
        await Promise.all([loadOrders(), loadData()]);
        if (selectedSale) await openSaleDetails(selectedSale);
        return;
      } else {
        if (typeof window.cardApp.cancelOrder !== 'function') throw new Error(t.ordersRestart);
        await window.cardApp.cancelOrder(order.id);
      }
      setOrderAction(null);
      setOrderFiles([]);
      setOrderExpirationDate('');
      await loadOrders();
      flash('success', kind === 'fulfill' ? t.orderFulfilled(order.orderNumber) : t.orderCancelledMessage(order.orderNumber));
    } catch (error) {
      console.error('Unable to update supplier order', error);
      if (orderAction.kind === 'delete') await loadOrders();
      setOrderActionError(t.orderFailed(localizeError(error, language)));
    } finally {
      setSavingOrder(false);
    }
  };

  const openOrderAction = (order, kind) => {
    if (kind === 'delete' && (typeof window.cardApp?.deleteOrder !== 'function' ||
        !Number.isSafeInteger(order.linkedCardCount))) {
      flash('error', t.ordersRestart);
      return;
    }
    setOrderFiles([]);
    setOrderExpirationDate('');
    setOrderActionError('');
    setOrderAction({ order, kind });
  };

  const openSupplierForm = (supplier = null) => {
    setSupplierError('');
    setSupplierForm(supplier
      ? { id: supplier.id, name: supplier.name, contact: supplier.contact, notes: supplier.notes }
      : { name: '', contact: '', notes: '' });
  };

  const submitSupplier = async (event) => {
    event.preventDefault();
    if (savingSupplier) return;
    setSavingSupplier(true);
    setSupplierError('');
    try {
      if (typeof window.cardApp.saveSupplier !== 'function') throw new Error(t.suppliersRestart);
      await window.cardApp.saveSupplier(supplierForm);
      setSupplierForm(null);
      flash('success', t.supplierSaved);
      await Promise.all([loadSuppliers(), loadData()]);
    } catch (error) {
      console.error('Unable to save supplier', error);
      setSupplierError(t.supplierFailed(localizeError(error, language)));
    } finally {
      setSavingSupplier(false);
    }
  };

  const confirmSupplierToggle = async (event) => {
    event.preventDefault();
    if (savingSupplier || !supplierToToggle) return;
    setSavingSupplier(true);
    setSupplierError('');
    try {
      if (typeof window.cardApp.setSupplierActive !== 'function') throw new Error(t.suppliersRestart);
      await window.cardApp.setSupplierActive(supplierToToggle.id, !supplierToToggle.active);
      setSupplierToToggle(null);
      flash('success', t.supplierStatusSaved);
      await loadSuppliers();
    } catch (error) {
      console.error('Unable to change supplier status', error);
      setSupplierError(t.supplierFailed(localizeError(error, language)));
    } finally {
      setSavingSupplier(false);
    }
  };

  const exportOrderSummary = async (order) => {
    if (savingOrder) return;
    setSavingOrder(true);
    try {
      const row = {
        OrderID: order.orderNumber, Company: order.company, Category: getCategoryLabel(order.category),
        Quantity: order.quantity, OrderDate: order.orderDate, CreatedAtUTC: order.createdAtUtc || '', Status: order.status, Batch: order.batch,
      };
      const text = [Object.keys(row).map(csvValue).join(','), Object.values(row).map(csvValue).join(',')].join('\r\n');
      const result = await window.cardApp.saveFile({
        fileName: `${filePart(order.company)}_${order.orderNumber}_summary.csv`,
        extension: 'csv', data: encodeBase64(text),
      });
      if (!result.canceled) flash('success', t.fileSaved('CSV'));
    } catch (error) {
      console.error('Unable to export supplier order summary', error);
      flash('error', t.exportFailed(localizeError(error, language)));
    } finally {
      setSavingOrder(false);
    }
  };

  const saveCardsFile = async (format, exportCards, sale = null) => {
    if (!exportCards.length || !window.cardApp) {
      flash('warning', t.exportSelectionRequired);
      return 'failed';
    }
    if (!hasSingleCardCategory(exportCards)) {
      flash('error', t.errors.singleCardCategory);
      return 'failed';
    }
    try {
      const stem = [
        sale?.company,
        sale?.source,
        sale?.fileNumber,
        sale?.saleDate || today(),
      ].filter(Boolean).map(filePart).join('_') || `cards_${today()}`;

      if (format === 'pdf') {
        const result = await window.cardApp.savePdf({
          fileName: pdfFileName(exportCards, sale?.company),
          title: sale ? t.pdfSaleTitle(sale.company, sale.fileNumber) : t.cardList,
          sale,
          cards: exportCards,
          language,
        });
        if (result.canceled) return 'canceled';
        flash('success', t.pdfSaved);
        return 'saved';
      }

      let data;
      if (format === 'txt') {
        data = encodeBase64(formatCardTxt(exportCards));
      } else if (format === 'xlsx') {
        const rows = cardExportRows(exportCards, sale || {});
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Cards');
        data = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
      } else {
        const rows = cardExportRows(exportCards, sale || {});
        const text = [
          Object.keys(rows[0]).map(csvValue).join(','),
          ...rows.map((row) => Object.values(row).map(csvValue).join(',')),
        ].join('\r\n');
        data = encodeBase64(text);
      }
      const result = await window.cardApp.saveFile({
        fileName: format === 'txt' ? txtFileName(exportCards, sale?.company) : `${stem}.${format}`,
        extension: format,
        data,
      });
      if (result.canceled) return 'canceled';
      flash('success', t.fileSaved(format.toUpperCase()));
      return 'saved';
    } catch (error) {
      console.error(`Unable to export ${format} file`, error);
      const message = localizeError(error, language);
      flash('error', sale ? t.saleExportFailed(message, sale.fileNumber, format.toUpperCase()) : t.exportFailed(message));
      return 'failed';
    }
  };

  const exportSelectedCards = async (format) => {
    try {
      const exportCards = await window.cardApp.getCardsByIds(selectedIds);
      if (!hasSingleCardCategory(exportCards)) throw new Error('Select cards from only one category.');
      if (format === 'pdf' || format === 'txt' || format === 'print') {
        setPendingSaleExport({ cards: exportCards, format });
        setSaleForm({ company: '', source: '', saleDate: today() });
        setSaleDialogOpen(true);
        return;
      }
      await saveCardsFile(format, exportCards);
    } catch (error) {
      console.error(`Unable to load selected cards for ${format} export`, error);
      flash('error', t.selectionLoadFailed(localizeError(error, language)));
    }
  };

  const exportSaleFile = async (format, sale, exportCards) => {
    const result = await saveCardsFile(format, exportCards, sale);
    if (result === 'saved') flash('success', t.saleExportSaved(sale.count, sale.fileNumber, format.toUpperCase()));
    else if (result === 'canceled') flash('warning', t.saleExportCanceled(sale.fileNumber, format.toUpperCase()));
  };

  const printSaleCards = async (sale, category) => {
    if (printingSale) return;
    setPrintingSale(true);
    try {
      if (typeof window.cardApp?.printSaleCategory !== 'function') throw new Error(t.printRestart);
      const result = await window.cardApp.printSaleCategory(sale.id, language, category);
      if (typeof result?.canceled !== 'boolean') throw new Error(t.printInvalidResult);
      if (result.canceled) flash('warning', t.salePrintCanceled(sale.fileNumber));
      else flash('success', t.salePrintSent(sale.fileNumber));
    } catch (error) {
      console.error('Unable to print sale cards', error);
      flash('error', t.salePrintFailed(localizeError(error, language), sale.fileNumber));
    } finally {
      setPrintingSale(false);
    }
  };

  const submitBulkSale = async (event) => {
    event.preventDefault();
    if (savingBulkSale) return;
    setSavingBulkSale(true);
    try {
      if (typeof window.cardApp.recordBulkSale !== 'function') throw new Error(t.bulkSaleRestart);
      const { sale, cards: soldCards } = await window.cardApp.recordBulkSale({
        ...bulkSaleForm, quantity: Number(bulkSaleForm.quantity),
      });
      setBulkSaleForm((current) => ({ ...current, quantity: '' }));
      const soldIds = new Set(soldCards.map((card) => card.id));
      setSelectedIds((current) => current.filter((id) => !soldIds.has(id)));
      await loadData();
      await exportSaleFile(bulkSaleForm.exportFormat, sale, soldCards);
    } catch (error) {
      console.error('Unable to record bulk card sale', error);
      flash('error', t.saleFailed(localizeError(error, language)));
    } finally {
      setSavingBulkSale(false);
    }
  };

  const toggleCardIds = (ids, setSelection) => {
    if (!ids.length) return;
    setSelection((current) => ids.every((id) => current.includes(id))
      ? current.filter((id) => !ids.includes(id))
      : [...new Set([...current, ...ids])]);
  };

  const submitSale = async (event) => {
    event.preventDefault();
    if (savingSale) return;
    setSavingSale(true);
    const cardsToExport = pendingSaleExport?.cards;
    const format = pendingSaleExport?.format;
    try {
      if (format === 'print' && typeof window.cardApp?.printSaleCategory !== 'function') throw new Error(t.printRestart);
      const selectedCards = cardsToExport || await window.cardApp.getCardsByIds(selectedIds);
      if (!hasSingleCardCategory(selectedCards)) throw new Error('Select cards from only one category.');
      const result = await window.cardApp.recordSale({
        cardIds: cardsToExport ? cardsToExport.map((card) => card.id) : selectedIds,
        exportFormat: format === 'print' ? null : format || null,
        company: saleForm.company,
        source: saleForm.source,
        saleDate: saleForm.saleDate,
      });
      setSelectedIds([]);
      setSaleDialogOpen(false);
      setPendingSaleExport(null);
      setSaleForm({ company: '', source: '', saleDate: today() });
      await loadData();
      if (cardsToExport) {
        const sale = {
          ...result,
          source: saleForm.source,
        };
        if (format === 'print') await printSaleCards(sale);
        else await exportSaleFile(format, sale, cardsToExport.map((card) => ({ ...card, status: 'sold' })));
      } else {
        flash('success', t.saleSaved(result.count, result.fileNumber));
      }
    } catch (error) {
      console.error('Unable to record card sale', error);
      flash('error', t.saleFailed(localizeError(error, language)));
    } finally {
      setSavingSale(false);
    }
  };

  const openSaleDetails = async (saleId) => {
    try {
      const details = await window.cardApp.getSaleCards(saleId);
      if (!details) throw new Error(t.saleNotFound);
      if (saleId !== selectedSale) {
        setSaleCategory('');
        setSaleCardsOffset(0);
      }
      setSelectedSale(saleId);
      setSaleCards(details.cards);
    } catch (error) {
      console.error('Unable to load sale cards', error);
      flash('error', t.saleLoadFailed(localizeError(error, language)));
    }
  };

  const setSaleDateFilter = (setter, value) => {
    setter(value);
  };

  const closeSaleDialog = () => {
    if (savingSale) return;
    setSaleDialogOpen(false);
    setPendingSaleExport(null);
  };

  const confirmCardReturn = async (event) => {
    event.preventDefault();
    if (!returningCard || savingReturn) return;
    setSavingReturn(true);
    try {
      await window.cardApp.returnCard(returningCard.id);
      setReturningCard(null);
      await loadData();
      if (selectedSale) await openSaleDetails(selectedSale);
      flash('success', t.cardReturned);
    } catch (error) {
      console.error('Unable to return card to inventory', error);
      flash('error', t.cardReturnFailed(localizeError(error, language)));
    } finally {
      setSavingReturn(false);
    }
  };

  const confirmBulkReturn = async (event) => {
    event.preventDefault();
    const ids = pendingRangeReturn ? pendingRangeReturn.matches.map((card) => card.id) : returnIds;
    if (!ids.length || savingBulkReturn) return;
    setSavingBulkReturn(true);
    try {
      const method = pendingRangeReturn ? 'returnCardsByRange' : 'returnCards';
      if (typeof window.cardApp[method] !== 'function') throw new Error(t.bulkReturnRestart);
      const result = await window.cardApp[method](pendingRangeReturn || ids);
      const returnedIds = new Set(ids);
      setReturnIds((current) => current.filter((id) => !returnedIds.has(id)));
      setRangeMatches(null);
      setBulkReturnOpen(false);
      setPendingRangeReturn(null);
      await loadData();
      if (selectedSale) await openSaleDetails(selectedSale);
      flash('success', t.cardsReturned(result.count));
    } catch (error) {
      if (pendingRangeReturn) {
        setRangeMatches(null);
        setBulkReturnOpen(false);
        setPendingRangeReturn(null);
      }
      console.error('Unable to return selected cards to inventory', error);
      flash('error', t.cardReturnFailed(localizeError(error, language)));
    } finally {
      setSavingBulkReturn(false);
    }
  };

  const renderCardTable = (rows, selectable = false, returnMode = false) => {
    const selection = returnMode ? returnIds : selectedIds;
    const setSelection = returnMode ? setReturnIds : setSelectedIds;
    const selectableStatus = returnMode ? 'sold' : 'available';
    const visibleIds = rows.filter((card) => card.status === selectableStatus).map((card) => card.id);
    const showActions = selectable && !returnMode;
    return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {selectable && (
              <th className="checkbox-column">
                <input
                  type="checkbox"
                  aria-label={returnMode ? t.selectAllSold : t.selectAllAvailable}
                  checked={visibleIds.length > 0 && visibleIds.every((id) => selection.includes(id))}
                  disabled={returnMode && (loading || savingBulkReturn)}
                  onChange={() => toggleCardIds(visibleIds, setSelection)}
                />
              </th>
            )}
            <th>{t.cardId}</th><th>{t.serialNumber}</th><th>{t.pin}</th>
            <th>{t.category}</th><th>{t.batch}</th><th>{t.supplierCompany}</th><th>{t.status}</th><th>{t.printId}</th>
            {showActions && <th>{t.action}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((card) => (
            <tr key={card.id}>
              {selectable && (
                <td className="checkbox-column">
                  <input
                    type="checkbox"
                    aria-label={t.selectCard(card.cardId)}
                    checked={selection.includes(card.id)}
                    disabled={card.status !== selectableStatus || (returnMode && (loading || savingBulkReturn))}
                    onChange={() => toggleCardIds([card.id], setSelection)}
                  />
                </td>
              )}
              <td>{renderIdentifier(card.cardId, t.cardId, 'card-id')}</td>
              <td className="code-cell">{renderIdentifier(card.serial, t.serialNumber)}</td>
              <td className="code-cell">
                <span className="pin-screen">{maskPin(card.pin)}</span>
                <span className="pin-print" aria-hidden="true">{card.pin}</span>
              </td>
              <td><span className="category-chip">{getCategoryLabel(card.category)}</span></td>
              <td>{renderIdentifier(card.batch, t.batch)}</td>
              <td>{card.supplier || '—'}</td>
              <td><span className={`status-pill ${card.status}`}>{t[card.status]}</span></td>
              <td className="code-cell">{renderIdentifier(card.printId, t.printId)}</td>
              {showActions && <td>{card.status === 'sold' && (
                <button className="button button-outline button-small" onClick={() => setReturningCard(card)}>{t.returnToInventory}</button>
              )}</td>}
            </tr>
          ))}
          {!rows.length && (
            <tr><td className="empty-cell" colSpan={8 + Number(selectable) + Number(showActions)}>{t.noMatchingCards}</td></tr>
          )}
        </tbody>
      </table>
    </div>
    );
  };

  const changeCardOffset = (value) => {
    if (isBulkReturn) setReturnFilters((current) => ({ ...current, offset: value }));
    else setOffset(value);
  };

  const renderPagination = () => (
    <nav className="pagination" aria-label={t.inventoryPagination}>
      <span>{t.pageRange(totalCards ? cardOffset + 1 : 0, Math.min(cardOffset + cardPageSize, totalCards), totalCards)}</span>
      <div>
        <label>{t.rowsPerPage}
          <select aria-label={t.rowsPerPage} value={cardPageSize} disabled={loading || savingBulkReturn} onChange={(event) => {
            if (isBulkReturn) setReturnFilters((current) => ({ ...current, pageSize: Number(event.target.value), offset: 0 }));
            else { setPageSize(Number(event.target.value)); setOffset(0); }
          }}>
            {[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <button className="icon-button" disabled={loading || savingBulkReturn || cardOffset === 0} onClick={() => changeCardOffset(Math.max(0, cardOffset - cardPageSize))} aria-label={t.previousPage}>{direction === 'rtl' ? <FiChevronRight /> : <FiChevronLeft />}</button>
        <label>{t.page}
          <select aria-label={t.page} value={Math.floor(cardOffset / cardPageSize)} disabled={loading || savingBulkReturn || !totalCards} onChange={(event) => changeCardOffset(Number(event.target.value) * cardPageSize)}>
            {Array.from({ length: Math.max(1, Math.ceil(totalCards / cardPageSize)) }, (_, index) => (
              <option key={index} value={index}>{t.pageNumber(index + 1, Math.max(1, Math.ceil(totalCards / cardPageSize)))}</option>
            ))}
          </select>
        </label>
        <button className="icon-button" disabled={loading || savingBulkReturn || cardOffset + cardPageSize >= totalCards} onClick={() => changeCardOffset(cardOffset + cardPageSize)} aria-label={t.nextPage}>{direction === 'rtl' ? <FiChevronLeft /> : <FiChevronRight />}</button>
      </div>
    </nav>
  );

  const renderDashboard = () => (
    <>
      <section className="welcome-panel">
        <div>
          <p className="eyebrow">{t.welcomeEyebrow}</p>
          <h2>{t.welcomeTitle}</h2>
          <p>{t.welcomeDescription}</p>
        </div>
      </section>
      <section className="stats-grid">
        <StatCard label={t.totalCards} value={dashboard.total} icon={<FiArchive />} tone="purple" />
        <StatCard label={t.availableCards} value={dashboard.available} icon={<FiCheck />} tone="green" />
        <StatCard label={t.soldCards} value={dashboard.sold} icon={<FiShoppingBag />} tone="orange" />
        <StatCard label={t.salesToday} value={dashboard.soldToday} icon={<FiBarChart2 />} tone="blue" />
      </section>
      <section className="content-grid dashboard-grid">
        <div className="panel">
          <SectionHeading title={t.inventorySummary} subtitle={t.categoryDistribution} />
          <div className="table-scroll">
            <table className="data-table compact">
              <thead><tr><th>{t.category}</th><th>{t.available}</th><th>{t.sold}</th><th>{t.total}</th></tr></thead>
              <tbody>
                {dashboard.categories.map((row) => (
                  <tr key={row.category}>
                    <td><span className="category-chip">{getCategoryLabel(row.category)}</span></td>
                    <td>{row.available}</td><td>{row.sold}</td><td className="strong">{row.available + row.sold}</td>
                  </tr>
                ))}
                {!dashboard.categories.length && <tr><td colSpan="4" className="empty-cell">{t.importToSee}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="panel">
          <SectionHeading title={t.latestSales} subtitle={t.recentSaleFiles} />
          <div className="recent-sales">
            {sales.slice(0, 5).map((sale) => (
              <button className="recent-sale" key={sale.id} onClick={() => { setActivePage('sales'); openSaleDetails(sale.id); }}>
                <span className="recent-sale-icon"><FiFileText /></span>
                <span className="recent-sale-copy"><strong>{sale.company}</strong><small>{sale.fileNumber} · {sale.saleDate}</small></span>
                <span className="recent-count">{sale.count}</span>
              </button>
            ))}
            {!sales.length && <p className="empty-message">{t.noSalesYet}</p>}
          </div>
        </div>
      </section>
      <section className="panel">
        <SectionHeading title={t.resetDatabase} subtitle={t.resetDescription} />
        <button className="button button-danger" disabled={resetting || backingUp || restoring || configuringBackup || automaticBackup?.running} onClick={resetDatabase}>
          <FiTrash2 />{resetting ? t.resetting : t.resetDatabase}
        </button>
      </section>
    </>
  );

  const renderInventory = () => (
    <>
      <PageIntro title={t.inventoryTitle} description={t.inventoryDescription} eyebrow={t.pageEyebrow} />
      <section className="panel inventory-panel">
        <div className="filter-row">
          <label className="search-field inventory-search">
            <FiSearch />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} placeholder={t.searchCard} />
          </label>
          <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setOffset(0); }} aria-label={t.status}>
            <option value="">{t.allStatuses}</option><option value="available">{t.available}</option><option value="sold">{t.sold}</option>
          </select>
          <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setOffset(0); }} aria-label={t.category}>
            <option value="">{t.allCategories}</option>
            {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
          </select>
        </div>
        {selectedIds.length > 0 && (
          <div className="selection-bar">
            <strong>{t.selectedCards(selectedIds.length)}</strong>
            <button className="button button-primary" onClick={() => setSaleDialogOpen(true)}><FiShoppingBag /> {t.recordSale}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('csv')}><FiDownload /> {t.exportCsv}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('txt')}><FiFileText /> {t.exportTxt}</button>
            <button className="button button-outline" onClick={() => exportSelectedCards('pdf')}><FiPrinter /> {t.exportPdf}</button>
            <button className="button button-outline" disabled={printingSale} onClick={() => exportSelectedCards('print')}><FiPrinter /> {t.recordSaleAndPrint}</button>
            <button className="text-button" onClick={() => setSelectedIds([])}>{t.clearSelection}</button>
          </div>
        )}
        {selectedIds.length === 0 && (
          <div className="list-toolbar">
            <span>{t.searchResults(totalCards)}</span>
          </div>
        )}
        {renderPagination()}
        {renderCardTable(cards, true)}
        {renderPagination()}
      </section>
    </>
  );

  const updateReturnRangeForm = (changes) => {
    setReturnRangeForm((current) => ({ ...current, ...changes }));
    setRangeMatches(null);
    setReturnFilters((current) => ({ ...current, range: null, offset: 0 }));
  };

  const previewReturnRange = (event) => {
    event.preventDefault();
    setNotice(null);
    setRangeMatches(null);
    const printId = returnPrintId.trim();
    const singleIdentifier = returnSingleIdentifier.trim();
    setReturnFilters((current) => ({
      ...current, query: '', category: '', offset: 0,
      range: returnMethod === 'printId'
        ? { type: 'printId', from: printId, to: printId }
        : returnMethod === 'singleSerial' || returnMethod === 'singleCardId'
        ? { type: returnMethod === 'singleSerial' ? 'serialExact' : 'cardIdExact', from: singleIdentifier, to: singleIdentifier }
        : { ...returnRangeForm, from: returnRangeForm.from.trim(), to: returnRangeForm.to.trim() },
    }));
  };

  const renderBulkReturn = () => (
    <>
      <PageIntro title={t.bulkReturnTitle} description={t.bulkReturnDescription} eyebrow={t.pageEyebrow} />
      <section className="panel inventory-panel">
        <div className="form-grid">
          <label>{t.returnMethod}
            <select aria-label={t.returnMethod} disabled={savingBulkReturn} value={returnMethod} onChange={(event) => {
              setReturnMethod(event.target.value);
              setReturnSingleIdentifier('');
              setRangeMatches(null);
              setReturnFilters((current) => ({ ...current, range: null, query: '', category: '', offset: 0 }));
            }}>
              <option value="selection">{t.selectCardsManually}</option>
              <option value="range">{t.returnByRange}</option>
              <option value="singleSerial">{t.returnBySerial}</option>
              <option value="singleCardId">{t.returnByCardId}</option>
              <option value="printId">{t.returnByPrintId}</option>
            </select>
          </label>
        </div>
        {rangeReturnMode ? (
          <form onSubmit={previewReturnRange}>
            <fieldset className="form-grid bulk-sale-fields" disabled={savingBulkReturn}>
              {returnMethod === 'printId' ? (
                <label>{t.printId}<input required dir="ltr" value={returnPrintId} onChange={(event) => {
                  setReturnPrintId(event.target.value);
                  setRangeMatches(null);
                  setReturnFilters((current) => ({ ...current, range: null, offset: 0 }));
                }} /></label>
              ) : returnMethod === 'singleSerial' || returnMethod === 'singleCardId' ? (
                <label>{returnMethod === 'singleSerial' ? t.serialNumber : t.cardId}
                  <input required dir="ltr" value={returnSingleIdentifier} onChange={(event) => {
                    setReturnSingleIdentifier(event.target.value);
                    setRangeMatches(null);
                    setReturnFilters((current) => ({ ...current, range: null, offset: 0 }));
                  }} />
                </label>
              ) : (<>
              <label>{t.rangeIdentifier}
                <select aria-label={t.rangeIdentifier} value={returnRangeForm.type} onChange={(event) => updateReturnRangeForm({ type: event.target.value, from: '', to: '' })}>
                  <option value="serial">{t.serialNumber}</option><option value="cardId">{t.cardId}</option><option value="printId">{t.printId}</option>
                </select>
              </label>
              <label>{t.rangeFrom}<input required dir="ltr" value={returnRangeForm.from} onChange={(event) => updateReturnRangeForm({ from: event.target.value })} /></label>
              <label>{t.rangeTo}<input required dir="ltr" value={returnRangeForm.to} onChange={(event) => updateReturnRangeForm({ to: event.target.value })} /></label>
              </>)}
            </fieldset>
            <div className="import-footer">
              <p>{returnMethod === 'printId' ? t.returnPrintIdNote : returnMethod === 'range' ? t.returnRangeNote : t.returnSingleNote}</p>
              <button type="submit" className="button button-outline" disabled={loading || savingBulkReturn || (returnMethod === 'printId' ? !returnPrintId.trim() : returnMethod === 'range' ? !returnRangeForm.from.trim() || !returnRangeForm.to.trim() : !returnSingleIdentifier.trim())}>{returnMethod === 'printId' ? t.previewPrintId : returnMethod === 'range' ? t.previewRange : t.previewSingle}</button>
            </div>
          </form>
        ) : (
        <>
        <div className="filter-row">
          <label className="search-field inventory-search">
            <FiSearch />
            <input disabled={savingBulkReturn} value={returnFilters.query} placeholder={t.searchCard}
              onChange={(event) => setReturnFilters({ ...returnFilters, query: event.target.value, offset: 0 })} />
          </label>
          <select aria-label={t.category} disabled={savingBulkReturn} value={returnFilters.category}
            onChange={(event) => setReturnFilters({ ...returnFilters, category: event.target.value, offset: 0 })}>
            <option value="">{t.allCategories}</option>
            {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
          </select>
        </div>
        <div className="selection-bar">
          <strong>{t.selectedCards(returnIds.length)}</strong>
          <button className="button button-primary" disabled={loading || savingBulkReturn || !returnIds.length} onClick={() => { setPendingRangeReturn(null); setBulkReturnOpen(true); }}>
            <FiRotateCcw /> {t.returnSelectedCards}
          </button>
          <button className="text-button" disabled={savingBulkReturn || !returnIds.length} onClick={() => setReturnIds([])}>{t.clearSelection}</button>
        </div>
        <p className="empty-message">{t.bulkReturnSelectionNote}</p>
        </>
        )}
        {rangeReturnMode && cardReturnRange && rangeMatches !== null && (
          <div className="selection-bar">
            <strong>{t.rangeMatchCount(rangeMatches.length)}</strong>
            <button className="button button-primary" disabled={loading || savingBulkReturn || !rangeMatches.length} onClick={() => {
              setPendingRangeReturn({ range: cardReturnRange, matches: rangeMatches });
              setBulkReturnOpen(true);
            }}><FiRotateCcw /> {t.returnAllMatches}</button>
          </div>
        )}
        {rangeReturnMode && (!cardReturnRange || rangeMatches === null) ? (
          <p className="empty-message">{returnMethod === 'printId' ? t.previewPrintIdFirst : returnMethod === 'range' ? t.previewRangeFirst : t.previewSingleFirst}</p>
        ) : (
        <>
        {renderPagination()}
        {renderCardTable(cards.filter((card) => card.status === 'sold'), !rangeReturnMode, true)}
        {renderPagination()}
        </>
        )}
      </section>
    </>
  );

  const renderBulkSale = () => {
    const available = dashboard.categories.find((item) => item.category === bulkSaleForm.category)?.available || 0;
    const quantity = Number(bulkSaleForm.quantity);
    return (
      <>
        <PageIntro title={t.bulkSaleTitle} description={t.bulkSaleDescription} eyebrow={t.pageEyebrow} />
        <form className="panel" onSubmit={submitBulkSale}>
          <fieldset className="form-grid bulk-sale-fields" disabled={savingBulkSale}>
            <label>{t.category}
              <select required value={bulkSaleForm.category} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, category: event.target.value })}>
                <option value="">{t.chooseCategory}</option>
                {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
              </select>
            </label>
            <label>{t.quantity}
              <input required type="number" min="1" step="1" max={available} value={bulkSaleForm.quantity} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, quantity: event.target.value })} />
              <small>{t.bulkSaleAvailable(available)}</small>
            </label>
            <label>{t.recipientCompany}<input required value={bulkSaleForm.company} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, company: event.target.value })} placeholder={t.buyerPlaceholder} /></label>
            <label>{t.saleSource}<input value={bulkSaleForm.source} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
            <label>{t.saleDate}<input required type="date" value={bulkSaleForm.saleDate} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, saleDate: event.target.value })} /></label>
            <label>{t.saleExportFormat}
              <select aria-label={t.saleExportFormat} value={bulkSaleForm.exportFormat} onChange={(event) => setBulkSaleForm({ ...bulkSaleForm, exportFormat: event.target.value })}>
                <option value="txt">TXT</option><option value="pdf">PDF</option>
              </select>
            </label>
          </fieldset>
          <div className="import-footer">
            <p>{t.bulkSaleNote}</p>
            <button type="submit" className="button button-primary" disabled={loading || savingBulkSale || !bulkSaleForm.category || !bulkSaleForm.company.trim() || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > available}>
              {bulkSaleForm.exportFormat === 'pdf' ? <FiPrinter /> : <FiFileText />}{savingBulkSale ? t.savingSale : t.confirmSaleAndExport(bulkSaleForm.exportFormat.toUpperCase())}
            </button>
          </div>
        </form>
      </>
    );
  };

  const renderImport = () => (
    <>
      <PageIntro title={t.importTitle} description={t.importDescription} eyebrow={t.pageEyebrow} />
      <section className="panel import-panel">
        <div className="import-file-groups">
          {[
            { kind: 'excel', title: t.excelFiles, formats: '.xls, .xlsx, .csv', accept: '.xls,.xlsx,.csv,text/csv' },
            { kind: 'text', title: t.textFiles, formats: '.txt', accept: '.txt,text/plain' },
          ].map(({ kind, title, formats, accept }) => {
            const files = importRows.filter((row) => row.kind === kind);
            return (
              <div className="import-file-group" key={kind}>
                <h3>{title}</h3>
                <label className="drop-zone">
                  <span className="drop-icon"><FiUploadCloud /></span>
                  <strong>{title}</strong>
                  <small>{formats}</small>
                  <span className="button button-outline">
                    {loadingImportFiles ? t.readingFiles : files.length ? t.selectedFiles(files.length) : t.browseFiles}
                  </span>
                  <input
                    type="file"
                    aria-label={title}
                    accept={accept}
                    multiple
                    disabled={loadingImportFiles || uploadingAll}
                    onChange={(event) => addImportFiles(event, kind)}
                  />
                </label>
                {files.length > 0 && (
                  <div className="import-file-list" aria-label={`${t.selectedFilesTitle}: ${title}`}>
                    {files.map((row) => (
                      <div className="import-file-item" key={row.id}>
                        <FiFileText />
                        <span>{row.file.name}{row.errorMessage && <small className="import-row-error">{row.errorMessage}</small>}</span>
                        <button
                          type="button"
                          className="icon-button import-file-remove"
                          aria-label={t.removeFile(row.file.name)}
                          disabled={loadingImportFiles || uploadingAll}
                          onClick={() => removeImportRow(row.id)}
                        >
                          <FiTrash2 />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div className="import-file-group">
            <h3>{t.pastedContent}</h3>
            <form onSubmit={addPastedContent}>
              <p className="paste-hint">{t.pasteInstructions}</p>
              <div className="form-grid paste-fields">
                <label>{t.category}
                  <select required disabled={loadingImportFiles || uploadingAll} value={pasteCategory} onChange={(event) => setPasteCategory(event.target.value)}>
                    <option value="">{t.chooseCategory}</option>
                    {[...new Set([...Object.keys(categoryTags), ...dashboard.categories.map((item) => item.category)])].map((category) => <option key={category} value={category}>{getCategoryLabel(category)}</option>)}
                  </select>
                </label>
              </div>
              <label className="paste-input">{t.pasteTextLabel}
                <textarea required dir="ltr" value={pastedText} disabled={loadingImportFiles || uploadingAll} onChange={(event) => setPastedText(event.target.value)} placeholder={t.pastePlaceholder} />
              </label>
              <button type="submit" className="button button-outline" disabled={loadingImportFiles || uploadingAll}>{t.addPastedContent}</button>
            </form>
            {importRows.filter((row) => row.kind === 'paste').map((row) => (
              <div className="import-file-item paste-queued" key={row.id}>
                <FiFileText />
                <span>{row.file.name}: {row.cards.length} — {getCategoryLabel(row.cards[0].category)}</span>
                <button type="button" className="icon-button import-file-remove" aria-label={t.removeFile(row.file.name)}
                  disabled={loadingImportFiles || uploadingAll} onClick={() => removeImportRow(row.id)}><FiTrash2 /></button>
              </div>
            ))}
          </div>
        </div>
        <div className="form-grid">
          <label>{t.supplierCompany}<select disabled={loadingSuppliers || uploadingAll} value={importMetadata.supplierId} onChange={(event) => setImportMetadata({ supplierId: event.target.value })}>
              <option value="">{t.supplierSelectPlaceholder}</option>
              {suppliers.filter((supplier) => supplier.active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select></label>
        </div>
        <button className="text-button" onClick={() => setActivePage('suppliers')}>{t.manageSuppliers}</button>
        <div className="import-footer">
          <p>{t.importNote}</p>
        </div>
      </section>
      <section className="panel import-queue-panel">
        <SectionHeading title={t.uploadQueueTitle} subtitle={t.uploadQueueDescription} />
        <div className="import-queue-actions">
          <button type="button" className="button button-primary"
            disabled={!importOrders.length || loadingImportFiles || uploadingAll}
            onClick={uploadAllImports}><FiUploadCloud />{uploadingAll ? t.importing : t.uploadAll}</button>
          <button type="button" className="button button-outline"
            disabled={(!importRows.length && !completedImports.size) || loadingImportFiles || uploadingAll}
            onClick={() => setResetQueueConfirmation(true)}><FiRotateCcw />{t.resetUploadQueue}</button>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.fileNames}</th>
                <th>{t.category}</th>
                <th>{t.batchNumber}</th>
                <th>{t.quantity}</th>
                <th>{t.detectedExpirationDates}</th>
                <th>{t.fallbackExpirationDate}</th>
                <th>{t.status}</th>
              </tr>
            </thead>
            <tbody>
              {[...completedImports.values(), ...importOrders].map((row) => (
                <tr key={row.category}>
                  <td><span className="strong">{row.files.join(', ')}</span></td>
                  <td>{getCategoryLabel(row.category)}</td>
                  <td>
                    <span className="code-cell">{renderIdentifier(row.batchNumber, t.batchNumber)}</span>
                    {row.errorMessage && <small className="import-row-error">{row.errorMessage}</small>}
                  </td>
                  <td>{row.cards.length}</td>
                  <td>
                    {row.expirationDates.length
                      ? row.expirationDates.map((date) => <div key={date} dir="ltr">{date}</div>)
                      : '—'}
                  </td>
                  <td>
                    {!completedImports.has(row.category) && row.cards.some((card) => !card.expiresOn) ? (
                      <label className="import-expiration">
                        <span>{t.missingExpirationCount(row.cards.filter((card) => !card.expiresOn).length)}</span>
                        <input type="date" aria-label={`${t.fallbackExpirationDate}: ${getCategoryLabel(row.category)}`} value={importExpirationDates.get(row.category) || ''}
                          disabled={loadingImportFiles || uploadingAll}
                          onChange={(event) => {
                            const value = event.target.value;
                            setImportExpirationDates((current) => new Map(current).set(row.category, value));
                          }} />
                      </label>
                    ) : '—'}
                  </td>
                  <td>
                    <div className={`import-progress ${importStatuses.get(row.category)?.state || ''}`} role="status">
                      {importStatuses.get(row.category)?.state === 'uploading' && <span className="import-spinner" aria-hidden="true" />}
                      {importStatuses.get(row.category)?.state === 'completed'
                        ? <span>
                          {t.uploadCompleted} {t.importAdded(importStatuses.get(row.category).result.inserted)}{' '}
                          <span className={importStatuses.get(row.category).result.duplicates ? 'import-skipped' : undefined}>{t.importDuplicates(importStatuses.get(row.category).result.duplicates)}</span>{' '}
                          <span className={importStatuses.get(row.category).result.invalid ? 'import-skipped' : undefined}>{t.importInvalid(importStatuses.get(row.category).result.invalid)}</span>
                        </span>
                        : importStatuses.get(row.category)?.state === 'failed'
                          ? t.importFailed(localizeError(importStatuses.get(row.category).error, language))
                          : importStatuses.get(row.category)?.state === 'uploading'
                            ? t.importing
                            : row.errorMessage ? t.uploadNeedsAttention : t.uploadPending}
                    </div>
                    {importStatuses.get(row.category)?.state === 'completed' && importStatuses.get(row.category).result.duplicates > 0 && (
                      Array.isArray(importStatuses.get(row.category).result.duplicateCards)
                        && importStatuses.get(row.category).result.duplicateCards.length === importStatuses.get(row.category).result.duplicates
                        ? <button type="button" className="button button-outline button-small"
                          onClick={() => {
                            setDuplicateSearch('');
                            setDuplicateOffset(0);
                            setDuplicateReview({ category: row.category, cards: importStatuses.get(row.category).result.duplicateCards });
                          }}>{t.reviewDuplicates}</button>
                        : <div className="import-row-error">{t.duplicateReviewUnavailable}</div>
                    )}
                    {row.errorMessage && (
                      <button type="button" className="button button-outline button-small"
                        disabled={loadingImportFiles || uploadingAll}
                        onClick={() => retryImportBatch(row.category)}>{t.retry}</button>
                    )}
                  </td>
                </tr>
              ))}
              {!importOrders.length && !completedImports.size && (
                <tr><td colSpan="7" className="empty-cell">{t.noImportFiles}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section className="info-panel"><FiCommand /><span><strong>{t.localDatabase}</strong> {t.localDatabaseNote}</span></section>
    </>
  );

  const renderSalesTable = (rows) => (
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>{t.saleFilePrintId}</th><th>{t.company}</th><th>{t.saleSource}</th><th>{t.category}</th><th>{t.date}</th><th>{t.cardCount}</th><th>{t.saleExportFormat}</th><th>{t.action}</th></tr></thead>
        <tbody>
          {rows.map((sale) => (
            <tr key={sale.id} className={selectedSale === sale.id ? 'selected-row' : ''}>
              <td className="code-cell">{sale.fileNumber}</td><td className="strong">{sale.company}</td><td>{sale.source || '—'}</td>
              <td>{Array.isArray(sale.categories) ? sale.categories.map(getCategoryLabel).join(', ') || '—' : t.salesCategoryRestart}</td>
              <td>{sale.saleDate}</td><td>{sale.count}</td>
              <td>{sale.exportFormat?.toUpperCase() || '—'}</td>
              <td><button className="button button-small button-outline" onClick={() => openSaleDetails(sale.id)}>{t.viewDetails}</button></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan="8" className="empty-cell">{t.noSalesInRange}</td></tr>}
        </tbody>
      </table>
    </div>
  );

  const renderListPagination = (total, offset, size, setPageOffset, setSize, label, sizeLabel) => {
    const pages = Math.max(1, Math.ceil(total / size));
    return (
      <nav className="pagination" aria-label={label}>
        <span>{t.pageRange(total ? offset + 1 : 0, Math.min(offset + size, total), total)}</span>
        <div>
          <label>{sizeLabel}
            <select value={size} onChange={(event) => { setSize(Number(event.target.value)); setPageOffset(0); }}>
              {[25, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <button type="button" className="icon-button" disabled={offset === 0} onClick={() => setPageOffset(Math.max(0, offset - size))} aria-label={t.previousPage}>{direction === 'rtl' ? <FiChevronRight /> : <FiChevronLeft />}</button>
          <label>{t.page}
            <select value={Math.floor(offset / size)} disabled={!total} onChange={(event) => setPageOffset(Number(event.target.value) * size)}>
              {Array.from({ length: pages }, (_, index) => <option key={index} value={index}>{t.pageNumber(index + 1, pages)}</option>)}
            </select>
          </label>
          <button type="button" className="icon-button" disabled={offset + size >= total} onClick={() => setPageOffset(offset + size)} aria-label={t.nextPage}>{direction === 'rtl' ? <FiChevronLeft /> : <FiChevronRight />}</button>
        </div>
      </nav>
    );
  };

  const renderSales = () => (
    <>
      <PageIntro title={t.salesTitle} description={t.salesDescription} eyebrow={t.pageEyebrow} />
      <section className="panel">
        <div className="filter-row sales-filters">
          <label className="search-field inventory-search"><FiSearch /><input value={salesSearch} onChange={(event) => setSalesSearch(event.target.value)} placeholder={t.salesSearch} /></label>
          <label className="date-filter">{t.from}<input type="date" value={fromDate} onChange={(event) => setSaleDateFilter(setFromDate, event.target.value)} /></label>
          <label className="date-filter">{t.to}<input type="date" value={toDate} onChange={(event) => setSaleDateFilter(setToDate, event.target.value)} /></label>
        </div>
        <div className="screen-only">
          {renderSalesTable(sales.slice(salesPageOffset, salesPageOffset + salesPageSize))}
          {renderListPagination(sales.length, salesPageOffset, salesPageSize, setSalesOffset, setSalesPageSize, t.salesPagination, t.salesPerPage)}
        </div>
        {preparingPrint && <div className="print-only">{renderSalesTable(sales)}</div>}
      </section>
      {selectedSaleRecord && (
        <section className="panel sale-detail-panel">
          <div className="detail-heading">
            <div><p className="eyebrow">{t.saleDetails}</p><h3>{selectedSaleRecord.company} <span>{selectedSaleRecord.fileNumber}</span></h3></div>
            <button className="icon-button" onClick={() => setSelectedSale(null)} aria-label={t.close}><FiX /></button>
          </div>
          <p className="detail-meta">{t.saleSource}: {selectedSaleRecord.source || '—'} <span>·</span> {t.date}: {selectedSaleRecord.saleDate} <span>·</span> {t.cards}: {visibleSaleCards.length}</p>
          {saleCategories.length > 1 && (
            <label>{t.saleCategory}
              <select value={saleCategory} onChange={(event) => { setSaleCategory(event.target.value); setSaleCardsOffset(0); }}>
                <option value="">{t.chooseSaleCategory}</option>
                {saleCategories.map((category) => <option key={category} value={category}>{getCategoryLabel(category)}</option>)}
              </select>
            </label>
          )}
          <div className="export-actions">
            {['txt', 'csv', 'xlsx', 'pdf'].map((format) => (
              <button className="button button-outline" key={format} disabled={!visibleSaleCards.length} onClick={() => saveCardsFile(format, visibleSaleCards, selectedSaleRecord)}>
                {format === 'pdf' ? <FiPrinter /> : <FiDownload />} {t.export} {format.toUpperCase()}
              </button>
            ))}
            <button className="button button-outline" disabled={printingSale || !visibleSaleCards.length} onClick={() => printSaleCards(selectedSaleRecord, saleCategories.length > 1 ? saleCategory : undefined)}><FiPrinter /> {printingSale ? t.printing : t.printCards}</button>
            <button className="button button-outline" disabled={!visibleSaleCards.length} onClick={() => window.print()}><FiPrinter /> {t.printList}</button>
          </div>
          <div className="screen-only">
            {renderCardTable(visibleSaleCards.slice(saleCardsPageOffset, saleCardsPageOffset + saleCardsPageSize))}
            {renderListPagination(visibleSaleCards.length, saleCardsPageOffset, saleCardsPageSize, setSaleCardsOffset, setSaleCardsPageSize, t.saleCardsPagination, t.rowsPerPage)}
          </div>
          {preparingPrint && <div className="print-only">{renderCardTable(visibleSaleCards)}</div>}
        </section>
      )}
    </>
  );

  const renderOrders = () => (
    <>
      <PageIntro title={t.ordersTitle} description={t.ordersDescription} eyebrow={t.pageEyebrow} />
      <section className="panel orders-panel">
        <div className="filter-row">
          <label className="search-field inventory-search"><FiSearch /><input value={orderSearch} onChange={(event) => { setOrderSearch(event.target.value); setOrderOffset(0); }} placeholder={t.orderSearch} /></label>
          <select aria-label={t.status} value={orderStatus} onChange={(event) => { setOrderStatus(event.target.value); setOrderOffset(0); }}>
            <option value="">{t.allStatuses}</option>
            {['pending', 'completed', 'cancelled'].map((status) => <option key={status} value={status}>{t.orderStatuses[status]}</option>)}
          </select>
          <select aria-label={t.supplierCompany} value={orderSupplier} onChange={(event) => { setOrderSupplier(event.target.value); setOrderOffset(0); }}>
            <option value="">{t.allSuppliers}</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.active ? '' : ` (${t.supplierInactive})`}</option>)}
          </select>
          <button className="button button-primary" onClick={() => setActivePage('import')}><FiUploadCloud />{t.navImport}</button>
        </div>
        {loadingOrders && <div className="loading-bar" aria-label={t.loading} />}
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.orderNumber}</th><th>{t.supplierCompany}</th><th>{t.category}</th><th>{t.quantity}</th><th>{t.orderDate}</th><th>{t.batch}</th><th>{t.status}</th><th>{t.action}</th></tr></thead>
            <tbody>
              {(preparingPrint ? orders : orders.slice(orderPageOffset, orderPageOffset + orderPageSize)).map((order, index) => (
                <tr key={order.id}>
                  <td>{(preparingPrint ? 0 : orderPageOffset) + index + 1}</td><td className="code-cell">{renderIdentifier(order.orderNumber, t.orderNumber)}</td><td className="strong">{order.company || '—'}</td><td>{getCategoryLabel(order.category)}</td><td>{order.quantity}</td>
                  <td><bdi>{formatOrderDate(order.orderDate, order.createdAtUtc, t.timePeriods)}</bdi></td>
                  <td className="code-cell">{renderIdentifier(order.batch, t.batch)}</td>
                  <td><span className={`status-pill ${order.status}`}>{t.orderStatuses[order.status]}</span></td>
                  <td><div className="order-actions">
                    {order.status === 'pending' && <>
                      <button className="button button-small button-primary" disabled={savingOrder} onClick={() => openOrderAction(order, 'fulfill')}><FiUploadCloud />{t.fulfillOrder}</button>
                      <button className="button button-small button-outline" disabled={savingOrder} onClick={() => openOrderAction(order, 'cancel')}>{t.cancelOrder}</button>
                    </>}
                    <button className="button button-small button-outline" disabled={savingOrder} onClick={() => exportOrderSummary(order)}><FiDownload />{t.exportOrderSummary}</button>
                    <button className="button button-small button-danger" disabled={savingOrder} onClick={() => openOrderAction(order, 'delete')}><FiTrash2 />{t.deleteOrder}</button>
                  </div></td>
                </tr>
              ))}
              {!orders.length && <tr><td colSpan="9" className="empty-cell">{loadingOrders ? t.loading : t.noOrders}</td></tr>}
            </tbody>
          </table>
        </div>
        {renderListPagination(orders.length, orderPageOffset, orderPageSize, setOrderOffset, setOrderPageSize, t.ordersPagination, t.ordersPerPage)}
      </section>
    </>
  );

  const renderSuppliers = () => {
    const displayedSuppliers = preparingPrint
      ? matchingSuppliers
      : matchingSuppliers.slice(supplierPageOffset, supplierPageOffset + supplierPageSize);
    return (
      <>
        <PageIntro title={t.suppliersTitle} description={t.suppliersDescription} eyebrow={t.pageEyebrow} />
        <section className="panel">
          <div className="filter-row">
            <label className="search-field inventory-search"><FiSearch /><input placeholder={t.supplierSearch} value={supplierSearch} onChange={(event) => { setSupplierSearch(event.target.value); setSupplierOffset(0); }} /></label>
            <select aria-label={t.status} value={supplierStatus} onChange={(event) => { setSupplierStatus(event.target.value); setSupplierOffset(0); }}>
              <option value="">{t.allStatuses}</option><option value="active">{t.supplierActive}</option><option value="inactive">{t.supplierInactive}</option>
            </select>
            <button className="button button-primary" disabled={savingSupplier} onClick={() => openSupplierForm()}>{t.addSupplier}</button>
          </div>
          {loadingSuppliers && <div className="loading-bar" aria-label={t.loading} />}
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>{t.supplierName}</th><th>{t.supplierContact}</th><th>{t.supplierNotes}</th><th>{t.status}</th><th>{t.navOrders}</th><th>{t.totalCards}</th><th>{t.availableCards}</th><th>{t.soldCards}</th><th>{t.action}</th></tr></thead>
              <tbody>
                {displayedSuppliers.map((supplier) => (
                  <tr key={supplier.id}>
                    <td className="strong">{supplier.name}</td>
                    <td><span className="supplier-detail-text">{supplier.contact || '—'}</span></td>
                    <td><span className="supplier-detail-text">{supplier.notes || '—'}</span></td>
                    <td><span className={`status-pill ${supplier.active ? 'available' : 'cancelled'}`}>{supplier.active ? t.supplierActive : t.supplierInactive}</span></td>
                    <td>{supplier.orderCount}</td><td>{supplier.totalCards}</td><td>{supplier.availableCards}</td><td>{supplier.soldCards}</td>
                    <td><div className="order-actions">
                      <button className="button button-small button-outline" disabled={savingSupplier} onClick={() => openSupplierForm(supplier)}>{t.editSupplier}</button>
                      <button className="button button-small button-outline" onClick={() => { setOrderSearch(''); setOrderStatus(''); setOrderSupplier(String(supplier.id)); setOrderOffset(0); setActivePage('orders'); }}>{t.viewSupplierOrders}</button>
                      <button className="button button-small button-outline" disabled={savingSupplier} onClick={() => { setSupplierError(''); setSupplierToToggle(supplier); }}>{supplier.active ? t.deactivateSupplier : t.reactivateSupplier}</button>
                    </div></td>
                  </tr>
                ))}
                {!matchingSuppliers.length && <tr><td colSpan="9" className="empty-cell">{loadingSuppliers ? t.loading : t.noSuppliers}</td></tr>}
              </tbody>
            </table>
          </div>
          {renderListPagination(matchingSuppliers.length, supplierPageOffset, supplierPageSize, setSupplierOffset, setSupplierPageSize, t.suppliersPagination, t.suppliersPerPage)}
        </section>
      </>
    );
  };

  const renderReports = () => {
    const salesCount = sales.reduce((sum, sale) => sum + sale.count, 0);
    return (
      <>
        <PageIntro title={t.reportsTitle} description={t.reportsDescription} eyebrow={t.pageEyebrow} />
        <section className="panel">
          <div className="filter-row report-filters">
            <label className="date-filter">{t.fromDate}<input type="date" value={fromDate} onChange={(event) => setSaleDateFilter(setFromDate, event.target.value)} /></label>
            <label className="date-filter">{t.toDate}<input type="date" value={toDate} onChange={(event) => setSaleDateFilter(setToDate, event.target.value)} /></label>
            <button className="button button-outline" onClick={() => { setFromDate(''); setToDate(''); }}>{t.allPeriods}</button>
          </div>
          <div className="report-summary">
            <div><small>{t.saleFileCount}</small><strong>{sales.length}</strong></div>
            <div><small>{t.totalCardsSold}</small><strong>{salesCount}</strong></div>
            <div><small>{t.companyCount}</small><strong>{reportByCompany.length}</strong></div>
          </div>
          <SectionHeading title={t.salesByCompany} subtitle={t.salesByCompanySubtitle} />
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>{t.company}</th><th>{t.saleFileCountColumn}</th><th>{t.soldCardsColumn}</th></tr></thead>
              <tbody>
                {reportByCompany.map((row) => <tr key={row.company}><td className="strong">{row.company}</td><td>{row.transactions}</td><td>{row.cards}</td></tr>)}
                {!reportByCompany.length && <tr><td colSpan="3" className="empty-cell">{t.noSalesInPeriod}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel report-history">
          <SectionHeading title={t.salesHistory} subtitle={t.selectFileToRetrieve} />
          <div className="table-scroll">
            <table className="data-table compact">
              <thead><tr><th>{t.saleFilePrintId}</th><th>{t.company}</th><th>{t.saleSource}</th><th>{t.date}</th><th>{t.cardCount}</th><th>{t.action}</th></tr></thead>
              <tbody>
                {sales.map((sale) => <tr key={sale.id}><td className="code-cell">{sale.fileNumber}</td><td>{sale.company}</td><td>{sale.source || '—'}</td><td>{sale.saleDate}</td><td>{sale.count}</td><td><button className="text-button" onClick={() => { setActivePage('sales'); openSaleDetails(sale.id); }}>{t.openFile}</button></td></tr>)}
                {!sales.length && <tr><td colSpan="6" className="empty-cell">{t.noDataToDisplay}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  };

  if (!window.cardApp) {
    return (
      <main className="desktop-required" lang={language} dir={direction}>
        <div className="desktop-required-card">
          <FiCommand />
          <div className="language-control">
            <button className="button button-outline" onClick={toggleLanguage} aria-label={t.switchLanguageLabel}>{t.switchLanguage}</button>
          </div>
          <h1>CardFlow</h1>
          <p>{t.desktopDescription}</p>
          <code>{t.startCommand}</code>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell" lang={language} dir={direction}>
      <aside className="sidebar">
        <div className="brand-lockup">
          <span className="brand-mark"><img src="./app-icon.png" alt="" /></span>
          <span><strong>CardFlow</strong><small>{t.appSubtitle}</small></span>
        </div>
        <nav className="main-nav">
          {navigation.map(({ id, icon: Icon }) => (
            <button key={id} className={`nav-link ${activePage === id ? 'active' : ''}`} onClick={() => setActivePage(id)}>
              <Icon /><span>{t[`nav${id[0].toUpperCase()}${id.slice(1)}`]}</span>{activePage === id && <i />}
            </button>
          ))}
        </nav>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="topbar-actions">
            <label className="search-field global-search"><FiSearch /><input value={cardQuery} disabled={savingBulkReturn || (isBulkReturn && rangeReturnMode)} onChange={(event) => {
              if (isBulkReturn) setReturnFilters({ ...returnFilters, query: event.target.value, offset: 0 });
              else { setSearch(event.target.value); setOffset(0); }
            }} placeholder={t.headerSearch} /></label>
            <button className="button button-outline" disabled={backingUp || restoring || resetting || configuringBackup || automaticBackup?.running} onClick={backupDatabase}><FiDownload />{backingUp ? t.backingUp : t.backupDatabase}</button>
            <button className="button button-outline" disabled={backingUp || restoring || resetting || configuringBackup || automaticBackup?.running} onClick={restoreDatabase}><FiUploadCloud />{restoring ? t.restoring : t.restoreDatabase}</button>
            <button className="language-toggle" onClick={toggleLanguage} aria-label={t.switchLanguageLabel}>{t.switchLanguage}</button>
          </div>
        </header>

        <div className={`page-content${activePage === 'inventory' || isBulkReturn ? ' inventory-page' : ''}${activePage === 'orders' ? ' orders-page' : ''}`}>
          {automaticBackup && <div className={`notice automatic-backup-notice ${automaticBackup.error || automaticBackup.restartRequired ? 'error' : automaticBackup.directory ? 'success' : 'warning'}`} role="status">
            <span>{automaticBackup.restartRequired ? t.backupRestart
              : automaticBackup.error ? t.automaticBackupFailed(automaticBackup.error)
              : automaticBackup.running ? t.automaticBackupRunning
              : automaticBackup.lastBackupAt ? t.automaticBackupLast(automaticBackup.lastBackupPath, new Date(automaticBackup.lastBackupAt).toLocaleString(language === 'ar' ? 'ar' : 'en'))
              : automaticBackup.directory ? t.automaticBackupPending : t.automaticBackupReminder}</span>
            {!automaticBackup.restartRequired && <button type="button" disabled={configuringBackup || backingUp || restoring || resetting || automaticBackup.running} onClick={configureAutomaticBackup}>
              {automaticBackup.directory ? t.automaticBackupChangeFolder : t.automaticBackupChooseFolder}
            </button>}
          </div>}
          {notice && <div className={`notice ${notice.type}`} role="status"><span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label={t.closeNotice}><FiX /></button></div>}
          {loading && <div className="loading-bar" aria-label={t.loading} />}
          {activePage === 'home' && renderDashboard()}
          {activePage === 'inventory' && renderInventory()}
          {activePage === 'bulkSale' && renderBulkSale()}
          {isBulkReturn && renderBulkReturn()}
          {activePage === 'import' && renderImport()}
          {activePage === 'orders' && renderOrders()}
          {activePage === 'suppliers' && renderSuppliers()}
          {activePage === 'sales' && renderSales()}
          {activePage === 'reports' && renderReports()}
        </div>
        <footer className="app-footer">
          <span dir="ltr">&copy; {new Date().getFullYear()} Samer Alsudani</span>
          <span>{t.allRightsReserved}</span>
          <span>{t.appVersion}: {versionError ? t.versionUnavailable : appVersion ? <bdi>{appVersion}</bdi> : '…'}</span>
        </footer>
      </section>

      <div className={`copy-notice${copyNotice ? ` ${copyNotice.type}` : ''}`} role="status" aria-live="polite">
        {copyNotice?.text}
        {copyNotice?.type === 'error' && <button type="button" onClick={() => setCopyNotice(null)} aria-label={t.closeNotice}><FiX /></button>}
      </div>

      {resetQueueConfirmation && (
        <div className="modal-backdrop" role="presentation">
          <section className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="reset-queue-title">
            <h2 id="reset-queue-title">{t.resetUploadQueue}</h2>
            <p>{t.resetUploadQueueConfirmation}</p>
            <div className="modal-actions">
              <button type="button" className="button button-outline" onClick={() => setResetQueueConfirmation(false)}>{t.cancel}</button>
              <button type="button" className="button button-primary" disabled={loadingImportFiles || uploadingAll} onClick={resetImportQueue}>{t.resetUploadQueue}</button>
            </div>
          </section>
        </div>
      )}
      {duplicateReview && (
        <div className="modal-backdrop" role="presentation">
          <section className="sale-modal duplicate-modal" role="dialog" aria-modal="true" aria-labelledby="duplicate-review-title">
            <h2 id="duplicate-review-title">{t.reviewDuplicates} — {getCategoryLabel(duplicateReview.category)}</h2>
            <p>{t.duplicateReviewNote}</p>
            <label>{t.duplicateReviewSearch}
              <input autoFocus value={duplicateSearch} onChange={(event) => {
                setDuplicateSearch(event.target.value);
                setDuplicateOffset(0);
              }} />
            </label>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>{t.serialNumber}</th><th>{t.cardId}</th><th>{t.category}</th><th>{t.batch}</th><th>{t.supplierCompany}</th><th>{t.status}</th><th>{t.printId}</th></tr></thead>
                <tbody>
                  {matchingDuplicates.slice(duplicateOffset, duplicateOffset + 50).map((card, index) => (
                    <tr key={duplicateOffset + index}>
                      <td className="code-cell">{renderIdentifier(card.serial, t.serialNumber)}</td>
                      <td className="code-cell">{renderIdentifier(card.cardId, t.cardId)}</td>
                      <td>{getCategoryLabel(card.category)}</td>
                      <td className="code-cell">{renderIdentifier(card.batch, t.batch)}</td>
                      <td>{card.supplier || '—'}</td>
                      <td><span className={`status-pill ${card.status}`}>{t[card.status]}</span></td>
                      <td className="code-cell">{renderIdentifier(card.printId, t.printId)}</td>
                    </tr>
                  ))}
                  {!matchingDuplicates.length && <tr><td className="empty-cell" colSpan="7">{t.noMatchingCards}</td></tr>}
                </tbody>
              </table>
            </div>
            <nav className="pagination" aria-label={t.duplicatePagination}>
              <span>{t.pageRange(matchingDuplicates.length ? duplicateOffset + 1 : 0, Math.min(duplicateOffset + 50, matchingDuplicates.length), matchingDuplicates.length)}</span>
              <div>
                <button type="button" className="button button-outline button-small" disabled={duplicateOffset === 0} onClick={() => setDuplicateOffset(Math.max(0, duplicateOffset - 50))}>{t.previousPage}</button>
                <button type="button" className="button button-outline button-small" disabled={duplicateOffset + 50 >= matchingDuplicates.length} onClick={() => setDuplicateOffset(duplicateOffset + 50)}>{t.nextPage}</button>
              </div>
            </nav>
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setDuplicateReview(null)}>{t.close}</button></div>
          </section>
        </div>
      )}
      {supplierForm && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal supplier-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-form-title" onSubmit={submitSupplier}>
            <h2 id="supplier-form-title">{supplierForm.id ? t.editSupplier : t.addSupplier}</h2>
            <label>{t.supplierName}<input autoFocus required disabled={savingSupplier} value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} /></label>
            <label>{t.supplierNotes}<textarea rows="3" disabled={savingSupplier} value={supplierForm.notes} onChange={(event) => setSupplierForm({ ...supplierForm, notes: event.target.value })} /></label>
            {supplierError && <div className="notice error" role="alert">{supplierError}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" disabled={savingSupplier} onClick={() => setSupplierForm(null)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={savingSupplier}>{savingSupplier ? t.savingSale : t.saveSupplier}</button>
            </div>
          </form>
        </div>
      )}
      {supplierToToggle && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="supplier-toggle-title" onSubmit={confirmSupplierToggle}>
            <h2 id="supplier-toggle-title">{supplierToToggle.active ? t.deactivateSupplier : t.reactivateSupplier}</h2>
            <p>{t.supplierToggleConfirmation(supplierToToggle.name, supplierToToggle.active)}</p>
            {supplierError && <div className="notice error" role="alert">{supplierError}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" disabled={savingSupplier} onClick={() => setSupplierToToggle(null)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={savingSupplier}>{savingSupplier ? t.savingSale : supplierToToggle.active ? t.deactivateSupplier : t.reactivateSupplier}</button>
            </div>
          </form>
        </div>
      )}
      {orderAction && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal order-modal" role="dialog" aria-modal="true" aria-labelledby="order-action-title" onSubmit={confirmOrderAction}>
            <h2 id="order-action-title">{orderAction.kind === 'fulfill' ? t.fulfillOrder : orderAction.kind === 'delete' ? t.deleteOrder : t.cancelOrder}</h2>
            <p>{orderAction.kind === 'fulfill'
              ? t.fulfillOrderNote({ ...orderAction.order, category: getCategoryLabel(orderAction.order.category) })
              : orderAction.kind === 'delete'
                ? t.deleteOrderConfirmation(orderAction.order.orderNumber, orderAction.order.linkedCardCount)
              : t.cancelOrderConfirmation(orderAction.order.orderNumber)}</p>
            {orderAction.kind === 'delete' && <p>{t.deleteOrderWarning}</p>}
            {orderAction.kind === 'fulfill' && <>
              <label>{t.orderFiles}<input type="file" accept=".txt,.csv,.xls,.xlsx" required multiple disabled={savingOrder} onChange={(event) => setOrderFiles(Array.from(event.target.files))} /></label>
              <label>{t.fallbackExpirationDate}<input type="date" value={orderExpirationDate} disabled={savingOrder} onChange={(event) => setOrderExpirationDate(event.target.value)} /></label>
              <p>{t.fallbackExpirationNote}</p>
              <p>{t.fulfillOrderWarning}</p>
            </>}
            {orderActionError && <div className="notice error" role="alert">{orderActionError}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" disabled={savingOrder} onClick={() => { setOrderAction(null); setOrderFiles([]); setOrderExpirationDate(''); }}>{t.cancel}</button>
              <button type="submit" className={`button ${orderAction.kind === 'delete' ? 'button-danger' : 'button-primary'}`} disabled={savingOrder || (orderAction.kind === 'fulfill' && !orderFiles.length)}>{savingOrder ? t.savingSale : orderAction.kind === 'fulfill' ? t.fulfillOrder : orderAction.kind === 'delete' ? t.deleteOrder : t.cancelOrder}</button>
            </div>
          </form>
        </div>
      )}
      {bulkReturnOpen && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-return-title" onSubmit={confirmBulkReturn}>
            <h2 id="bulk-return-title">{t.bulkReturnTitle}</h2>
            <p>{pendingRangeReturn
              ? pendingRangeReturn.range.type === 'printId' && pendingRangeReturn.range.from === pendingRangeReturn.range.to
                ? t.printIdReturnConfirmation(pendingRangeReturn.matches.length, pendingRangeReturn.range.from)
                : pendingRangeReturn.range.type === 'serialExact' || pendingRangeReturn.range.type === 'cardIdExact'
                ? t.singleReturnConfirmation(pendingRangeReturn.range.from)
                : t.rangeReturnConfirmation(pendingRangeReturn.matches.length, pendingRangeReturn.range.from, pendingRangeReturn.range.to)
              : t.bulkReturnConfirmation(returnIds.length)}</p>
            <div className="modal-actions">
              <button autoFocus type="button" className="button button-outline" disabled={savingBulkReturn} onClick={() => setBulkReturnOpen(false)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={savingBulkReturn}>{savingBulkReturn ? t.savingSale : t.confirmReturn}</button>
            </div>
          </form>
        </div>
      )}
      {returningCard && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="return-card-title" onSubmit={confirmCardReturn}>
            <h2 id="return-card-title">{t.returnToInventory}</h2>
            <p>{t.returnCardConfirmation(returningCard.cardId)}</p>
            <div className="modal-actions">
              <button autoFocus type="button" className="button button-outline" disabled={savingReturn} onClick={() => setReturningCard(null)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={savingReturn}>{savingReturn ? t.savingSale : t.confirmReturn}</button>
            </div>
          </form>
        </div>
      )}
      {saleDialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSaleDialog(); }}>
          <form className="sale-modal" onSubmit={submitSale} dir={direction}>
              <button type="button" className="modal-close icon-button" onClick={closeSaleDialog} aria-label={t.closeSaleDialog}><FiX /></button>
            <span className="modal-icon"><FiShoppingBag /></span>
              <h2>{pendingSaleExport?.format === 'print' ? t.recordSaleAndPrint : pendingSaleExport ? t.recordSaleAndExport(pendingSaleExport.format.toUpperCase()) : t.recordCardSale}</h2>
              <p>{pendingSaleExport?.format === 'print' ? t.salePrintConfirmation(pendingSaleExport.cards.length) : pendingSaleExport ? t.saleExportConfirmation(pendingSaleExport.cards.length, pendingSaleExport.format.toUpperCase()) : t.saleConfirmation(selectedIds.length)}</p>
            <label>{t.recipientCompany}<input autoFocus required value={saleForm.company} onChange={(event) => setSaleForm({ ...saleForm, company: event.target.value })} placeholder={t.buyerPlaceholder} /></label>
            <label>{t.saleSource}<input value={saleForm.source} onChange={(event) => setSaleForm({ ...saleForm, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
            <label>{t.saleDate}<input type="date" required value={saleForm.saleDate} onChange={(event) => setSaleForm({ ...saleForm, saleDate: event.target.value })} /></label>
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={closeSaleDialog}>{t.cancel}</button><button type="submit" className="button button-primary" disabled={savingSale}>{savingSale ? t.savingSale : pendingSaleExport?.format === 'print' ? t.confirmSaleAndPrint : pendingSaleExport ? t.confirmSaleAndExport(pendingSaleExport.format.toUpperCase()) : t.confirmSale}</button></div>
          </form>
        </div>
      )}
    </main>
  );
}

function StatCard({ label, value, icon, tone }) {
  return <article className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><div><span className="stat-label">{label}</span><strong>{Number(value).toLocaleString('en-US')}</strong></div><span className="stat-decoration" /></article>;
}

function SectionHeading({ title, subtitle }) {
  return <div className="section-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><span className="section-heading-mark" /></div>;
}

function PageIntro({ title, description, eyebrow }) {
  return <div className="page-intro"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div><div className="intro-date">{today()}</div></div>;
}

export default App;
