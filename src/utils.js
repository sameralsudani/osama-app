/* eslint-disable no-loop-func */
/* eslint-disable no-undef */
import * as XLSX from 'xlsx';
import defaultCategoryTags from '../electron/assets/category-tags.json' with { type: 'json' };
import { filePart, formatLocalDateTime, txtFileName as buildTxtFileName } from '../electron/card-txt.mjs';
export { filePart, formatCardTxt, formatLocalDateTime } from '../electron/card-txt.mjs';

let categoryTags = defaultCategoryTags;
let categoryAliases = [];

export function setCategoryRegistry(categories) {
  categoryTags = Object.fromEntries(categories.map(({ code, label }) => [code, label]));
  categoryAliases = categories.flatMap(({ code, aliases = [] }) => aliases.map((alias) => [code, alias]));
}

export const getCategoryCodes = () => Object.keys(categoryTags);

export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const formatOrderDate = (orderDate, createdAtUtc, periods) =>
  createdAtUtc ? formatLocalDateTime(createdAtUtc, periods) : orderDate;

export const maskPin = (pin) => {
  const value = String(pin ?? '');
  return '*'.repeat(Math.max(0, value.length - 4)) + value.slice(-4);
};

export const cardExportRows = (cards, sale = {}) => cards.map((card) => ({
  SerialNumber: card.serial,
  PIN: card.pin,
  Denomination: getCategoryLabel(card.category),
  Currency: '',
  ExpiryDate: card.expiresOn || '',
  ProductSKU: getCategoryLabel(card.category),
  State: card.status,
  OwnerId: '',
  CardID: card.cardId,
  Supplier: card.supplier || '',
  Company: sale.company || card.company || '',
  FileNumber: sale.fileNumber || card.printId || '',
  SaleDate: sale.saleDate || card.saleDate || '',
  Batch: card.batch || '',
}));

export const SALES_HISTORY_COLUMNS = [
  { key: 'number', header: '#', value: (card, index) => index + 1 },
  { key: 'serial', header: 'Serial number', value: (card) => card.serial },
  { key: 'category', header: 'Category', value: (card) => getCategoryLabel(card.category) },
  { key: 'cardId', header: 'Card ID', value: (card) => card.cardId },
  { key: 'printId', header: 'File/Print ID', value: (card) => card.printId },
  { key: 'saleDate', header: 'Sale date', value: (card) => card.saleDate },
  { key: 'company', header: 'Company', value: (card) => card.company || '' },
  { key: 'supplier', header: 'Supplier', value: (card) => card.supplier || '' },
  { key: 'exportFormat', header: 'Export format', value: (card) => card.exportFormat?.toUpperCase() || '' },
  { key: 'batch', header: 'Batch', value: (card) => card.batch || '' },
  { key: 'expiresOn', header: 'Expiry date', value: (card) => card.expiresOn || '' },
  { key: 'status', header: 'Status', value: (card) => card.status === 'returned' ? 'Returned' : 'Sold' },
  { key: 'returnedAt', header: 'Returned at', value: (card) => card.returnedAt || '' },
];

