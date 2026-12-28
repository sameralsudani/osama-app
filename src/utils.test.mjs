import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import categoryTags from '../electron/assets/category-tags.json' with { type: 'json' };
import {
  buildExportGroups,
  cardExportRows,
  formatCardTxt,
  formatLocalDateTime,
  formatOrderDate,
  getCategoryLabel,
  maskPin,
  pdfFileName,
  parseUploadedSheet,
  parseUploadedTextFile,
  salesHistoryWorkbook,
  setCategoryRegistry,
  txtFileName,
} from './utils.js';

test('sales history workbook keeps only the chosen columns in report order', () => {
  const history = [{ serial: '12345678901', company: 'Buyer', status: 'returned' }];
  const sheet = salesHistoryWorkbook(history, ['status', 'serial']).Sheets.Sales;
  assert.deepEqual(XLSX.utils.sheet_to_json(sheet, { header: 1 }), [
    ['Serial number', 'Status'], ['12345678901', 'Returned'],
  ]);
});

test('managed categories resolve codes and denominations while retaining built-in import aliases', () => {
  const registry = Object.entries(categoryTags).map(([code, label]) => ({ code, label }));
  setCategoryRegistry([...registry.map((item) => item.code === 'EV70' ? { ...item, label: 'Seventy' } : item), { code: 'CUSTOM', label: 'Eighty', aliases: ['80000IQD'], deleted: true }]);
  try {
    const text = [
      'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
      '12345678901,012345678901234,80000.00,IQD,2028-07-31,CUSTOM,3,1549',
      '12345678902,112345678901234,80000.00,IQD,2028-07-31,IOD,3,1549',
      '12345678903,212345678901234,70000.00,IQD,2028-07-31,IOD,3,1549',
      '12345678904,312345678901234,0,IQD,2028-07-31,70000IQD,3,1549',
    ].join('\n');
    const rows = parseUploadedTextFile(text, 'cards.txt').rows;
    assert.deepEqual(rows.map((row) => row.split(',')[3]), ['CUSTOM', 'CUSTOM', 'EV70', 'EV70']);
    assert.equal(getCategoryLabel('CUSTOM'), 'Eighty');
    assert.equal(getCategoryLabel('EV70'), 'Seventy');
    const exported = cardExportRows([{ serial: '12345678901', pin: '012345678901234', category: 'EV70' }])[0];
    assert.equal(exported.Denomination, 'Seventy');
    assert.equal(exported.ProductSKU, 'Seventy');
    assert.equal(parseUploadedTextFile([
      'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
      '12345678905,412345678901234,Seventy,IQD,2028-07-31,Seventy,3,1549',
    ].join('\n'), 'renamed.csv').rows[0].split(',')[3], 'EV70');
  } finally {
    setCategoryRegistry(registry);
  }
});

