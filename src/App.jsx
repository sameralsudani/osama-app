import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  FiArchive,
  FiBarChart2,
  FiBriefcase,
  FiCommand,
  FiFileText,
  FiHome,
  FiLayers,
  FiSearch,
  FiSettings,
  FiShoppingBag,
  FiTruck,
  FiUploadCloud,
  FiRotateCcw,
  FiX,
} from 'react-icons/fi';
import * as XLSX from 'xlsx';
import masalLogo from './assets/masal-logo.png';
import { getNextLanguage, localizeError, messages } from './i18n.js';
import { withMissingExpirationDate } from './import-queue.js';
import { cardExportRows, filePart, formatCardTxt, getCategoryLabel, hasSingleCardCategory, parseUploadedSheet, parseUploadedTextFile, pdfFileName, setCategoryRegistry, today, txtFileName } from './utils.js';
import BulkReturnScreen from './screens/BulkReturnScreen.jsx';
import BulkSaleScreen from './screens/BulkSaleScreen.jsx';
import CopyableIdentifier from './components/CopyableIdentifier.jsx';
import CompanySelect from './components/CompanySelect.jsx';
import CategoriesScreen from './screens/CategoriesScreen.jsx';
import CompaniesScreen from './screens/CompaniesScreen.jsx';
import DashboardScreen from './screens/DashboardScreen.jsx';
import DataManagementScreen from './screens/DataManagementScreen.jsx';
import ImportDialogs from './components/ImportDialogs.jsx';
import ImportScreen from './screens/ImportScreen.jsx';
import InventoryPagination from './components/InventoryPagination.jsx';
import InventoryScreen from './screens/InventoryScreen.jsx';
import OrderPreview from './components/OrderPreview.jsx';
import OrdersScreen from './screens/OrdersScreen.jsx';
import ReportsScreen from './screens/ReportsScreen.jsx';
import SalesScreen from './screens/SalesScreen.jsx';
import SuppliersScreen from './screens/SuppliersScreen.jsx';
import useImportQueue from './components/useImportQueue.js';
import './App.css';

const navigation = [
  { id: 'home', icon: FiHome },
  { id: 'inventory', icon: FiArchive },
  { id: 'categories', icon: FiLayers },
  { id: 'companies', icon: FiBriefcase },
  { id: 'bulkSale', icon: FiShoppingBag },
  { id: 'bulkReturn', icon: FiRotateCcw },
  { id: 'import', icon: FiUploadCloud },
  { id: 'orders', icon: FiFileText },
  { id: 'suppliers', icon: FiTruck },
  { id: 'sales', icon: FiShoppingBag },
  { id: 'reports', icon: FiBarChart2 },
];

const csvValue = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const validCategories = (items) => Array.isArray(items) && items.every((item) =>
  item && typeof item.code === 'string' && typeof item.label === 'string' &&
  Array.isArray(item.aliases) && item.aliases.every((alias) => typeof alias === 'string') &&
  typeof item.deleted === 'boolean');
const validCompanies = (items) => Array.isArray(items) && items.every((item) =>
  item && Number.isSafeInteger(item.id) && item.id > 0 && typeof item.name === 'string' &&
  Number.isSafeInteger(item.saleCount) && item.saleCount >= 0);
const encodeBase64 = (value) => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
};