// The exported report is always in English, whatever the app language.
export const salesHistoryWorkbook = (history, columnKeys) => {
  const columns = SALES_HISTORY_COLUMNS.filter(({ key }) => !columnKeys || columnKeys.includes(key));
  const sheet = XLSX.utils.aoa_to_sheet([
    columns.map(({ header }) => header),
    ...history.map((card, index) => columns.map(({ value }) => value(card, index))),
  ]);
  sheet['!cols'] = columns.map(({ key }) => ({ wch: key === 'number' ? 8 : 20 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sales');
  return workbook;
};

export const getDateTime = () => {
  var now = new Date();
  var year = now.getFullYear();
  var month = now.getMonth() + 1;
  var day = now.getDate();
  var hour = now.getHours();
  var minute = now.getMinutes();
  var second = now.getSeconds();
  if (month.toString().length == 1) {
    month = '0' + month;
  }
  if (day.toString().length == 1) {
    day = '0' + day;
  }
  if (hour.toString().length == 1) {
    hour = '0' + hour;
  }
  if (minute.toString().length == 1) {
    minute = '0' + minute;
  }
  if (second.toString().length == 1) {
    second = '0' + second;
  }
  var dateTime = year + '-' + month + '-' + day;
  return dateTime;
};

export const agentInitialState = {
  0: null,
  1: null,
  2: null,
  3: null,
  4: null,
  5: null,
  6: null,
  7: null,
  8: null,
  9: null,
  10: null,
  11: null,
  12: null,
  13: null,
  14: null,
  15: null,
  16: null,
  17: null,
  18: null,
  19: null,
  20: null,
  21: null,
  22: null,
};

export const getInitialState = () => {
  return {
    EV5C: {
      quantity: 0,
      category: 'EV5C',
      availableCards: 0,
    },
    EV7C: {
      quantity: 0,
      category: 'EV7C',
      availableCards: 0,
    },
    EV1: {
      quantity: 0,
      category: 'EV1',
      availableCards: 0,
    },
    EV2: {
      quantity: 0,
      category: 'EV2',
      availableCards: 0,
    },
    EV3: {
      quantity: 0,
      category: 'EV3',
      availableCards: 0,
    },
    EV5: {
      quantity: 0,
      category: 'EV5',
      availableCards: 0,
    },
    EVD1: {
      quantity: 0,
      category: 'EVD1',
      availableCards: 0,
    },
    EV6: {
      quantity: 0,
      category: 'EV6',
      availableCards: 0,
    },
    EV10: {
      quantity: 0,
      category: 'EV10',
      availableCards: 0,
    },
    EVD2: {
      quantity: 0,
      category: 'EVD2',
      availableCards: 0,
    },
    EV15: {
      quantity: 0,
      category: 'EV15',
      availableCards: 0,
    },
    EV18: {
      quantity: 0,
      category: 'EV18',
      availableCards: 0,
    },
    EV25: {
      quantity: 0,
      category: 'EV25',
      availableCards: 0,
    },
    EV35: {
      quantity: 0,
      category: 'EV35',
      availableCards: 0,
    },
    EV40: {
      quantity: 0,
      category: 'EV40',
      availableCards: 0,
    },
    EV50: {
      quantity: 0,
      category: 'EV50',
      availableCards: 0,
    },
    EV1H: {
      quantity: 0,
      category: 'EV1H',
      availableCards: 0,
    },
    EB6: {
      quantity: 0,
      category: 'EB6',
      availableCards: 0,
    },
    EB12: {
      quantity: 0,
      category: 'EB12',
      availableCards: 0,
    },
    EB25: {
      quantity: 0,
      category: 'EB25',
      availableCards: 0,
    },
    EB35: {
      quantity: 0,
      category: 'EB35',
      availableCards: 0,
    },
    EB55: {
      quantity: 0,
      category: 'EB55',
      availableCards: 0,
    },
    EVU5: {
      quantity: 0,
      category: 'EVU5',
      availableCards: 0,
    },
  };
};

export const getCategoryTag = (category) =>
  Object.hasOwn(categoryTags, category) ? categoryTags[category] : undefined;

export const getCategoryLabel = (category) => getCategoryTag(category) || category;

export const hasSingleCardCategory = (cards) =>
  cards.length > 0 && typeof cards[0].category === 'string' && cards[0].category.trim() !== '' &&
  cards.every((card) => card.category === cards[0].category);

export function txtFileName(cards, company, date = new Date()) {
  return buildTxtFileName(cards, company, date, categoryTags);
}

export function pdfFileName(cards, company, date = new Date()) {
  const categories = [...new Set(cards.map((card) => getCategoryLabel(card.category)))];
  const stamp = [
    date.getFullYear(), date.getMonth() + 1, date.getDate(),
    date.getHours(), date.getMinutes(), date.getSeconds(),
  ].map((part, index) => index ? String(part).padStart(2, '0') : String(part)).join('_');
  return [filePart(company), cards.length, ...categories.map(filePart), stamp].join('_') + '.pdf';
}

const normalizeVoucherCategory = (value) => {
  const normalized = String(value || '').trim().toUpperCase();

  if (!normalized) return null;

  const compact = normalized.replace(/\s+/g, '').replace(/_/g, '');
  const codeMatch = Object.keys(categoryTags).find((code) =>
    code.toUpperCase().replace(/[\s_]/g, '') === compact);
  if (codeMatch) return codeMatch;
  const tagMatch = Object.entries(categoryTags).find(([, tag]) =>
    tag.toUpperCase().replace(/[\s_]/g, '') === compact);
  if (tagMatch) return tagMatch[0];
  const aliasMatch = categoryAliases.find(([, alias]) =>
    alias.toUpperCase().replace(/[\s_]/g, '') === compact);
  if (aliasMatch) return aliasMatch[0];
  const defaultTagMatch = Object.entries(defaultCategoryTags).find(([, tag]) =>
    tag.toUpperCase().replace(/[\s_]/g, '') === compact);
  if (defaultTagMatch) return defaultTagMatch[0];

  if (compact.includes('E100K') || /(?:^|[^A-Z0-9])100K(?:$|[^A-Z0-9])|(?:^|[^A-Z0-9])EV1H(?:$|[^A-Z0-9])/.test(compact)) {
    return 'EV1H';
  }

  const categoryCodeMatch = compact.match(
    /((?:EVU|EVD|EV|EB|ED)\d+[A-Z]?K?|E\d+K)/
  );
  if (categoryCodeMatch) {
    const categoryCode = categoryCodeMatch[1].replace(/K$/, '');
    if (/^E\d+$/i.test(categoryCode)) {
      return categoryCode.replace(/^E/i, 'EV').toUpperCase();
    }
    return categoryCode.toUpperCase();
  }

  if (/(?:^|[^A-Z])E?50K(?:$|[^A-Z])|(?:^|[^A-Z])EV50(?:$|[^A-Z])|(?:^|[^A-Z])EV50K(?:$|[^A-Z])/.test(compact)) {
    return 'EV50';
  }
  if (/(?:^|[^A-Z])E?40K(?:$|[^A-Z])|(?:^|[^A-Z])EV40(?:$|[^A-Z])|(?:^|[^A-Z])EV40K(?:$|[^A-Z])/.test(compact)) {
    return 'EV40';
  }
  if (/(?:^|[^A-Z])E?25K(?:$|[^A-Z])|(?:^|[^A-Z])EV25(?:$|[^A-Z])|(?:^|[^A-Z])EV25K(?:$|[^A-Z])/.test(compact)) {
    return 'EV25';
  }
  if (/(?:^|[^A-Z])E?15K(?:$|[^A-Z])|(?:^|[^A-Z])EV15(?:$|[^A-Z])|(?:^|[^A-Z])EV15K(?:$|[^A-Z])/.test(compact)) {
    return 'EV15';
  }
  if (/(?:^|[^A-Z])E?10K(?:$|[^A-Z])|(?:^|[^A-Z])EV10(?:$|[^A-Z])|(?:^|[^A-Z])EV10K(?:$|[^A-Z])/.test(compact)) {
    return 'EV10';
  }
  if (/(?:^|[^A-Z])E?5K(?:$|[^A-Z])|(?:^|[^A-Z])EV5(?:$|[^A-Z])|(?:^|[^A-Z])EV5K(?:$|[^A-Z])/.test(compact)) {
    return 'EV5';
  }

  const amountMatch = normalized.match(/(\d{1,6})(?:\.\d+)?\s*(?:IQD|KD)?/);
  if (!amountMatch) return null;

  const amount = Number(amountMatch[1]);
  const exactCategory = Object.entries(categoryTags).find(([, tag]) =>
    tag.toUpperCase() === `${amount}IQD`)?.[0]
    || categoryAliases.find(([, alias]) => alias.toUpperCase() === `${amount}IQD`)?.[0]
    || Object.entries(defaultCategoryTags).find(([category, tag]) =>
      category.startsWith('EV') && tag === `${amount}IQD`)?.[0];
  if (exactCategory) return exactCategory;
  if (amount > 100000) return null;
  if (amount >= 95000) return 'EV1H';
  if (amount >= 45000) return 'EV50';
  if (amount >= 35000) return 'EV40';
  if (amount >= 22000) return 'EV25';
  if (amount >= 12000) return 'EV15';
  if (amount >= 9000) return 'EV10';
  if (amount >= 4500) return 'EV5';

  return null;
};

const parseSerialVoucherRows = (rows, pinLength, selectedCategory = '') => {
  const resolveCategoryFromText = (value) => normalizeVoucherCategory(value);

  return rows
    .map((row) => String(row).replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim())
    .map((row) => {
      const serial =
        row.match(/(?:Serial(?:\s*Number)?|SN|S\/N)\s*[:：]?\s*([0-9]{10,11})/i)?.[1] ||
        row.match(/(?:^|\D)([0-9]{10,11})(?=\D*(?:PIN|Pin|Expiry|SN|Serial))/i)?.[1];
      const pin = row.match(
        new RegExp(`(?:Pin|PIN)\\s*[:：]?\\s*([0-9]{${pinLength}})(?![0-9])`, 'i')
      )?.[1];
      const expirationDate = row.match(
        /Expiry\s*Date\s*:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i
      )?.[1] || row.match(/([0-9]{4}-[0-9]{2}-[0-9]{2})/i)?.[1];
      const category = selectedCategory || resolveCategoryFromText(row);

      if (!serial || !pin || !category) {
        return null;
      }

      return `${serial},${pin},${expirationDate || ''},${category}`;
    })
    .filter(Boolean);
};

const getStructuredVoucherColumns = (rows) => {
  const normalizeHeader = (header) =>
    String(header).replace(/[\s_-]/g, '').toLowerCase();
  const headers = rows[0]?.map(normalizeHeader) || [];
  const findIndex = (names) =>
    names.map((name) => headers.indexOf(name)).find((index) => index >= 0);
  const serialIndex = findIndex(['serialnumber', 'serial', 'sn']);
  const pinIndex = findIndex(['pin', 'pinnumber']);
  const expiryIndex = findIndex(['expirydate', 'expirationdate', 'expiry']);
  const productIndex = findIndex(['productsku', 'product', 'category', 'productcode']);
  const denominationIndex = findIndex(['denomination', 'amount', 'value']);
  const hasHeaders = serialIndex !== undefined && pinIndex !== undefined &&
    (productIndex !== undefined || denominationIndex !== undefined);

  return { serialIndex, pinIndex, expiryIndex, productIndex, denominationIndex, hasHeaders };
};

const parseStructuredVoucherRows = (rows, pinLength, selectedCategory = '', padMissingLeadingZero = true) => {
  const resolveCategoryFromText = (value) => normalizeVoucherCategory(value);
  const { serialIndex, pinIndex, expiryIndex, productIndex, denominationIndex, hasHeaders } =
    getStructuredVoucherColumns(rows);

  const parseRow = (row) => {
    let serial;
    let pin;
    let expirationDate;
    let productSku;

    if (hasHeaders) {
      serial = String(row[serialIndex] || '').trim();
      pin = String(row[pinIndex] || '').trim();
      expirationDate = String(row[expiryIndex] || '').trim().slice(0, 10);
      productSku = String(row[productIndex] || '').trim().toUpperCase();
    } else {
      const values = row.map((value) => String(value || '').trim());
      serial = values.find((value) => /^\d{10,11}$/.test(value));
      pin = values.find((value) => /^\d{13,18}$/.test(value) && value !== serial);
      expirationDate = values.find((value) => /^\d{4}-\d{2}-\d{2}/.test(value))?.slice(0, 10);
      productSku =
        values.find((value) => /^(EV|EB)\d+K?$/.test(value.toUpperCase()))?.toUpperCase() ||
        values.find((value) => /(?:E\d+K|\d+K|\d+\s*IQD|\d+\.\d+\s*IQD)/i.test(value)) ||
        null;
    }

    const normalizedProductSku = productSku?.replace(/K$/, '');
    const category =
      selectedCategory || resolveCategoryFromText(productSku) ||
      (hasHeaders
        ? resolveCategoryFromText(
            denominationIndex >= 0 ? row[denominationIndex] : null
          )
        : null) ||
      (/^[A-Z]{2,3}\d+[A-Z]?$/.test(normalizedProductSku || '')
        ? normalizedProductSku
        : null);

    if (padMissingLeadingZero && !selectedCategory && expirationDate && /^\d+$/.test(pin) && !pin.startsWith('0') && pin.length === pinLength - 1) {
      pin = pin.padStart(pinLength, '0');
    }

    if (
      /^\d{10,11}$/.test(String(serial || '')) &&
      new RegExp(`^\\d{${pinLength}}$`).test(String(pin || '')) &&
      category
    ) {
      return `${serial},${pin},${expirationDate || ''},${category}`;
    }

    return null;
  };

  return rows.slice(hasHeaders ? 1 : 0).map(parseRow).filter(Boolean);
};

const parseSmsExportRows = (rows, pinLength, selectedCategory = '') => {
  const categoryMap = {
    E100K: 'EV1H',
    E10K: 'EV10',
    E5K: 'EV5',
    E25K: 'EV25',
    E40K: 'EV40',
    E50K: 'EV50',
    E15K: 'EV15',
    EV1K: 'EV1',
    EV10K: 'EV10',
    EV5K: 'EV5',
    EV25K: 'EV25',
    EV40K: 'EV40',
    EV50K: 'EV50',
    EV15K: 'EV15',
    EV1H: 'EV1',
  };

  return rows
    .map((row) => String(row).replace(/\s+/g, ' ').trim())
    .map((row) => {
      const voucherMatch = row.match(
        new RegExp(`SN\\s*[:：]?\\s*([0-9]{${pinLength}})\\D+([0-9]{11})`, 'i')
      );
      const categoryCode = row.match(
        /(E100K|E10K|E5K|E25K|E40K|E50K|E15K)/i
      )?.[1];

      if (!voucherMatch || (!categoryCode && !selectedCategory)) {
        return null;
      }

      const voucherTail = row.slice(voucherMatch.index + voucherMatch[0].length).split(',')[0];
      const dayFirstDate = voucherTail.match(/\b(\d{2})-(\d{2})-(20\d{2})\b/);
      let expirationDate;
      if (dayFirstDate) {
        const [, day, month, year] = dayFirstDate;
        const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
        if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === `${year}-${month}-${day}`) {
          expirationDate = `${year}-${month}-${day}`;
        }
      } else {
        expirationDate = voucherTail.match(/(20\d{2}-\d{2}-\d{2})/)?.[1];
      }

      const [, pin, serial] = voucherMatch;
      return `${serial},${pin},${expirationDate || ''},${selectedCategory || categoryMap[categoryCode.toUpperCase()]}`;
    })
    .filter(Boolean);
};

export const buildExportGroups = (documents = []) => {
  const uniqueDocuments = documents
    .filter((card) => card.sn && card.pin && card.category)
    .reduce((acc, current) => {
      const existing = acc.find((item) => item.sn === current.sn);
      if (existing) {
        return acc;
      }
      return acc.concat([current]);
    }, []);

  const groupedDocumentsByCategory = uniqueDocuments.reduce((groups, row) => {
    return {
      ...groups,
      [row.category]: [...(groups[row.category] || []), row],
    };
  }, {});

  return Object.values(groupedDocumentsByCategory).map((categoryRows) => {
    const [firstRow] = categoryRows;

    return [
      {
        category: firstRow.category,
        batch: firstRow.batch,
        expirationDate: firstRow.expirationDate,
      },
      ...categoryRows.map((item) => ({
        sn: item.sn,
        pin: item.pin,
        status: item.status,
      })),
    ];
  });
};


export const agentCategories = [
  {
    category: 'EV5C',
    quantity: 0,
    image: '/images/500IQD.jpg',
    categoryTag: '500IQD',
    categoryId: 1,
  },
  {
    category: 'EV7C',
    quantity: 0,
    image: '/images/750IQD.jpg',
    categoryTag: '750IQD',
    categoryId: 2,
  },
  {
    category: 'EV1',
    quantity: 0,
    image: '/images/1000IQD.jpg',
    categoryTag: '1000IQD',
    categoryId: 3,
  },
  {
    category: 'EV2',
    quantity: 0,
    image: '/images/2000IQD.jpg',
    categoryTag: '2000IQD',
    categoryId: 4,
  },
  {
    category: 'EV3',
    quantity: 0,
    image: '/images/3000IQD.jpg',
    categoryTag: '3000IQD',
    categoryId: 5,
  },
  {
    category: 'EV5',
    quantity: 0,
    image: '/images/5000IQD.jpg',
    categoryTag: '5000IQD',
    categoryId: 6,
  },
  {
    category: 'EVD1',
    quantity: 0,
    image: '/images/5GB.jpg',
    categoryTag: '5GB',
    categoryId: 7,
  },
  {
    category: 'EV6',
    quantity: 0,
    image: '/images/6000IQD.jpg',
    categoryTag: '6000IQD',
    categoryId: 8,
  },
  {
    category: 'EV10',
    quantity: 0,
    image: '/images/10000IQD.jpg',
    categoryTag: '10000IQD',
    categoryId: 9,
  },
  {
    category: 'EVD2',
    quantity: 0,
    image: '/images/10GB.jpg',
    categoryTag: '10GB',
    categoryId: 10,
  },
  {
    category: 'EV15',
    quantity: 0,
    image: '/images/15000IQD.jpg',
    categoryTag: '15000IQD',
    categoryId: 11,
  },
  {
    category: 'EV18',
    quantity: 0,
    image: '/images/18000IQD.jpg',
    categoryTag: '18000IQD',
    categoryId: 12,
  },
  {
    category: 'EV25',
    quantity: 0,
    image: '/images/25000IQD.jpg',
    categoryTag: '25000IQD',
    categoryId: 13,
  },
  {
    category: 'EV35',
    quantity: 0,
    image: '/images/35000IQD.jpg',
    categoryTag: '35000IQD',
    categoryId: 14,
  },
  {
    category: 'EV40',
    quantity: 0,
    image: '/images/40000IQD.jpg',
    categoryTag: '40000IQD',
    categoryId: 15,
  },
  {
    category: 'EV50',
    quantity: 0,
    image: '/images/50000IQD.jpg',
    categoryTag: '50000IQD',
    categoryId: 16,
  },
  {
    category: 'EV1H',
    quantity: 0,
    image: '/images/100000IQD.jpg',
    categoryTag: '100000IQD',
    categoryId: 17,
  },
  {
    category: 'EB6',
    quantity: 0,
    image: '/images/Max6000.jpg',
    categoryTag: 'Max6000',
    categoryId: 18,
  },
  {
    category: 'EB12',
    quantity: 0,
    image: '/images/Max12000.jpg',
    categoryTag: 'Max12000',
    categoryId: 19,
  },
  {
    category: 'EB25',
    quantity: 0,
    image: '/images/Max25000.jpg',
    categoryTag: 'Max25000',
    categoryId: 20,
  },
  {
    category: 'EB35',
    quantity: 0,
    image: '/images/Max35000.jpg',
    categoryTag: 'Max35000',
    categoryId: 21,
  },
  {
    category: 'EB55',
    quantity: 0,
    image: '/images/Max55000.jpg',
    categoryTag: 'Max55000',
    categoryId: 22,
  },

  {
    category: 'EVU5',
    quantity: 0,
    image: '/images/Internet_premium_free50k.jpg',
    categoryTag: 'Internet_premium_free50k',
    categoryId: 23,
  },
];



export const adminSectionOptions = [
  'Select All',
  'Admins',
  'Main',
  'Agents',
  'Settings',
  'Notifications',
  'Printing List',
  'Orders',
  'Recovery',
  'Sources',
  'Cancel Sale',
];
export const agentSectionOptions = [
  'Select All',
  'Printing List',
  'Recovery',
  'Reports',
  'PDF-TXT-Sale',
  'Cancel Sale',
  'Agent Sale',
];
export const agentsOptions = [
  'Select All',
  'Centerunified',
  'Alshmokh company',
  'Al-Sultan Company',
];
export const categoriesOptions = [
  'Select All',
  '1000IQD',
  '2000IQD',
  '3000IQD',
  '5000IQD',
  '5GB',
  '6000IQD',
  '10000IQD',
  '10GB',
  '15000IQD',
  '18000IQD',
  '25000IQD',
  '35000IQD',
  '40000IQD',
  '50000IQD',
  '100000IQD',
  '500IQD',
  '750IQD',
  'Max6000',
  'Max120000',
  'Max25000',
  'Max35000',
  'Max55000',
  'Internet_premium_free50k',
];

export const getUpdatedAgentCategories = (quantityObject) => {
  return [
    {
      category: 'EV5C',
      quantity: quantityObject?.hasOwnProperty('EV5C')
        ? quantityObject['EV5C']
        : 0,
      image: '/images/500IQD.jpg',
      categoryTag: '500IQD',
      categoryId: 1,
    },
    {
      category: 'EV7C',
      quantity: quantityObject?.hasOwnProperty('EV7C')
        ? quantityObject['EV7C']
        : 0,
      image: '/images/750IQD.jpg',
      categoryTag: '750IQD',
      categoryId: 2,
    },
    {
      category: 'EV1',
      quantity: quantityObject?.hasOwnProperty('EV1')
        ? quantityObject['EV1']
        : 0,
      image: '/images/1000IQD.jpg',
      categoryTag: '1000IQD',
      categoryId: 3,
    },
    {
      category: 'EV2',
      quantity: quantityObject?.hasOwnProperty('EV2')
        ? quantityObject['EV2']
        : 0,
      image: '/images/2000IQD.jpg',
      categoryTag: '2000IQD',
      categoryId: 4,
    },
    {
      category: 'EV3',
      quantity: quantityObject?.hasOwnProperty('EV3')
        ? quantityObject['EV3']
        : 0,
      image: '/images/3000IQD.jpg',
      categoryTag: '3000IQD',
      categoryId: 5,
    },
    {
      category: 'EV5',
      quantity: quantityObject?.hasOwnProperty('EV5')
        ? quantityObject['EV5']
        : 0,
      image: '/images/5000IQD.jpg',
      categoryTag: '5000IQD',
      categoryId: 6,
    },
    {
      category: 'EVD1',
      quantity: quantityObject?.hasOwnProperty('EVD1')
        ? quantityObject['EVD1']
        : 0,
      image: '/images/5GB.jpg',
      categoryTag: '5GB',
      categoryId: 7,
    },
    {
      category: 'EV6',
      quantity: quantityObject?.hasOwnProperty('EV6')
        ? quantityObject['EV6']
        : 0,
      image: '/images/6000IQD.jpg',
      categoryTag: '6000IQD',
      categoryId: 8,
    },
    {
      category: 'EV10',
      quantity: quantityObject?.hasOwnProperty('EV10')
        ? quantityObject['EV10']
        : 0,
      image: '/images/10000IQD.jpg',
      categoryTag: '10000IQD',
      categoryId: 9,
    },
    {
      category: 'EVD2',
      quantity: quantityObject?.hasOwnProperty('EVD2')
        ? quantityObject['EVD2']
        : 0,
      image: '/images/10GB.jpg',
      categoryTag: '10GB',
      categoryId: 10,
    },
    {
      category: 'EV15',
      quantity: quantityObject?.hasOwnProperty('EV15')
        ? quantityObject['EV15']
        : 0,
      image: '/images/15000IQD.jpg',
      categoryTag: '15000IQD',
      categoryId: 11,
    },
    {
      category: 'EV18',
      quantity: quantityObject?.hasOwnProperty('EV18')
        ? quantityObject['EV18']
        : 0,
      image: '/images/18000IQD.jpg',
      categoryTag: '18000IQD',
      categoryId: 12,
    },
    {
      category: 'EV25',
      quantity: quantityObject?.hasOwnProperty('EV25')
        ? quantityObject['EV25']
        : 0,
      image: '/images/25000IQD.jpg',
      categoryTag: '25000IQD',
      categoryId: 13,
    },
    {
      category: 'EV35',
      quantity: quantityObject?.hasOwnProperty('EV35')
        ? quantityObject['EV35']
        : 0,
      image: '/images/35000IQD.jpg',
      categoryTag: '35000IQD',
      categoryId: 14,
    },
    {
      category: 'EV40',
      quantity: quantityObject?.hasOwnProperty('EV40')
        ? quantityObject['EV40']
        : 0,
      image: '/images/40000IQD.jpg',
      categoryTag: '40000IQD',
      categoryId: 15,
    },
    {
      category: 'EV50',
      quantity: quantityObject?.hasOwnProperty('EV50')
        ? quantityObject['EV50']
        : 0,
      image: '/images/50000IQD.jpg',
      categoryTag: '50000IQD',
      categoryId: 16,
    },
    {
      category: 'EV1H',
      quantity: quantityObject?.hasOwnProperty('EV1H')
        ? quantityObject['EV1H']
        : 0,
      image: '/images/100000IQD.jpg',
      categoryTag: '100000IQD',
      categoryId: 17,
    },

    {
      category: 'EB6',
      quantity: quantityObject?.hasOwnProperty('EB6')
        ? quantityObject['EB6']
        : 0,
      image: '/images/Max6000.jpg',
      categoryTag: 'Max6000',
      categoryId: 18,
    },
    {
      category: 'EB12',
      quantity: quantityObject?.hasOwnProperty('EB12')
        ? quantityObject['EB12']
        : 0,
      image: '/images/Max12000.jpg',
      categoryTag: 'Max12000',
      categoryId: 19,
    },
    {
      category: 'EB25',
      quantity: quantityObject?.hasOwnProperty('EB25')
        ? quantityObject['EB25']
        : 0,
      image: '/images/Max25000.jpg',
      categoryTag: 'Max25000',
      categoryId: 20,
    },
    {
      category: 'EB35',
      quantity: quantityObject?.hasOwnProperty('EB35')
        ? quantityObject['EB35']
        : 0,
      image: '/images/Max35000.jpg',
      categoryTag: 'Max35000',
      categoryId: 21,
    },
    {
      category: 'EB55',
      quantity: quantityObject?.hasOwnProperty('EB55')
        ? quantityObject['EB55']
        : 0,
      image: '/images/Max55000.jpg',
      categoryTag: 'Max55000',
      categoryId: 22,
    },

    {
      category: 'EVU5',
      quantity: quantityObject?.hasOwnProperty('EVU5')
        ? quantityObject['EVU5']
        : 0,
      image: '/images/Internet_premium_free50k.jpg',
      categoryTag: 'Internet_premium_free50k',
      categoryId: 23,
    },
  ];
};

export const getFormUploadedEvdDocumentsObject = (
  files,
  setFormUploadedDocumentsObject
) => {
  let dataRow;
  let fileContentArray;
  let uploadedDocumentObject = {};

  // loop through form uploaded files (files) one by one and create a an array of cards for each file
  for (let i = 0; i < files?.length; i++) {
    let uploadedDocumentArray = [];
    // When a file is selected
    const reader = new FileReader();
    reader.readAsText(files[i]);
    reader.onload = () => {
      if (reader?.result) {
        fileContentArray = reader.result?.split(/\r?\n/);
        //uploadedDoc info
        const element = fileContentArray[0];
        const propertyIndex = element.split(',');

        const firstRowStr = `batch: ${propertyIndex[0]}, quantity: ${propertyIndex[1]}, category: ${propertyIndex[2]}, tag: ${propertyIndex[3]}`;

        let firstRowObject = firstRowStr
          .split(',')
          .map((keyVal) => {
            return keyVal.split(':').map((_) => _.trim());
          })
          .reduce((accumulator, currentValue) => {
            accumulator[currentValue[0]] = currentValue[1];
            return accumulator;
          }, {});

        uploadedDocumentArray?.push(firstRowObject);

        // we need to start from row 1 in the form document because row 0 (firstRowObject) is already created
        for (let index = 1; index < fileContentArray.length; index++) {
          const element = fileContentArray[index];

          const keyIndex = element.split(',');
          if (keyIndex[2]) {
            uploadedDocumentArray[0].expirationDate = `${keyIndex[2]}`;
          }

          const rowStr = `sn: ${keyIndex[0]}, pin: ${keyIndex[1]}, category: ${propertyIndex[2]},status: available`;
          dataRow = rowStr
            .split(',')
            .map((keyVal) => {
              return keyVal.split(':').map((_) => _.trim());
            })
            .reduce((accumulator, currentValue) => {
              accumulator[currentValue[0]] = currentValue[1];
              return accumulator;
            }, {});

          uploadedDocumentArray?.push(dataRow);
        }
        // console.log('🚀 ~ uploadedDocumentArray:', uploadedDocumentArray);

        // Filter out all unwanted rows
        const cleanUploadedDocumentArray = uploadedDocumentArray.filter(
          (item) => {
            return (
              item.hasOwnProperty('batch') ||
              (item?.sn?.length === 11 &&
                (item?.pin?.length === 14 || item?.pin?.length === 15))
            );
          }
        );

        const finalUploadedDocumentArray = cleanUploadedDocumentArray.map(
          (item) => {
            return {
              ...item,
            };
          }
        );

        uploadedDocumentObject = {
          ...uploadedDocumentObject,
          [uploadedDocumentArray[0].batch]: finalUploadedDocumentArray,
        };
        setFormUploadedDocumentsObject(uploadedDocumentObject);
      }
    };

    reader.onerror = () => {
      console.log('file error', reader.error);
    };
  }
};

export const getFormUploadedEvsDocumentsObject = (
  files,
  category,
  setFormUploadedDocumentsObject
) => {
  let rowObject;
  let fileContentArray;
  let uploadedDocumentObject = {};

  for (let i = 0; i < files?.length; i++) {
    let uploadedDocumentArray = [];
    // When a file is selected
    const reader = new FileReader();
    reader.readAsText(files[i]);
    reader.onload = () => {
      if (reader?.result) {
        fileContentArray = reader.result?.split(/\r?\n/);
        //uploadedDoc info
        const docBatch = Math.floor(Math.random() * 1000000000);

        const firstRowStr = `batch: ${docBatch}, category: ${category}`;

        let firsRowObject = firstRowStr
          .split(',')
          .map((keyVal) => {
            return keyVal.split(':').map((_) => _.trim());
          })
          .reduce((accumulator, currentValue) => {
            accumulator[currentValue[0]] = currentValue[1];
            return accumulator;
          }, {});

        uploadedDocumentArray?.push(firsRowObject);

        // we need to start from row 0 in the form document
        for (let index = 0; index < fileContentArray.length; index++) {
          const element = fileContentArray[index];

          const keyIndex = element.split(',');

          const rowStr = `sn: ${keyIndex[0]}, pin: ${keyIndex[1]}, status: available`;
          rowObject = rowStr
            .split(',')
            .map((keyVal) => {
              return keyVal.split(':').map((_) => _.trim());
            })
            .reduce((accumulator, currentValue) => {
              accumulator[currentValue[0]] = currentValue[1];
              return accumulator;
            }, {});

          uploadedDocumentArray?.push(rowObject);
        }
        // console.log('🚀 ~ uploadedDocumentArray:', uploadedDocumentArray);

        // Filter out all unwanted rows
        const cleanUploadedDocument = uploadedDocumentArray.filter((item) => {
          return (
            item.hasOwnProperty('batch') ||
            (item?.sn?.length === 11 &&
              (item?.pin?.length === 14 || item?.pin?.length === 15))
          );
        });

        const finalUploadedDocumentArray = cleanUploadedDocument.map((item) => {
          return {
            ...item,
          };
        });

        uploadedDocumentObject = {
          ...uploadedDocumentObject,
          [docBatch]: finalUploadedDocumentArray,
        };
        setFormUploadedDocumentsObject(uploadedDocumentObject);
      }
    };

    reader.onerror = () => {
      console.log('file error', reader.error);
    };
  }
};

export const getFormUploadedDocumentsObjectFromExcelForPin15 = (
  files,
  setFormUploadedDocumentsObject
) => {
  let uploadedDocumentObject = {};
  // loop through form uploaded files (files) one by one and create a an array of cards for each file
  for (let i = 0; i < files?.length; i++) {
    const file = files[i];
    const reader = new FileReader();
    let initialDocumentArray = [];
    let dataRowObject;
    let data;

    reader.onload = (event) => {
      const workbook = XLSX.read(event.target.result, { type: 'binary' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      data = XLSX.utils.sheet_to_json(sheet);
      const rawRows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });
      const structuredVoucherRows = parseStructuredVoucherRows(rawRows, 15);
      const serialVoucherTextRows = rawRows.map((row) => row.join(' '));
      let documentArray = [];
      let parsedDocumentArray;

      //Getting parsedDocumentArray from the uploaded document
      // Type 1 excel file with multiple columns
      if (structuredVoucherRows.length > 0) {
        parsedDocumentArray = structuredVoucherRows;
      } else if (serialVoucherTextRows.some((row) =>
        /Serial:\s*[0-9]+.*Pin:\s*[0-9]+.*Expiry Date:/i.test(row)
      )) {
        parsedDocumentArray = parseSerialVoucherRows(
          serialVoucherTextRows.filter((row) =>
            /Serial:\s*[0-9]+.*Pin:\s*[0-9]+.*Expiry Date:/i.test(row)
          ),
          15
        );
      } else if (data[0]?.Content) {
        for (let index = 0; index < data?.length; index++) {
          if (typeof data[index]?.Content === 'string') {
            const row = data[index]?.Content?.trim();
            if (row?.startsWith('القسیمة الإلکترونیة')) {
              documentArray.push(row);

              // Getting parsedDocumentArray
              parsedDocumentArray = documentArray?.map((row) => {
                const SNIndex = row.indexOf('SN');

                // getting 15 digit pin
                const pinIndex = SNIndex + 3;
                const pin = row.slice(pinIndex, pinIndex + 15).trim();

                // getting 11 digit sn
                const sinIndex = pinIndex + 15 + 1;
                const sn = row.slice(sinIndex, sinIndex + 11).trim();

                // Getting 10 digit date
                const dashIndex = row.indexOf('-');
                const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

                let category;
                if (row.includes('E100K')) {
                  category = 'EV1H';
                } else if (row.includes('E10K')) {
                  category = 'EV10';
                } else if (row.includes('E5K')) {
                  category = 'EV5';
                } else if (row.includes('E25K')) {
                  category = 'EV25';
                } else if (row.includes('E40K')) {
                  category = 'EV40';
                } else if (row.includes('E50K')) {
                  category = 'EV50';
                } else if (row.includes('E15K')) {
                  category = 'EV15';
                }

                return `${sn},${pin},${date},${category}`;
              });
            }
          }
        }
        // Type 2 excel file with single column
      } else {
        for (let index = 0; index < data?.length; index++) {
          const elementObject = data[index];

          Object?.keys(elementObject)?.forEach((key) => {
            documentArray.push(elementObject[key]);
          });

          // Getting parsedDocumentArray
          parsedDocumentArray = documentArray?.map((row) => {
            const SNIndex = row?.indexOf('SN');

            // getting 15 digit pin
            const pinIndex = SNIndex + 3;
            const pin = row.slice(pinIndex, pinIndex + 15).trim();

            // getting 11 digit sn
            const sinIndex = pinIndex + 15 + 1;
            const sn = row.slice(sinIndex, sinIndex + 11).trim();

            // Getting 10 digit date
            const dashIndex = row.indexOf('-');
            const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

            let category;
            if (row.includes('E100K')) {
              category = 'EV1H';
            } else if (row.includes('E10K')) {
              category = 'EV10';
            } else if (row.includes('E5K')) {
              category = 'EV5';
            } else if (row.includes('E25K')) {
              category = 'EV25';
            } else if (row.includes('E40K')) {
              category = 'EV40';
            } else if (row.includes('E50K')) {
              category = 'EV50';
            } else if (row.includes('E15K')) {
              category = 'EV15';
            }

            return `${sn},${pin},${date},${category}`;
          });
        }

        // Adding first row to parsedDocumentArray
        const row = Object.keys(data[0])[0];
        const SNIndex = row.indexOf('SN');

        // getting 15 digit pin
        const pinIndex = SNIndex + 3;
        const pin = row.slice(pinIndex, pinIndex + 15).trim();

        // getting 11 digit sn
        const sinIndex = pinIndex + 15 + 1;
        const sn = row.slice(sinIndex, sinIndex + 11).trim();

        // Getting 10 digit date
        const dashIndex = row.indexOf('-');
        const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

        let category;
        if (row.includes('E100K')) {
          category = 'EV1H';
        } else if (row.includes('E10K')) {
          category = 'EV10';
        } else if (row.includes('E5K')) {
          category = 'EV5';
        } else if (row.includes('E25K')) {
          category = 'EV25';
        } else if (row.includes('E40K')) {
          category = 'EV40';
        } else if (row.includes('E50K')) {
          category = 'EV50';
        } else if (row.includes('E15K')) {
          category = 'EV15';
        }

        parsedDocumentArray.unshift(`${sn},${pin},${date},${category}`);
      }

      // console.log("🚀 ~ parsedDocumentArray:", parsedDocumentArray)

      // Getting initialDocumentArray from parsedDocumentArray
      for (let index = 0; index < parsedDocumentArray.length; index++) {
        const element = parsedDocumentArray[index];
        const keyIndex = element.split(',');

        const rowStr = `sn: ${keyIndex[0]}, pin: ${keyIndex[1]}, category: ${keyIndex[3]}, expirationDate: ${keyIndex[2]}, status: available`;

        dataRowObject = rowStr
          .split(',')
          .map((keyVal) => {
            return keyVal.split(':').map((_) => _.trim());
          })
          .reduce((accumulator, currentValue) => {
            accumulator[currentValue[0]] = currentValue[1];
            return accumulator;
          }, {});
        if (dataRowObject.sn && dataRowObject.pin) {
          initialDocumentArray?.push(dataRowObject);
        }
      }

      // console.log("🚀 ~ initialDocumentArray:", initialDocumentArray)

      const docBatch = Math.floor(Math.random() * 1000000000);

      // Filter out all unwanted rows
      const cleanDocumentArray = initialDocumentArray.filter((item) => {
        return (
          item.sn !== 'available' &&
          item.sn.length === 11 &&
          item.pin.length === 15
        );
      });

      const finalUploadedDocument = cleanDocumentArray.map((item) => {
        return {
          ...item,
          batch: docBatch,
        };
      });

      uploadedDocumentObject = {
        ...uploadedDocumentObject,
        [docBatch]: finalUploadedDocument,
      };
      // console.log("🚀 ~ uploadedDocumentObject:", uploadedDocumentObject)

      setFormUploadedDocumentsObject(uploadedDocumentObject);
    };

    reader?.readAsBinaryString(file);

    reader.onerror = () => {
      console.log('file error', reader.error);
    };
  }
};
export const getFormUploadedDocumentsObjectFromExcelForPin14 = (
  files,
  setFormUploadedDocumentsObject
) => {
  let uploadedDocumentObject = {};
  // loop through form uploaded files (files) one by one and create a an array of cards for each file
  for (let i = 0; i < files?.length; i++) {
    const file = files[i];
    const reader = new FileReader();
    let initialDocumentArray = [];
    let dataRowObject;
    let data;

    reader.onload = (event) => {
      const workbook = XLSX.read(event.target.result, { type: 'binary' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      data = XLSX.utils.sheet_to_json(sheet);
      const rawRows = XLSX.utils
        .sheet_to_json(sheet, { header: 1, raw: false, defval: '' })
        .map((row) => row.join(' '));
      const structuredRows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });
      const structuredVoucherRows = parseStructuredVoucherRows(structuredRows, 14);
      let documentArray = [];
      let parsedDocumentArray;

      //Getting parsedDocumentArray from the uploaded document
      // Type 1 excel file with multiple columns
      if (structuredVoucherRows.length > 0) {
        parsedDocumentArray = structuredVoucherRows;
      } else if (rawRows.some((row) =>
        /Serial:\s*[0-9]+.*Pin:\s*[0-9]+.*Expiry Date:/i.test(row)
      )) {
        parsedDocumentArray = parseSerialVoucherRows(
          rawRows.filter((row) =>
            /Serial:\s*[0-9]+.*Pin:\s*[0-9]+.*Expiry Date:/i.test(row)
          ),
          14
        );
      } else if (data[0]?.Content) {
        for (let index = 0; index < data?.length; index++) {
          if (typeof data[index]?.Content === 'string') {
            const row = data[index]?.Content?.trim();
            if (row?.startsWith('القسیمة الإلکترونیة')) {
              documentArray.push(row);

              // Getting parsedDocumentArray
              parsedDocumentArray = documentArray?.map((row) => {
                const SNIndex = row.indexOf('SN');

                // getting 15 digit pin
                const pinIndex = SNIndex + 3;
                const pin = row.slice(pinIndex, pinIndex + 14).trim();

                // getting 11 digit sn
                const sinIndex = pinIndex + 14 + 1;
                const sn = row.slice(sinIndex, sinIndex + 11).trim();

                // Getting 10 digit date
                const dashIndex = row.indexOf('-');
                const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

                let category;
                if (row.includes('E100K')) {
                  category = 'EV1H';
                } else if (row.includes('E10K')) {
                  category = 'EV10';
                } else if (row.includes('E5K')) {
                  category = 'EV5';
                } else if (row.includes('E25K')) {
                  category = 'EV25';
                } else if (row.includes('E40K')) {
                  category = 'EV40';
                } else if (row.includes('E15K')) {
                  category = 'EV15';
                }

                return `${sn},${pin},${date},${category}`;
              });
            }
          }
        }
        // Type 2 excel file with single column
      } else {
        for (let index = 0; index < data?.length; index++) {
          const elementObject = data[index];

          Object?.keys(elementObject)?.forEach((key) => {
            documentArray.push(elementObject[key]);
          });

          // Getting parsedDocumentArray
          parsedDocumentArray = documentArray?.map((row) => {
            const SNIndex = row?.indexOf('SN');

            // getting 14 digit pin
            const pinIndex = SNIndex + 3;
            const pin = row.slice(pinIndex, pinIndex + 14).trim();

            // getting 11 digit sn
            const sinIndex = pinIndex + 14 + 1;
            const sn = row.slice(sinIndex, sinIndex + 11).trim();

            // Getting 10 digit date
            const dashIndex = row.indexOf('-');
            const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

            let category;
            if (row.includes('E100K')) {
              category = 'EV1H';
            } else if (row.includes('E10K')) {
              category = 'EV10';
            } else if (row.includes('E5K')) {
              category = 'EV5';
            } else if (row.includes('E25K')) {
              category = 'EV25';
            } else if (row.includes('E40K')) {
              category = 'EV40';
            } else if (row.includes('E15K')) {
              category = 'EV15';
            }

            return `${sn},${pin},${date},${category}`;
          });
        }

        // Adding first row to parsedDocumentArray
        const row = Object.keys(data[0])[0];
        const SNIndex = row.indexOf('SN');

        // getting 15 digit pin
        const pinIndex = SNIndex + 3;
        const pin = row.slice(pinIndex, pinIndex + 14).trim();

        // getting 11 digit sn
        const sinIndex = pinIndex + 14 + 1;
        const sn = row.slice(sinIndex, sinIndex + 11).trim();

        // Getting 10 digit date
        const dashIndex = row.indexOf('-');
        const date = row.slice(dashIndex - 3, dashIndex + 8).trim();

        let category;
        if (row.includes('E100K')) {
          category = 'EV1H';
        } else if (row.includes('E10K')) {
          category = 'EV10';
        } else if (row.includes('E5K')) {
          category = 'EV5';
        } else if (row.includes('E25K')) {
          category = 'EV25';
        } else if (row.includes('E40K')) {
          category = 'EV40';
        } else if (row.includes('E15K')) {
          category = 'EV15';
        }

        parsedDocumentArray.unshift(`${sn},${pin},${date},${category}`);
      }

      // console.log("🚀 ~ parsedDocumentArray:", parsedDocumentArray)

      // Getting initialDocumentArray from parsedDocumentArray
      for (let index = 0; index < parsedDocumentArray.length; index++) {
        const element = parsedDocumentArray[index];
        const keyIndex = element.split(',');

        const rowStr = `sn: ${keyIndex[0]}, pin: ${keyIndex[1]}, category: ${keyIndex[3]}, expirationDate: ${keyIndex[2]}, status: available`;

        dataRowObject = rowStr
          .split(',')
          .map((keyVal) => {
            return keyVal.split(':').map((_) => _.trim());
          })
          .reduce((accumulator, currentValue) => {
            accumulator[currentValue[0]] = currentValue[1];
            return accumulator;
          }, {});
        if (dataRowObject.sn && dataRowObject.pin) {
          initialDocumentArray?.push(dataRowObject);
        }
      }

      // console.log("🚀 ~ initialDocumentArray:", initialDocumentArray)

      const docBatch = Math.floor(Math.random() * 1000000000);

      // Filter out all unwanted rows
      const cleanDocumentArray = initialDocumentArray.filter((item) => {
        return (
          item.sn !== 'available' &&
          item.sn.length === 11 &&
          item.pin.length === 14
        );
      });

      const finalUploadedDocument = cleanDocumentArray.map((item) => {
        return {
          ...item,
          batch: docBatch,
        };
      });

      uploadedDocumentObject = {
        ...uploadedDocumentObject,
        [docBatch]: finalUploadedDocument,
      };
      // console.log("🚀 ~ uploadedDocumentObject:", uploadedDocumentObject)

      setFormUploadedDocumentsObject(uploadedDocumentObject);
    };

    reader?.readAsBinaryString(file);

    reader.onerror = () => {
      console.log('file error', reader.error);
    };
  }
};

export const parseUploadedSheet = (sheet) => {
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const textRows = rows.map((row) =>
    (Array.isArray(row) ? row : [row])
      .map((value) => String(value ?? ''))
      .join(' ')
  );

  const candidateEntries = [];

  for (const pinLength of [13, 14, 15, 16, 17, 18]) {
    candidateEntries.push(
      ...parseStructuredVoucherRows(rows, pinLength).map((entry) => ({
        entry,
        pinLength,
      })),
      ...parseSmsExportRows(rows.map((row) => row.join(',')), pinLength).map((entry) => ({
        entry,
        pinLength,
      })),
      ...parseSerialVoucherRows(textRows, pinLength).map((entry) => ({
        entry,
        pinLength,
      }))
    );
  }

  const deduped = new Map();
  for (const { entry, pinLength } of candidateEntries) {
    const [serial, pin, expirationDate, category] = entry.split(',');
    const normalizedPin = String(pin || '').replace(/^0+/, '');
    const key = `${serial}|${normalizedPin}|${expirationDate}|${category}`;

    if (!deduped.has(key) || pinLength > deduped.get(key).pinLength) {
      deduped.set(key, { entry, pinLength });
    }
  }

  const merged = [...deduped.values()].map((item) => item.entry);
  const bestMatch = [...deduped.values()].reduce(
    (best, current) => {
      if (!best || current.pinLength > best.pinLength) {
        return current;
      }
      return best;
    },
    null
  );

  return {
    rows: merged,
    pinLength: bestMatch?.pinLength ?? null,
  };
};

const normalizeDayFirstDate = (value) => {
  const match = String(value || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  const date = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate
    ? ''
    : isoDate;
};

const parseMetadataTxtRows = (rows, selectedCategory) => {
  const [metadata, ...cardRows] = rows;
  const metadataCategory = normalizeVoucherCategory(metadata?.[2]);
  const isMetadataRow = metadata?.length === 5 &&
    [0, 1, 3, 4].every((index) => /^\d+$/.test(metadata[index] || '')) &&
    metadataCategory;
  const hasCardRows = cardRows.some((row) =>
    row.length === 3 &&
    /^\d{10,11}$/.test(row[0] || '') &&
    /^\d{13,18}$/.test(row[1] || '')
  );

  if (!isMetadataRow || !hasCardRows) return null;

  const parsedRows = [];
  let pinLength = null;
  for (const row of cardRows) {
    const [serial, pin, rawExpirationDate] = row;
    if (row.length !== 3 || !/^\d{10,11}$/.test(serial) || !/^\d{13,18}$/.test(pin)) {
      continue;
    }

    const expirationDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExpirationDate)
      ? rawExpirationDate
      : normalizeDayFirstDate(rawExpirationDate);
    parsedRows.push(`${serial},${pin},${expirationDate},${selectedCategory || metadataCategory}`);
    pinLength = Math.max(pinLength || 0, pin.length);
  }

  return parsedRows.length
    ? { rows: [...new Set(parsedRows)], pinLength }
    : null;
};

export const parseUploadedTextFile = (text, fileName = '', selectedCategory = '') => {
  const content = String(text || '').replace(/^\uFEFF/, '');
  const rows = fileName.toLowerCase().endsWith('.csv')
    ? (() => {
        const workbook = XLSX.read(content, { type: 'string', raw: true });
        return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {
          header: 1, raw: false, defval: '',
        }).map((row) => row.map((value) => String(value).trim()));
      })()
    : content.split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) =>
        line.includes(',')
          ? line.split(',').map((value) => value.trim())
          : [line]
      );

  const metadataRows = parseMetadataTxtRows(rows, selectedCategory);
  if (metadataRows) return metadataRows;

  if (getStructuredVoucherColumns(rows).hasHeaders) {
    const entries = [13, 14, 15, 16, 17, 18].flatMap((pinLength) =>
      parseStructuredVoucherRows(rows, pinLength, selectedCategory, false));
    const uniqueRows = [...new Set(entries)];
    return {
      rows: uniqueRows,
      pinLength: uniqueRows.reduce((longest, row) => Math.max(longest, row.split(',')[1].length), 0) || null,
    };
  }

  const candidateEntries = [];

  for (const pinLength of [13, 14, 15, 16, 17, 18]) {
    candidateEntries.push(
      ...parseStructuredVoucherRows(rows, pinLength, selectedCategory).map((entry) => ({
        entry,
        pinLength,
      }))
    );

    const textRows = rows.map((row) => row.join(' '));
    candidateEntries.push(
      ...parseSerialVoucherRows(textRows, pinLength, selectedCategory).map((entry) => ({
        entry,
        pinLength,
      })),
      ...parseSmsExportRows(rows.map((row) => row.join(',')), pinLength, selectedCategory).map((entry) => ({
        entry,
        pinLength,
      }))
    );

    const filenameCategory = normalizeVoucherCategory(fileName);
    for (const row of rows) {
      const serial = row.find((value) => /^\d{10,11}$/.test(value));
      const pin = row.find(
        (value) =>
          new RegExp(`^\\d{${pinLength}}$`).test(value) &&
          value !== serial
      );
      const expirationDate =
        row.find((value) => /^\d{4}-\d{2}-\d{2}/.test(value))?.slice(0, 10) ||
        '';
      const category =
        selectedCategory || row
          .filter((value) => !/^\d{10,18}$/.test(value))
          .map(normalizeVoucherCategory)
          .find(Boolean) ||
        filenameCategory;

      if (serial && pin && category) {
        candidateEntries.push({
          entry: `${serial},${pin},${expirationDate},${category}`,
          pinLength,
        });
      }
    }
  }

  const deduped = new Map();
  for (const { entry, pinLength } of candidateEntries) {
    const [serial, pin, expirationDate, category] = entry.split(',');
    const key = `${serial}|${pin}|${expirationDate}|${category}`;
    if (!deduped.has(key) || pinLength > deduped.get(key).pinLength) {
      deduped.set(key, { entry, pinLength });
    }
  }

  const parsed = [...deduped.values()];
  return {
    rows: parsed.map(({ entry }) => entry),
    pinLength:
      parsed.reduce(
        (best, current) => (current.pinLength > (best?.pinLength || 0) ? current : best),
        null
      )?.pinLength ?? null,
  };
};