test('formats order creation times in the user timezone, including date changes', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Baghdad';
    assert.equal(formatLocalDateTime('2026-01-15T23:30:45.000Z'), '2026-01-16 02:30:45 AM');
    assert.equal(formatOrderDate('2026-01-15', '2026-01-15T23:30:45.000Z', { am: 'ص', pm: 'م' }), '2026-01-16 02:30:45 ص');
    assert.equal(formatOrderDate('2026-01-15', null), '2026-01-15');
    process.env.TZ = 'America/Chicago';
    assert.equal(formatLocalDateTime('2026-07-01T04:30:45.000Z'), '2026-06-30 11:30:45 PM');
    assert.equal(formatLocalDateTime('2026-07-01T05:00:00.000Z'), '2026-07-01 12:00:00 AM');
    assert.equal(formatLocalDateTime('2026-07-01T17:00:00.000Z'), '2026-07-01 12:00:00 PM');
    assert.equal(formatLocalDateTime('2026-07-01T17:00:00.000Z', { am: 'ص', pm: 'م' }), '2026-07-01 12:00:00 م');
    assert.throws(() => formatLocalDateTime('invalid'), /Invalid order creation time/);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('PDF filenames put the company first, then quantity, categories and local timestamp', () => {
  const date = new Date(2026, 10, 24, 12, 16, 18);
  assert.equal(pdfFileName([{ category: 'EV10' }, { category: 'EV10' }], 'Ali co', date), 'Ali_co_2_10000IQD_2026_11_24_12_16_18.pdf');
  assert.equal(pdfFileName([{ category: 'EV10' }, { category: 'EV15' }, { category: 'Other/plan' }], 'Buyer / Co', date), 'Buyer_-_Co_3_10000IQD_15000IQD_Other-plan_2026_11_24_12_16_18.pdf');
});

test('TXT filenames include the local export date and 12-hour time once', () => {
  const evening = new Date(2026, 10, 24, 17, 16, 18);
  const midnight = new Date(2026, 11, 3, 0, 5, 6);
  assert.equal(txtFileName([{ category: 'EV5' }, { category: 'EV5' }], 'Ali co', evening), 'Ali_co_5000IQD_2_2026-11-24_05-16-18_PM.txt');
  assert.equal(txtFileName([{ category: 'EV50' }, { category: 'EV10' }, { category: 'EV50' }, { category: 'Other/plan' }], 'Buyer / Co', midnight), 'Buyer_-_Co_50000IQD_10000IQD_Other-plan_4_2026-12-03_12-05-06_AM.txt');
});

test('masks displayed PINs except their final four digits', () => {
  assert.equal(maskPin('000223559185459'), '***********5459');
  assert.equal(maskPin('0123456789012'), '*********9012');
  assert.equal(maskPin('0000'), '0000');
  assert.equal(maskPin(''), '');
  assert.equal(maskPin(null), '');
});

test('TXT card export uses unquoted serial, PIN, and expiration with LF and no header', () => {
  const cards = [
    { serial: '12345678901', pin: '01234567890123', expiresOn: '2028-10-31' },
    { serial: '12345678902', pin: '00034567890123', expiresOn: '' },
  ];
  assert.equal(formatCardTxt(cards), '12345678901,01234567890123,2028-10-31\n12345678902,00034567890123,');
  assert.equal(formatCardTxt([{ ...cards[0], expiresOn: null }]), '12345678901,01234567890123,');
  assert.throws(() => formatCardTxt([{ ...cards[0], expiresOn: '31/10/2028' }]), /invalid serial, PIN, or expiration date/);
  assert.throws(() => formatCardTxt([{ ...cards[0], pin: 'invalid' }]), /invalid serial, PIN, or expiration date/);
});

test('pasted TXT uses the selected category for plain and labelled card rows', () => {
  const text = [
    '12345678901,01234567890123,2028-10-31',
    'Serial: 12345678902 PIN: 11234567890123 Expiry Date: 2028-10-31 EV10',
    '12345678903,11234567890123,2028-10-31',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, '', 'EV5').rows, [
    '12345678901,01234567890123,2028-10-31,EV5',
    '12345678903,11234567890123,2028-10-31,EV5',
    '12345678902,11234567890123,2028-10-31,EV5',
  ]);
  assert.deepEqual(parseUploadedTextFile('12345678901,01234567890123,2028-10-31').rows, []);
});

test('card exports keep each card supplier and omit the legacy sale supplier', () => {
  const cards = [
    { serial: '12345678901', pin: '01234567890123', category: 'EV5', cardId: 'CARD-00000001', supplier: 'Supplier A', status: 'sold' },
    { serial: '12345678902', pin: '11234567890123', category: 'EV5', cardId: 'CARD-00000002', supplier: 'Supplier B', status: 'sold' },
  ];
  const rows = cardExportRows(cards, { company: 'Buyer', source: 'Sale supplier', fileNumber: 'P-1', saleDate: '2026-12-01' });
  assert.deepEqual(rows.map(({ Supplier, Company }) => ({ Supplier, Company })), [
    { Supplier: 'Supplier A', Company: 'Buyer' },
    { Supplier: 'Supplier B', Company: 'Buyer' },
  ]);
  assert.ok(rows.every((row) => !('Source' in row) && !('SaleSupplier' in row)));
  assert.deepEqual(rows.map((row) => row.PIN), cards.map((card) => card.pin));
});

