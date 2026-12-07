import { useMemo, useRef, useState } from 'react';
import { localizeError } from '../i18n.js';
import { getImportOrders, removeUploadedCategory, uploadImportOrders, withMissingExpirationDate } from '../import-queue.js';
import { parseUploadedTextFile } from '../utils.js';

export default function useImportQueue({ t, language, importMetadata, parseFile, setNotice, onUploaded }) {
  const [loadingImportFiles, setLoadingImportFiles] = useState(false);
  const [uploadingImports, setUploadingImports] = useState(false);
  const uploadingImportsRef = useRef(false);
  const [importStatuses, setImportStatuses] = useState(() => new Map());
  const [completedImports, setCompletedImports] = useState(() => new Map());
  const [resetQueueConfirmation, setResetQueueConfirmation] = useState(false);
  const [duplicateReview, setDuplicateReview] = useState(null);
  const [duplicateSearch, setDuplicateSearch] = useState('');
  const [duplicateOffset, setDuplicateOffset] = useState(0);
  const [importRows, setImportRows] = useState([]);
  const [importBatches, setImportBatches] = useState(() => new Map());
  const [importExpirationDates, setImportExpirationDates] = useState(() => new Map());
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
  const flash = (type, text) => setNotice({ type, text });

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
    if (!files.length || !window.cardApp || uploadingImportsRef.current) return;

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

      newRows.push({ id: ++nextImportRowId.current, file, kind, cards, errorMessage });
    }

    setImportRows((current) => [...current, ...newRows]);
    setImportBatches(batches);
    setLoadingImportFiles(false);
  };

  const retryImportBatch = async (category) => {
    if (uploadingImportsRef.current) return;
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
    if (loadingImportFiles || uploadingImportsRef.current || !window.cardApp) return;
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

  const uploadImportRows = async (orders) => {
    if (!orders.length || !window.cardApp || uploadingImportsRef.current || loadingImportFiles) return;
    uploadingImportsRef.current = true;
    setUploadingImports(true);
    setNotice(null);
    try {
      const succeeded = await uploadImportOrders(orders, async (row) => {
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
      if (succeeded) await onUploaded();
    } finally {
      uploadingImportsRef.current = false;
      setUploadingImports(false);
    }
  };

  const removeImportRow = (rowId) => {
    if (uploadingImportsRef.current || loadingImportFiles) return;
    const remaining = importRows.filter((row) => row.id !== rowId);
    const categories = new Set(remaining.flatMap((row) => row.cards.map((card) => card.category)));
    setImportRows(remaining);
    setImportBatches((current) => new Map([...current].filter(([category]) => categories.has(category))));
    setImportExpirationDates((current) => new Map([...current].filter(([category]) => categories.has(category))));
    setCompletedImports(new Map());
    setImportStatuses(new Map());
  };

  const resetImportQueue = () => {
    if (uploadingImportsRef.current || loadingImportFiles) return;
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

  return {
    loadingImportFiles, uploadingImports, importStatuses, completedImports, importRows,
    importExpirationDates, setImportExpirationDates, pastedText, setPastedText, pasteCategory, setPasteCategory,
    importOrders, addImportFiles, addPastedContent, retryImportBatch, uploadImportRows, removeImportRow,
    resetQueueConfirmation, setResetQueueConfirmation, resetImportQueue,
    duplicateReview, setDuplicateReview, duplicateSearch, setDuplicateSearch,
    duplicateOffset, setDuplicateOffset, matchingDuplicates,
  };
}
