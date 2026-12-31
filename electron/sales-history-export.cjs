const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { finished } = require('node:stream/promises');
const Database = require('better-sqlite3');
const archiver = require('archiver');
const XLSX = require('xlsx');
const categoryTags = require('./assets/category-tags.json');
const { SALES_HISTORY_COLUMNS, validateSalesHistoryRequest } = require('./sales-history-columns.mjs');

const MAX_DATA_ROWS = 1048575;

function xmlText(value) {
  return String(value ?? '')
    .replace(/_x(?=[0-9a-f]{4}_)/gi, '_x005F_x')
    .replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g,
      (character) => `_x${character.charCodeAt(0).toString(16).padStart(4, '0')}_`)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function xmlRow(values, row) {
  const cells = values.map((value, index) => {
    const ref = `${String.fromCharCode(65 + index)}${row}`;
    return typeof value === 'number'
      ? `<c r="${ref}"><v>${value}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  });
  return `<row r="${row}">${cells.join('')}</row>`;
}

function* sheetXml(iterator, columns, labels, firstIndex, rowCount) {
  const lastColumn = String.fromCharCode(64 + columns.length);
  yield `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:${lastColumn}${rowCount + 1}"/><cols>` +
    columns.map(({ key }, index) => `<col min="${index + 1}" max="${index + 1}" width="${key === 'number' ? 8 : 20}" customWidth="1"/>`).join('') +
    `</cols><sheetData>${xmlRow(columns.map(({ header }) => header), 1)}`;
  let chunk = '';
  for (let index = 0; index < rowCount; index += 1) {
    const item = iterator.next();
    if (item.done) throw new Error('Sales history changed during export.');
    chunk += xmlRow(columns.map(({ value }) => value(item.value, firstIndex + index, (code) => labels[code] || code)), index + 2);
    if (index % 128 === 127) {
      yield chunk;
      chunk = '';
    }
  }
  yield `${chunk}</sheetData></worksheet>`;
}

async function exportSalesHistory(databasePath, destination, request, maxRows = MAX_DATA_ROWS, temporaryPath) {
  validateSalesHistoryRequest(request);
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_DATA_ROWS) throw new Error('Invalid worksheet size.');
  const db = new Database(databasePath, { readonly: true, fileMustExist: true });
  let temporary;
  let ownsTemporary = false;
  let output;
  let archive;
  let source;
  let iterator;
  let signalFailure;
  const failure = new Promise((resolve) => { signalFailure = resolve; });
  const waitFor = (operation) => Promise.race([operation, failure.then((error) => { throw error; })]);
  try {
    db.pragma('temp_store = FILE');
    db.exec('CREATE TEMP TABLE selected_sales (id INTEGER PRIMARY KEY)');
    const insert = db.prepare('INSERT OR IGNORE INTO selected_sales VALUES (?)');
    db.transaction((ids) => { for (const id of ids) insert.run(id); })(request.saleIds);
    db.exec('BEGIN');
    const labels = { ...categoryTags };
    for (const { code, label } of db.prepare('SELECT code, label FROM category_overrides').iterate()) labels[code] = label;
    const count = db.prepare(`
      SELECT COUNT(*) AS count FROM sale_cards sc
      JOIN selected_sales selected ON selected.id = sc.sale_id
      JOIN cards c ON c.id = sc.card_id
      WHERE (@category = '' OR c.category = @category)
    `).get({ category: request.category }).count;
    if (!count) return { empty: true };
    iterator = db.prepare(`
      SELECT c.serial, c.category, 'CARD-' || printf('%08d', c.id) AS cardId,
        s.file_number AS printId, s.sale_date AS saleDate, COALESCE(co.name, s.company) AS company,
        COALESCE(sp.name, NULLIF(c.supplier, ''), c.source) AS supplier, s.export_format AS exportFormat,
        c.batch, c.expires_on AS expiresOn,
        CASE WHEN sc.returned_at IS NOT NULL THEN 'returned' ELSE 'sold' END AS status,
        sc.returned_at AS returnedAt
      FROM sale_cards sc
      JOIN selected_sales selected ON selected.id = sc.sale_id
      JOIN sales s ON s.id = sc.sale_id
      JOIN cards c ON c.id = sc.card_id
      LEFT JOIN companies co ON co.id = s.company_id
      LEFT JOIN suppliers sp ON sp.id = c.supplier_id
      WHERE (@category = '' OR c.category = @category)
      ORDER BY s.sale_date, s.id, c.category, c.serial
    `).iterate({ category: request.category });
    const columns = SALES_HISTORY_COLUMNS.filter(({ key }) => request.columns.includes(key));
    const sheetCount = Math.ceil(count / maxRows);
    // Generate workbook metadata with SheetJS; stream worksheet XML through the ZIP writer with backpressure.
    const template = XLSX.utils.book_new();
    for (let index = 0; index < sheetCount; index += 1) {
      XLSX.utils.book_append_sheet(template, XLSX.utils.aoa_to_sheet([columns.map(({ header }) => header)]),
        index ? `Sales ${index + 1}` : 'Sales');
    }
    const zip = XLSX.CFB.read(XLSX.write(template, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
    temporary = temporaryPath || path.join(path.dirname(destination), `.cardflow-report-${randomUUID()}.tmp`);
    const fd = fs.openSync(temporary, 'wx', 0o600);
    ownsTemporary = true;
    output = fs.createWriteStream(temporary, { fd, autoClose: true });
    archive = archiver('zip', { zlib: { level: 4 } });
    output.on('error', signalFailure);
    archive.on('error', signalFailure);
    archive.pipe(output);
    const append = async (data, name) => {
      const written = new Promise((resolve) => archive.once('entry', resolve));
      archive.append(data, { name });
      await waitFor(written);
    };
    for (let index = 0; index < zip.FullPaths.length; index += 1) {
      const name = zip.FullPaths[index].replace(/^Root Entry\//, '');
      const entry = zip.FileIndex[index];
      if (entry.type === 2 && name !== '\u0001Sh33tJ5' && !/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) {
        await append(entry.content, name);
      }
    }
    for (let index = 0; index < sheetCount; index += 1) {
      const firstIndex = index * maxRows;
      const rowCount = Math.min(maxRows, count - firstIndex);
      source = Readable.from(sheetXml(iterator, columns, labels, firstIndex, rowCount), { objectMode: false });
      source.on('error', signalFailure);
      await append(source, `xl/worksheets/sheet${index + 1}.xml`);
      source = undefined;
    }
    if (!iterator.next().done) throw new Error('Sales history changed during export.');
    await waitFor(Promise.all([archive.finalize(), finished(output)]));
    await fs.promises.rename(temporary, destination);
    temporary = undefined;
    return { empty: false, count };
  } finally {
    iterator?.return();
    db.close();
    if (temporary && ownsTemporary) {
      source?.destroy();
      archive?.abort();
      if (output && !output.closed) {
        output.destroy();
        await new Promise((resolve) => output.once('close', resolve));
      }
      await fs.promises.unlink(temporary).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }
}

module.exports = { exportSalesHistory };