const categoryCases = [
  { product: 'EV1K', expected: 'EV1' },
  { product: 'EV2K', expected: 'EV2' },
  { product: 'EV5K', expected: 'EV5' },
  { product: 'EV10K', expected: 'EV10' },
  { product: 'EV15K', expected: 'EV15' },
  { product: 'EV25K', expected: 'EV25' },
  { product: 'EV40K', expected: 'EV40' },
  { product: 'EV50K', expected: 'EV50' },
  { product: 'E100K', expected: 'EV1H' },
];

const getSheet = (rows) => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1');
  return sheet;
};

test('category labels appear in exports and round-trip through CSV and Excel imports', () => {
  const codes = [...Object.keys(categoryTags), 'EV999'];
  const cards = codes.map((category, index) => ({
    serial: String(12345678901 + index), pin: '01234567890123', expiresOn: '2028-10-31', category,
  }));
  const exported = cardExportRows(cards);
  assert.deepEqual(exported.map((row) => row.ProductSKU), codes.map((code) => categoryTags[code] || code));
  assert.deepEqual(exported.map((row) => row.Denomination), exported.map((row) => row.ProductSKU));
  assert.equal(getCategoryLabel('EV5'), '5000IQD');
  assert.equal(getCategoryLabel('EV999'), 'EV999');
  const rows = [Object.keys(exported[0]), ...exported.map((row) => Object.values(row))];
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const expected = cards.map((card) => `${card.serial},${card.pin},${card.expiresOn},${card.category}`);
  assert.deepEqual(parseUploadedTextFile(csv, 'cards.csv').rows, expected);
  assert.deepEqual(parseUploadedSheet(getSheet(rows)).rows, expected);
});

test('imports TXT, CSV and spreadsheets with missing expiration dates', () => {
  assert.deepEqual(parseUploadedTextFile('12345678901,11234567890123,', 'EV5.txt').rows,
    ['12345678901,11234567890123,,EV5']);
  const lines = 'SerialNumber,PIN,ProductSKU\n12345678902,01234567890123,EV5K';
  assert.deepEqual(parseUploadedTextFile(lines, 'cards.csv').rows, ['12345678902,01234567890123,,EV5']);
  const sheet = getSheet([
    ['SerialNumber', 'PIN', 'ProductSKU'],
    ['12345678903', '01234567890123', 'EV5K'],
  ]);
  assert.deepEqual(parseUploadedSheet(sheet).rows, ['12345678903,01234567890123,,EV5']);
  const noHeaders = getSheet([['12345678905', '012345678901234567', 'EV5K']]);
  assert.deepEqual(parseUploadedSheet(noHeaders).rows, ['12345678905,012345678901234567,,EV5']);
  assert.deepEqual(parseUploadedTextFile('Serial: 12345678904 PIN: 01234567890123 EV5K').rows,
    ['12345678904,01234567890123,,EV5']);
});

test('parses metadata-prefixed TXT exports with day-first expiration dates', () => {
  const text = [
    '123456789,4,EV5,5000,1234',
    '12345678901,01234567890123,31/12/2027',
    '12345678902,11234567890123,29/02/2028',
    '12345678903,21234567890123,31/02/2028',
    'invalid,31234567890123,30/12/2027',
  ].join('\n');

  const { rows, pinLength } = parseUploadedTextFile(`\uFEFF${text}`, 'provider.txt');
  assert.equal(pinLength, 14);
  assert.deepEqual(rows, [
    '12345678901,01234567890123,2027-12-31,EV5',
    '12345678902,11234567890123,2028-02-29,EV5',
    '12345678903,21234567890123,,EV5',
  ]);
});