function App({ initialLanguage = 'ar', onLogout }) {
  const [language, setLanguage] = useState(initialLanguage);
  const t = messages[language];
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const [activePage, setActivePage] = useState('home');
  const [appVersion, setAppVersion] = useState(null);
  const [versionError, setVersionError] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [cards, setCards] = useState([]);
  const [totalCards, setTotalCards] = useState(0);
  const [dashboard, setDashboard] = useState({ total: 0, available: 0, sold: 0, soldToday: 0, categories: [] });
  const [categories, setCategories] = useState(null);
  const [categoryLoadError, setCategoryLoadError] = useState('');
  const categoriesRequest = useRef(0);
  const [companies, setCompanies] = useState(null);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const companiesRequest = useRef(0);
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
  const [previewOrder, setPreviewOrder] = useState(null);
  const [previewOrderPageSize, setPreviewOrderPageSize] = useState(25);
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
  const [notice, setNotice] = useState(null);
  const [copyNotice, setCopyNotice] = useState(null);
  const [importMetadata, setImportMetadata] = useState({ supplierId: '' });
  const [saleDialogOpen, setSaleDialogOpen] = useState(false);
  const [saleForm, setSaleForm] = useState({ companyId: '', source: '', saleDate: today() });
  const [pendingSaleExport, setPendingSaleExport] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const [saleCards, setSaleCards] = useState([]);
  const [saleCategory, setSaleCategory] = useState('');
  const [savingSale, setSavingSale] = useState(false);
  const [printingSale, setPrintingSale] = useState(false);
  const [bulkSaleForm, setBulkSaleForm] = useState({ category: '', quantity: '', companyId: '', source: '', saleDate: today(), exportFormat: 'txt' });
  const [bulkSaleRows, setBulkSaleRows] = useState([]);
  const bulkSaleBusy = useRef(false);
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

  const loadCategories = useCallback(async () => {
    if (!window.cardApp) return;
    const requestId = ++categoriesRequest.current;
    setCategoryLoadError('');
    try {
      if (typeof window.cardApp.listCategories !== 'function') throw new Error(t.categoriesRestart);
      const result = await window.cardApp.listCategories();
      if (!validCategories(result)) throw new Error('Invalid category list.');
      if (requestId !== categoriesRequest.current) return;
      setCategoryRegistry(result);
      setCategories(result);
    } catch (error) {
      if (requestId !== categoriesRequest.current) return;
      console.error('Unable to load categories', error);
      setCategories(null);
      setCategoryLoadError(t.categoryFailed(localizeError(error, language)));
    }
  }, [language, t]);

  useEffect(() => { void loadCategories(); }, [loadCategories]);
  useEffect(() => {
    if (activePage === 'categories') void loadCategories();
  }, [activePage, loadCategories]);

  const saveCategory = async (category) => {
    if (typeof window.cardApp?.saveCategory !== 'function') throw new Error(t.categoriesRestart);
    ++categoriesRequest.current;
    const result = await window.cardApp.saveCategory(category);
    if (!validCategories(result)) throw new Error('Invalid category list.');
    setCategoryRegistry(result);
    setCategories(result);
    setNotice({ type: 'success', text: t.categorySaved });
  };

  const setCategoryDeleted = async (code, deleted) => {
    if (typeof window.cardApp?.setCategoryDeleted !== 'function') throw new Error(t.categoriesRestart);
    ++categoriesRequest.current;
    const result = await window.cardApp.setCategoryDeleted(code, deleted);
    if (!validCategories(result)) throw new Error('Invalid category list.');
    setCategoryRegistry(result);
    setCategories(result);
    setNotice({ type: 'success', text: deleted ? t.categoryDeleted : t.categoryRestored });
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

  const loadCompanies = useCallback(async () => {
    const requestId = ++companiesRequest.current;
    setLoadingCompanies(true);
    try {
      if (typeof window.cardApp?.listCompanies !== 'function') throw new Error(t.companiesRestart);
      const result = await window.cardApp.listCompanies();
      if (!validCompanies(result)) throw new Error('Invalid company list.');
      if (requestId === companiesRequest.current) setCompanies(result);
    } catch (error) {
      if (requestId !== companiesRequest.current) return;
      console.error('Unable to load companies', error);
      setCompanies(null);
      setNotice({ type: 'error', text: t.companyFailed(localizeError(error, language)) });
    } finally {
      if (requestId === companiesRequest.current) setLoadingCompanies(false);
    }
  }, [language, t]);

  useEffect(() => {
    if (window.cardApp && ['companies', 'bulkSale', 'inventory'].includes(activePage)) void loadCompanies();
  }, [activePage, loadCompanies]);

  const saveCompany = async (company) => {
    if (typeof window.cardApp?.saveCompany !== 'function') throw new Error(t.companiesRestart);
    ++companiesRequest.current;
    setLoadingCompanies(false);
    const result = await window.cardApp.saveCompany(company);
    if (!validCompanies(result)) throw new Error('Invalid company list.');
    setCompanies(result);
    setNotice({ type: 'success', text: t.companySaved });
    await loadData();
  };

  const revealCompanyPin = async (companyId) => {
    if (typeof window.cardApp?.revealCompanyPin !== 'function') throw new Error(t.companiesRestart);
    return window.cardApp.revealCompanyPin(companyId);
  };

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

  const importQueue = useImportQueue({
    t, language, importMetadata, parseFile, setNotice,
    onUploaded: async () => {
      setSelectedIds([]);
      setOffset(0);
      await loadData();
    },
  });

  const confirmLogout = async (event) => {
    event.preventDefault();
    if (logoutBusy) return;
    setLogoutBusy(true);
    setLogoutError('');
    try {
      if (typeof window.cardApp?.logout !== 'function') throw new Error(t.loginRestart);
      await window.cardApp.logout();
      onLogout(language);
    } catch (error) {
      console.error('Unable to sign out', error);
      setLogoutError(t.logoutFailed(localizeError(error, language)));
      setLogoutBusy(false);
    }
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

  const handleOrderCardDeleted = async (cardId) => {
    setSelectedIds((ids) => ids.filter((id) => id !== cardId));
    await Promise.all([loadOrders(), loadData(), loadSuppliers()]);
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
        setSaleForm({ companyId: '', source: '', saleDate: today() });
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
    if (bulkSaleBusy.current) return;
    bulkSaleBusy.current = true;
    setSavingBulkSale(true);
    try {
      if (typeof window.cardApp.recordBulkSale !== 'function') throw new Error(t.bulkSaleRestart);
      const { sale, cards: soldCards } = await window.cardApp.recordBulkSale({
        ...bulkSaleForm, companyId: Number(bulkSaleForm.companyId), quantity: Number(bulkSaleForm.quantity),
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
      bulkSaleBusy.current = false;
      setSavingBulkSale(false);
    }
  };

  const exportBulkRow = async (row) => {
    if (bulkSaleBusy.current) return;
    bulkSaleBusy.current = true;
    setSavingBulkSale(true);
    try {
      if (typeof window.cardApp?.recordBulkSale !== 'function') throw new Error(t.bulkSaleRestart);
      const { sale, cards: soldCards } = await window.cardApp.recordBulkSale({
        category: row.category, quantity: Number(row.quantity), companyId: Number(bulkSaleForm.companyId),
        source: bulkSaleForm.source, saleDate: bulkSaleForm.saleDate, exportFormat: 'txt',
      });
      setBulkSaleRows((current) => current.filter((item) => item.category !== row.category));
      const soldIds = new Set(soldCards.map((card) => card.id));
      setSelectedIds((current) => current.filter((id) => !soldIds.has(id)));
      await loadData();
      await exportSaleFile('txt', sale, soldCards);
    } catch (error) {
      console.error('Unable to record bulk card sale', error);
      flash('error', t.saleFailed(localizeError(error, language)));
    } finally {
      bulkSaleBusy.current = false;
      setSavingBulkSale(false);
    }
  };

  const exportAllBulkRows = async (format) => {
    if (bulkSaleBusy.current) return;
    bulkSaleBusy.current = true;
    setSavingBulkSale(true);
    try {
      if (typeof window.cardApp?.exportBulkSalesZip !== 'function') throw new Error(t.bulkExportAllRestart);
      const result = await window.cardApp.exportBulkSalesZip({
        rows: bulkSaleRows.map(({ category, quantity }) => ({ category, quantity: Number(quantity) })),
        companyId: Number(bulkSaleForm.companyId), source: bulkSaleForm.source, saleDate: bulkSaleForm.saleDate,
        format,
      });
      if (result.canceled) return;
      setBulkSaleRows([]);
      const soldIds = new Set(result.results.flatMap((item) => item.cardIds));
      setSelectedIds((current) => current.filter((id) => !soldIds.has(id)));
      await loadData();
      const failed = result.results.filter((item) => item.error);
      if (failed.length) {
        const details = failed.map((item) => `${item.sale.fileNumber}: ${item.fileName} — ${item.error}`).join('; ');
        flash('error', format === 'zip' ? t.bulkExportAllFailed(details) : t.bulkExportFilesFailed(details));
      } else {
        flash('success', format === 'zip'
          ? t.bulkExportAllSaved(result.results.length, result.archivePath)
          : t.bulkExportFilesSaved(result.results.length, result.directoryPath));
      }
    } catch (error) {
      console.error('Unable to export multiple card sales', error);
      flash('error', t.bulkExportAllError(localizeError(error, language)));
    } finally {
      bulkSaleBusy.current = false;
      setSavingBulkSale(false);
    }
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
        companyId: Number(saleForm.companyId),
        source: saleForm.source,
        saleDate: saleForm.saleDate,
      });
      setSelectedIds([]);
      setSaleDialogOpen(false);
      setPendingSaleExport(null);
      setSaleForm({ companyId: '', source: '', saleDate: today() });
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

  const changeCardOffset = (value) => {
    if (isBulkReturn) setReturnFilters((current) => ({ ...current, offset: value }));
    else setOffset(value);
  };

  const inventoryPagination = <InventoryPagination t={t} direction={direction} total={totalCards} offset={cardOffset}
    pageSize={cardPageSize} disabled={loading || savingBulkReturn} onOffsetChange={changeCardOffset}
    onPageSizeChange={(value) => {
      if (isBulkReturn) setReturnFilters((current) => ({ ...current, pageSize: value, offset: 0 }));
      else { setPageSize(value); setOffset(0); }
    }} />;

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

  if (!categories) {
    return (
      <main className="desktop-required" lang={language} dir={direction}>
        <div className="desktop-required-card">
          <button className="button button-outline" onClick={toggleLanguage} aria-label={t.switchLanguageLabel}>{t.switchLanguage}</button>
          {categoryLoadError ? <><div className="notice error" role="alert">{categoryLoadError}</div>
            <button type="button" className="button button-primary" onClick={loadCategories}>{t.retry}</button></> : <p>{t.loading}</p>}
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
          <button type="button" className={`nav-link nav-link-data-management ${activePage === 'dataManagement' ? 'active' : ''}`}
            onClick={() => setActivePage('dataManagement')} aria-label={t.navDataManagement} title={t.navDataManagement}>
            <FiSettings /><span>{t.navDataManagement}</span>{activePage === 'dataManagement' && <i />}
          </button>
        </nav>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <img className="topbar-logo" src={masalLogo} alt="Masal" />
          <div className="topbar-actions">
            <label className="search-field global-search"><FiSearch /><input value={cardQuery} disabled={savingBulkReturn || (isBulkReturn && rangeReturnMode)} onChange={(event) => {
              if (isBulkReturn) setReturnFilters({ ...returnFilters, query: event.target.value, offset: 0 });
              else { setSearch(event.target.value); setOffset(0); }
            }} placeholder={t.headerSearch} /></label>
            <button className="language-toggle" onClick={toggleLanguage} aria-label={t.switchLanguageLabel}>{t.switchLanguage}</button>
            {onLogout && <button type="button" className="language-toggle" onClick={() => { setLogoutError(''); setLogoutOpen(true); }}
              disabled={backingUp || restoring || resetting || configuringBackup || savingOrder || savingSupplier || savingSale || printingSale ||
                savingBulkSale || savingBulkReturn || savingReturn || importQueue.loadingImportFiles || importQueue.uploadingImports}>{t.logout}</button>}
          </div>
        </header>

        <div className={`page-content${activePage === 'inventory' || isBulkReturn ? ' inventory-page' : ''}${activePage === 'inventory' || (isBulkReturn && (!rangeReturnMode || (cardReturnRange && rangeMatches !== null))) ? ' inventory-list-page' : ''}${activePage === 'orders' ? ' orders-page' : ''}${activePage === 'sales' ? ' sales-page' : ''}`}>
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
          {notice && !(activePage === 'sales' && selectedSaleRecord) && <div className={`notice ${notice.type}`} role="status"><span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label={t.closeNotice}><FiX /></button></div>}
          {loading && <div className="loading-bar" aria-label={t.loading} />}
          {activePage === 'home' && <DashboardScreen t={t} dashboard={dashboard} sales={sales}
            onOpenSale={(id) => { setActivePage('sales'); openSaleDetails(id); }} />}
          {activePage === 'dataManagement' && <DataManagementScreen t={t}
            disabled={backingUp || restoring || resetting || configuringBackup || automaticBackup?.running}
            backingUp={backingUp} restoring={restoring} resetting={resetting}
            onBackup={backupDatabase} onRestore={restoreDatabase} onReset={resetDatabase} />}
          {activePage === 'inventory' && <InventoryScreen t={t} dashboard={dashboard} cards={cards} totalCards={totalCards}
            filters={{ search, setSearch, statusFilter, setStatusFilter, categoryFilter, setCategoryFilter, setOffset }}
            selection={{ selectedIds, setSelectedIds, setSaleDialogOpen, exportSelectedCards, printingSale, setReturningCard }}
            pagination={inventoryPagination} pageOffset={cardOffset} pageSize={cardPageSize} renderIdentifier={renderIdentifier} />}
          {activePage === 'categories' && <CategoriesScreen t={t} language={language} categories={categories}
            onSave={saveCategory} onSetDeleted={setCategoryDeleted} />}
          {activePage === 'companies' && <CompaniesScreen t={t} language={language} companies={companies}
            loading={loadingCompanies} onSave={saveCompany} onRevealPin={revealCompanyPin} onRetry={loadCompanies} />}
          {activePage === 'bulkSale' && <BulkSaleScreen t={t} direction={direction} dashboard={dashboard} categories={categories} companies={companies} form={bulkSaleForm} setForm={setBulkSaleForm}
            onSubmit={submitBulkSale} onManageCompanies={() => setActivePage('companies')} saving={savingBulkSale} loading={loading || loadingCompanies}
            rows={bulkSaleRows} setRows={setBulkSaleRows}
            onExportRow={exportBulkRow} onExportAll={exportAllBulkRows} />}
          {isBulkReturn && <BulkReturnScreen t={t} dashboard={dashboard} cards={cards} loading={loading} savingBulkReturn={savingBulkReturn}
            state={{ returnMethod, returnPrintId, returnSingleIdentifier, returnRangeForm, returnFilters, rangeReturnMode, cardReturnRange, rangeMatches, returnIds }}
            actions={{ setReturnMethod, setReturnSingleIdentifier, setRangeMatches, setReturnFilters, previewReturnRange, setReturnPrintId,
              updateReturnRangeForm, setPendingRangeReturn, setBulkReturnOpen, setReturnIds }}
            pagination={inventoryPagination} renderIdentifier={renderIdentifier} />}
          {activePage === 'import' && <ImportScreen queue={importQueue} t={t} language={language} dashboard={dashboard}
            suppliers={suppliers} loadingSuppliers={loadingSuppliers} importMetadata={importMetadata} setImportMetadata={setImportMetadata}
            onManageSuppliers={() => setActivePage('suppliers')} renderIdentifier={renderIdentifier} />}
          {activePage === 'orders' && <OrdersScreen t={t} direction={direction} orders={orders} suppliers={suppliers}
            filters={{ orderSearch, setOrderSearch, orderStatus, setOrderStatus, orderSupplier, setOrderSupplier }}
            pagination={{ orderPageOffset, orderPageSize, setOrderOffset, setOrderPageSize }}
            loadingOrders={loadingOrders} savingOrder={savingOrder} preparingPrint={preparingPrint} renderIdentifier={renderIdentifier}
            onImport={() => setActivePage('import')} openOrderAction={openOrderAction} setPreviewOrder={setPreviewOrder} exportOrderSummary={exportOrderSummary} />}
          {activePage === 'suppliers' && <SuppliersScreen t={t} direction={direction} matchingSuppliers={matchingSuppliers}
            filters={{ supplierSearch, setSupplierSearch, supplierStatus, setSupplierStatus }}
            pagination={{ supplierPageOffset, supplierPageSize, setSupplierOffset, setSupplierPageSize }}
            loadingSuppliers={loadingSuppliers} savingSupplier={savingSupplier} preparingPrint={preparingPrint} openSupplierForm={openSupplierForm}
            onViewOrders={(supplier) => { setOrderSearch(''); setOrderStatus(''); setOrderSupplier(String(supplier.id)); setOrderOffset(0); setActivePage('orders'); }}
            onToggleSupplier={(supplier) => { setSupplierError(''); setSupplierToToggle(supplier); }} />}
          {activePage === 'sales' && <SalesScreen t={t} direction={direction} sales={sales}
            filters={{ salesSearch, setSalesSearch, fromDate, setFromDate, toDate, setToDate }}
            pagination={{ salesPageOffset, salesPageSize, setSalesOffset, setSalesPageSize, saleCardsPageOffset, saleCardsPageSize, setSaleCardsOffset, setSaleCardsPageSize }}
            details={{ selectedSale, setSelectedSale, selectedSaleRecord, saleCategories, saleCategory, setSaleCategory, visibleSaleCards }}
            preparingPrint={preparingPrint} printingSale={printingSale} renderIdentifier={renderIdentifier}
            notice={notice} dismissNotice={() => setNotice(null)}
            openSaleDetails={openSaleDetails} saveCardsFile={saveCardsFile} printSaleCards={printSaleCards} />}
          {activePage === 'reports' && <ReportsScreen t={t} direction={direction} sales={sales} fromDate={fromDate} toDate={toDate} preparingPrint={preparingPrint}
            onFromDateChange={(value) => setSaleDateFilter(setFromDate, value)}
            onToDateChange={(value) => setSaleDateFilter(setToDate, value)}
            onClearDates={() => { setFromDate(''); setToDate(''); }}
            onOpenSale={(id) => { setActivePage('sales'); openSaleDetails(id); }} />}
        </div>
        <footer className="app-footer">
          <span className="footer-attribution" dir="ltr">
            <img src={masalLogo} alt="" />
            <span>&copy; {new Date().getFullYear()} Masal - Samer Alsudani</span>
          </span>
          <span>{t.allRightsReserved}</span>
          <span>{t.appVersion}: {versionError ? t.versionUnavailable : appVersion ? <bdi>{appVersion}</bdi> : '…'}</span>
        </footer>
      </section>

      <div className={`copy-notice${copyNotice ? ` ${copyNotice.type}` : ''}`} role="status" aria-live="polite">
        {copyNotice?.text}
        {copyNotice?.type === 'error' && <button type="button" onClick={() => setCopyNotice(null)} aria-label={t.closeNotice}><FiX /></button>}
      </div>

      <ImportDialogs queue={importQueue} t={t} renderIdentifier={renderIdentifier} />
      {logoutOpen && (
        <div className="modal-backdrop" role="presentation">
          <form className="sale-modal" role="dialog" aria-modal="true" aria-labelledby="logout-title" onSubmit={confirmLogout}>
            <h2 id="logout-title">{t.logout}</h2>
            <p>{t.logoutWarning}</p>
            {logoutError && <div className="notice error" role="alert">{logoutError}</div>}
            <div className="modal-actions">
              <button type="button" className="button button-outline" autoFocus disabled={logoutBusy} onClick={() => setLogoutOpen(false)}>{t.cancel}</button>
              <button type="submit" className="button button-primary" disabled={logoutBusy}>{logoutBusy ? t.loading : t.logout}</button>
            </div>
          </form>
        </div>
      )}
      {previewOrder && (
        <OrderPreview order={previewOrder} language={language} t={t} direction={direction}
          pageSize={previewOrderPageSize} setPageSize={setPreviewOrderPageSize}
          onClose={() => setPreviewOrder(null)} onCardDeleted={handleOrderCardDeleted}
          renderIdentifier={renderIdentifier} />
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
            <CompanySelect t={t} companies={companies} value={saleForm.companyId} disabled={savingSale || loadingCompanies}
              onChange={(companyId) => setSaleForm({ ...saleForm, companyId })} autoFocus />
            <button type="button" className="text-button" disabled={savingSale} onClick={() => { closeSaleDialog(); setActivePage('companies'); }}>{t.manageCompanies}</button>
            <label>{t.saleSource}<input value={saleForm.source} onChange={(event) => setSaleForm({ ...saleForm, source: event.target.value })} placeholder={t.optionalSourcePlaceholder} /></label>
            <label>{t.saleDate}<input type="date" required value={saleForm.saleDate} onChange={(event) => setSaleForm({ ...saleForm, saleDate: event.target.value })} /></label>
            <div className="modal-actions"><button type="button" className="button button-outline" onClick={closeSaleDialog}>{t.cancel}</button><button type="submit" className="button button-primary" disabled={savingSale || loadingCompanies || !companies?.some((company) => String(company.id) === saleForm.companyId)}>{savingSale ? t.savingSale : pendingSaleExport?.format === 'print' ? t.confirmSaleAndPrint : pendingSaleExport ? t.confirmSaleAndExport(pendingSaleExport.format.toUpperCase()) : t.confirmSale}</button></div>
          </form>
        </div>
      )}
    </main>
  );
}

export default App;