export const getFormUploadedDocumentsObjectFromTxt = (
  files,
  setFormUploadedDocumentsObject
) => {
  let uploadedDocumentObject = {};

  Array.from(files || []).forEach((file) => {
    if (!/\.txt$/i.test(file.name)) {
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const { rows, pinLength } = parseUploadedTextFile(
          event.target.result,
          file.name
        );

        if (!pinLength || rows.length === 0) {
          console.warn(`No supported PIN rows found in ${file.name}`);
          return;
        }

        const batch = Math.floor(Math.random() * 1000000000);
        const documents = rows
          .map((entry) => {
            const [sn, pin, expirationDate, category] = entry.split(',');
            return {
              sn,
              pin,
              expirationDate,
              category,
              status: 'available',
              batch,
            };
          })
          .filter(
            (item) =>
              /^\d{10,11}$/.test(String(item.sn || '')) &&
              /^\d{13,18}$/.test(String(item.pin || ''))
          );

        if (documents.length > 0) {
          uploadedDocumentObject = {
            ...uploadedDocumentObject,
            [batch]: documents,
          };
          setFormUploadedDocumentsObject(uploadedDocumentObject);
        }
      } catch (error) {
        console.error(`Unable to read ${file.name}`, error);
      }
    };
    reader.onerror = () => {
      console.error(`Unable to read ${file.name}`, reader.error);
    };
    reader.readAsText(file);
  });
};