test('reads day-month-year expiry dates from SMS voucher content, not message timestamps', () => {
  const rows = [
    ['sender', 'E5K voucher SN: 01234567890123 12345678901 valid until 31-12-2027', '2026-01-11'],
    ['sender', 'E5K voucher SN: 11234567890123 12345678902 valid until 30-11-2027', '2026-01-11'],
    ['sender', 'E5K voucher SN: 21234567890123 12345678903 valid until 31-02-2027', '2026-01-11'],
    ['sender', 'E5K voucher SN: 31234567890123 12345678904', '2026-01-11'],
    ['sender', 'E5K voucher SN: 41234567890123 12345678905 valid until 2028-06-30', '2026-01-11'],
  ];
  const expected = [
    '12345678901,01234567890123,2027-12-31,EV5',
    '12345678902,11234567890123,2027-11-30,EV5',
    '12345678903,21234567890123,,EV5',
    '12345678904,31234567890123,,EV5',
    '12345678905,41234567890123,2028-06-30,EV5',
  ];
  assert.deepEqual(parseUploadedTextFile(rows.map((row) => row.join(',')).join('\n')).rows, expected);
  assert.deepEqual(parseUploadedSheet(getSheet(rows)).rows, expected);
});

for (const { product, expected } of categoryCases) {
  test(`parses structured spreadsheet rows for ${product}`, () => {
    const rows = [
      ['SerialNumber', 'PIN', 'Denomination', 'Currency', 'ExpiryDate', 'ProductSKU', 'State', 'OwnerId'],
      ['8039940073', '0406574103997', '1000 IQD', 'IQD', '2028-06-30T00:00:00', product, '3', '1547'],
    ];

    const { rows: parsedRows, pinLength } = parseUploadedSheet(getSheet(rows));
    assert.equal(parsedRows.length, 1, `expected 1 parsed row for ${product}`);
    assert.equal(pinLength, 13, `expected 13-digit PIN detection for ${product}`);
    assert.equal(parsedRows[0].split(',')[3], expected, `expected category ${expected} for ${product}`);
    assert.match(parsedRows[0].split(',')[0], /^\d{10,11}$/, `expected 10-11 digit serial for ${product}`);
    assert.ok(/^\d{13,15}$/.test(String(parsedRows[0].split(',')[1])), `expected PIN length 13-15 digits for ${product}`);
  });
}

test('parses the EV2K structured export shown in Excel', () => {
  const rows = [
    ['SerialNumber', 'PIN', 'Denomination', 'Currency', 'ExpiryDate', 'ProductSKU', 'State', 'OwnerId'],
    ['80399505000', '040780354444770', '2000', 'IQD', '2028-06-30T00:00:00', 'EV2K', '3', '1549'],
  ];

  const { rows: parsedRows, pinLength } = parseUploadedSheet(getSheet(rows));
  assert.equal(pinLength, 15);
  assert.deepEqual(parsedRows, ['80399505000,040780354444770,2028-06-30,EV2']);
});

test('parses serial-text rows for all supported category formats', () => {
  const rows = [
    ['Serial: 8039940071 Pin: 0406574103991 Expiry Date: 2028-06-30 EV2K'],
    ['Serial: 8039940073 Pin: 0406574103997 Expiry Date: 2028-06-30 E10K'],
    ['Serial: 8039940047 Pin: 040624581890046 Expiry Date: 2028-06-30 E50K'],
    ['Serial: 8039940075 Pin: 040680886908011 Expiry Date: 2028-06-30 EV25K'],
  ];

  const { rows: parsedRows } = parseUploadedSheet(getSheet(rows));
  assert.equal(parsedRows.length, 4, 'expected all 4 serial rows to be parsed');
  assert.deepEqual(
    parsedRows.map((entry) => entry.split(',')[3]).sort(),
    ['EV10', 'EV2', 'EV25', 'EV50'],
    'expected the supported categories to be mapped correctly'
  );
});

test('parses structured rows for additional app categories without a hardcoded whitelist', () => {
  const categoryRows = [
    ['8039940101', '0406574103101', '3000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV3K', '3', '1547'],
    ['8039940106', '0406574103106', '6000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV6K', '3', '1547'],
    ['8039940118', '0406574103118', '18000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV18K', '3', '1547'],
    ['8039940135', '0406574103135', '35000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV35K', '3', '1547'],
    ['8039940170', '0406574103170', '70000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV70K', '3', '1547'],
    ['8039940200', '0406574103200', '200000 IQD', 'IQD', '2028-06-30T00:00:00', 'EV200K', '3', '1547'],
    ['8039940212', '0406574103212', '12000 IQD', 'IQD', '2028-06-30T00:00:00', 'EB12K', '3', '1547'],
    ['8039940225', '0406574103225', '25000 IQD', 'IQD', '2028-06-30T00:00:00', 'EB25K', '3', '1547'],
    ['8039940235', '0406574103235', '35000 IQD', 'IQD', '2028-06-30T00:00:00', 'EB35K', '3', '1547'],
    ['8039940255', '0406574103255', '55000 IQD', 'IQD', '2028-06-30T00:00:00', 'EB55K', '3', '1547'],
  ];
  const rows = [
    ['SerialNumber', 'PIN', 'Denomination', 'Currency', 'ExpiryDate', 'ProductSKU', 'State', 'OwnerId'],
    ...categoryRows,
  ];

  const { rows: parsedRows } = parseUploadedSheet(getSheet(rows));
  assert.deepEqual(
    parsedRows.map((entry) => entry.split(',')[3]).sort(),
    ['EB12', 'EB25', 'EB35', 'EB55', 'EV18', 'EV200', 'EV3', 'EV35', 'EV6', 'EV70']
  );
});

test('parses single-column content rows for all supported category formats', () => {
  const rows = [
    ['You have received one E100K voucher with details:- \nAmount: 100000.0 IQD\nSerial:10322702290\nPin: 000084520743243\n Expiry Date: 2028-06-30T00:00:00'],
    ['القسيمة الإلكترونية SN: 8039940047 PIN: 040624581890046 Expiry Date: 2028-06-30 EV5K'],
    ['القسيمة الإلكترونية SN: 8039940075 PIN: 040680886908011 Expiry Date: 2028-06-30 EV15K'],
  ];

  const { rows: parsedRows } = parseUploadedSheet(getSheet(rows));
  assert.equal(parsedRows.length, 3, 'expected all 3 single-column rows to be parsed');
  assert.deepEqual(
    parsedRows.map((entry) => entry.split(',')[3]).sort(),
    ['EV15', 'EV1H', 'EV5'],
    'expected the single-column content rows to map to the right categories'
  );
});

test('groups parsed documents by every returned category for display and export', () => {
  const groups = buildExportGroups([
    {
      sn: '80399505000',
      pin: '040780354444770',
      expirationDate: '2028-06-30',
      category: 'EV2',
      status: 'available',
      batch: 1549,
    },
    {
      sn: '8039940101',
      pin: '0406574103101',
      expirationDate: '2028-06-30',
      category: 'EV3',
      status: 'available',
      batch: 1549,
    },
    {
      sn: '80399505000',
      pin: '040780354444770',
      expirationDate: '2028-06-30',
      category: 'EV2',
      status: 'available',
      batch: 1549,
    },
  ]);

  assert.deepEqual(groups.map((group) => group[0].category), ['EV2', 'EV3']);
  assert.equal(groups[0].length, 2, 'expected duplicate serials to be removed from EV2 export group');
  assert.deepEqual(groups[0][1], {
    sn: '80399505000',
    pin: '040780354444770',
    status: 'available',
  });
});

test('parses header-based TXT rows and infers EV5 from denomination', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '80411379303,040991428504970240,5000.00,IQD,2028-10-31,IOD,3,1547',
  ].join('\n');

  const { rows, pinLength } = parseUploadedTextFile(text, '1300 evd 50k.txt');

  assert.equal(pinLength, 18);
  assert.deepEqual(rows, ['80411379303,040991428504970240,2028-10-31,EV5']);
});

test('imports header-based 500000 IQD TXT cards once using the product category', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '12345678901,012345678901234,500000.00,IQD,2028-07-31T00:00:00,EV500K,3,1551',
    '12345678902,112345678901234,500000.00,IQD,2028-07-31T00:00:00,EV500K,3,1551',
  ].join('\n');
  const expected = [
    '12345678901,012345678901234,2028-07-31,EV500',
    '12345678902,112345678901234,2028-07-31,EV500',
  ];
  assert.deepEqual(parseUploadedTextFile(text, '500k.txt'), { rows: expected, pinLength: 15 });
  assert.equal(getCategoryLabel('EV500'), '500000IQD');
});