export const getFormUploadedDocumentsObjectFromExcel = (
  files,
  setFormUploadedDocumentsObject
) => {
  let uploadedDocumentObject = {};

  Array.from(files || []).forEach((file) => {
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const workbook = XLSX.read(event.target.result, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const { rows, pinLength } = parseUploadedSheet(sheet);

        if (!pinLength || rows.length === 0) {
          console.warn(`No supported PIN rows found in ${file.name}`);
          return;
        }

        const batch = Math.floor(Math.random() * 1000000000);
        const documents = rows
          .map((entry) => {
            const [sn, pin, expirationDate, category] = entry.split(',');
            return {
              sn,
              pin,
              expirationDate,
              category,
              status: 'available',
              batch,
            };
          })
          .filter(
            (item) =>
              /^\d{10,11}$/.test(String(item.sn || '')) &&
              /^\d{13,15}$/.test(String(item.pin || ''))
          );

        uploadedDocumentObject = {
          ...uploadedDocumentObject,
          [batch]: documents,
        };
        setFormUploadedDocumentsObject(uploadedDocumentObject);
      } catch (error) {
        console.error(`Unable to read ${file.name}`, error);
      }
    };

    reader.onerror = () => {
      console.error(`Unable to read ${file.name}`, reader.error);
    };
    reader.readAsArrayBuffer(file);
  });
};

export const inspectDuplicates = (...arrays) => {
  const duplicates = [];
  const map = new Map();

  const fill = (array) =>
    array?.forEach((item) => {
      if (map.has(item.pin)) {
        duplicates.push(item);
      } else {
        map.set(item.pin, item);
      }
    });

  arrays.forEach((array) => fill(array));

  return duplicates;
};