test('uses 500000 IQD denomination when a structured product code is unrecognized', () => {
  const text = [
    'SerialNumber,PIN,Denomination,ExpiryDate,ProductSKU',
    '12345678901,012345678901234,500000.00,2028-07-31,IOD',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, 'cards.txt').rows, [
    '12345678901,012345678901234,2028-07-31,EV500',
  ]);
});

test('imports 200000 IQD CSV cards using SKU or denomination without changing PINs', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '12345678901,012345678901234,200000,IQD,2028-07-31T00:00:00,EV200K,3,1549',
    '12345678902,112345678901234,200000,IQD,2028-07-31T00:00:00,IOD,3,1549',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, '200k.csv'), {
    rows: [
      '12345678901,012345678901234,2028-07-31,EV200',
      '12345678902,112345678901234,2028-07-31,EV200',
    ],
    pinLength: 15,
  });
  assert.equal(getCategoryLabel('EV200'), '200000IQD');
});

test('imports 150000 IQD CSV cards using SKU or denomination without changing PINs', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '12345678901,012345678901234,150000,IQD,2028-07-31T00:00:00,EV150K,3,1549',
    '12345678902,112345678901234,150000,IQD,2028-07-31T00:00:00,IOD,3,1549',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, '150.csv'), {
    rows: [
      '12345678901,012345678901234,2028-07-31,EV150',
      '12345678902,112345678901234,2028-07-31,EV150',
    ],
    pinLength: 15,
  });
  assert.equal(getCategoryLabel('EV150'), '150000IQD');
});

test('imports 30000 IQD CSV cards using SKU or denomination without changing PINs', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '12345678901,012345678901234,30000,IQD,2028-07-31T00:00:00,EV30K,3,1549',
    '12345678902,112345678901234,30000,IQD,2028-07-31T00:00:00,IOD,3,1549',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, '30.csv'), {
    rows: [
      '12345678901,012345678901234,2028-07-31,EV30',
      '12345678902,112345678901234,2028-07-31,EV30',
    ],
    pinLength: 15,
  });
  assert.equal(getCategoryLabel('EV30'), '30000IQD');
});

test('imports 70000 IQD TXT cards using SKU or denomination without changing PINs', () => {
  const text = [
    'SerialNumber,PIN,Denomination,Currency,ExpiryDate,ProductSKU,State,OwnerId',
    '12345678901,012345678901234,70000.00,IQD,2028-07-31T00:00:00,EV70K,3,1549',
    '12345678902,112345678901234,70000.00,IQD,2028-07-31T00:00:00,IOD,3,1549',
    '12345678903,212345678901234,35000.00,IQD,2028-07-31T00:00:00,IOD,3,1549',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, '70.txt'), {
    rows: [
      '12345678901,012345678901234,2028-07-31,EV70',
      '12345678902,112345678901234,2028-07-31,EV70',
      '12345678903,212345678901234,2028-07-31,EV35',
    ],
    pinLength: 15,
  });
  assert.equal(getCategoryLabel('EV70'), '70000IQD');
});

test('does not create a second category from a conflicting denomination', () => {
  const text = [
    'SerialNumber,PIN,Denomination,ExpiryDate,ProductSKU',
    '12345678901,012345678901234,100000.00,2028-07-31,EV500K',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, 'cards.txt').rows, [
    '12345678901,012345678901234,2028-07-31,EV500',
  ]);
});

test('does not label an unknown high denomination as 100000 IQD', () => {
  const text = [
    'SerialNumber,PIN,Denomination,ExpiryDate,ProductSKU',
    '12345678901,012345678901234,300000.00,2028-07-31,IOD',
  ].join('\n');
  assert.deepEqual(parseUploadedTextFile(text, 'cards.txt').rows, []);
});

test('parses three-column TXT rows and infers EV40 from the filename', () => {
  const text = [
    '10323133983,000440966057143,2028-06-30',
    '10323133984,000440966057144,2028-06-30',
  ].join('\n');

  const { rows, pinLength } = parseUploadedTextFile(text, '250 EV40.txt');

  assert.equal(pinLength, 15);
  assert.deepEqual(rows, [
    '10323133983,000440966057143,2028-06-30,EV40',
    '10323133984,000440966057144,2028-06-30,EV40',
  ]);
});
