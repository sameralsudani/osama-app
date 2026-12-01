const Database = require('better-sqlite3');

const CARD_ID_SQL = "'CARD-' || printf('%08d', c.id)";

function returnRangeSql(range) {
  const from = typeof range?.from === 'string' ? range.from.trim() : '';
  const to = typeof range?.to === 'string' ? range.to.trim() : '';
  let start;
  let end;
  let condition;
  if (range?.type === 'serial') {
    if (!/^\d{10,11}$/.test(from) || !/^\d{10,11}$/.test(to)) {
      throw new Error('Enter valid From and To serial numbers (10 or 11 digits).');
    }
    start = Number(from);
    end = Number(to);
    condition = 'CAST(c.serial AS INTEGER) BETWEEN @rangeFrom AND @rangeTo';
  } else if (range?.type === 'cardId') {
    const first = /^CARD-(\d+)$/i.exec(from);
    const last = /^CARD-(\d+)$/i.exec(to);
    start = first ? Number(first[1]) : NaN;
    end = last ? Number(last[1]) : NaN;
    if (!Number.isSafeInteger(start) || start < 1 || !Number.isSafeInteger(end) || end < 1) {
      throw new Error('Enter valid From and To Card IDs (CARD-00000001).');
    }
    condition = 'c.id BETWEEN @rangeFrom AND @rangeTo';
  } else if (range?.type === 'printId') {
    const parse = (value) => {
      const match = /^P-(\d{4})(\d{2})(\d{2})-(\d+)$/i.exec(value);
      if (!match) return null;
      const date = `${match[1]}-${match[2]}-${match[3]}`;
      const parsed = new Date(`${date}T00:00:00Z`);
      const id = Number(match[4]);
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ||
          !Number.isSafeInteger(id) || id < 1) return null;
      return { date, id };
    };
    let first = parse(from);
    let last = parse(to);
    if (!first || !last) throw new Error('Enter valid From and To Print IDs (P-20261130-00001).');
    if (first.date > last.date || (first.date === last.date && first.id > last.id)) {
      [first, last] = [last, first];
    }
    return {
      condition: '(s.sale_date, s.id) >= (@rangeFromDate, @rangeFrom) AND (s.sale_date, s.id) <= (@rangeToDate, @rangeTo)',
      params: { rangeFromDate: first.date, rangeFrom: first.id, rangeToDate: last.date, rangeTo: last.id },
    };
  } else {
    throw new Error('Choose serial number, Card ID, or Print ID.');
  }
  if (start > end) [start, end] = [end, start];
  return { condition, params: { rangeFrom: start, rangeTo: end } };
}

function createDatabase(databasePath) {
  const db = new Database(databasePath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      serial TEXT NOT NULL UNIQUE,
      pin TEXT NOT NULL,
      category TEXT NOT NULL,
      expires_on TEXT NOT NULL DEFAULT '',
      batch TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      supplier TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available'
        CHECK (status IN ('available', 'sold')),
      sale_id INTEGER REFERENCES sales(id),
      imported_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_number TEXT UNIQUE,
      company TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT '',
      sale_date TEXT NOT NULL,
      export_format TEXT CHECK (export_format IN ('txt', 'pdf')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS batch_sequences (
      batch_date TEXT PRIMARY KEY,
      last_sequence INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sale_cards (
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      card_id INTEGER NOT NULL REFERENCES cards(id),
      returned_at TEXT,
      PRIMARY KEY (sale_id, card_id)
    );

    INSERT OR IGNORE INTO sale_cards (sale_id, card_id)
      SELECT sale_id, id FROM cards WHERE sale_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_cards_status_category
      ON cards(status, category);
    CREATE INDEX IF NOT EXISTS idx_cards_batch ON cards(batch);
    CREATE INDEX IF NOT EXISTS idx_sales_sale_date ON sales(sale_date);
  `);
  if (!db.prepare('PRAGMA table_info(sales)').all().some((column) => column.name === 'export_format')) {
    db.exec("ALTER TABLE sales ADD COLUMN export_format TEXT CHECK (export_format IN ('txt', 'pdf'))");
  }

  const allocateBatchNumber = db.transaction(() => {
    const now = new Date();
    const datePrefix = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const savedSequence = db.prepare(
    'SELECT last_sequence AS lastSequence FROM batch_sequences WHERE batch_date = ?'
    ).get(datePrefix)?.lastSequence ?? 0;
    const batchNumberPattern = new RegExp(`^${datePrefix}-(\\d+)$`);
    const existingSequence = db.prepare(
    'SELECT batch FROM cards WHERE batch LIKE ?'
    ).all(`${datePrefix}-%`).reduce((maximum, { batch }) => {
    const match = batch.match(batchNumberPattern);
    return match ? Math.max(maximum, Number(match[1])) : maximum;
    }, 0);
    const nextSequence = Math.max(savedSequence, existingSequence) + 1;

    db.prepare(`
    INSERT INTO batch_sequences (batch_date, last_sequence)
    VALUES (?, ?)
    ON CONFLICT(batch_date) DO UPDATE SET last_sequence = excluded.last_sequence
    `).run(datePrefix, nextSequence);

    return `${datePrefix}-${String(nextSequence).padStart(3, '0')}`;
  });

  const insertCard = db.prepare(`
    INSERT OR IGNORE INTO cards
      (serial, pin, category, expires_on, batch, source, supplier)
    VALUES
      (@serial, @pin, @category, @expiresOn, @batch, @source, @supplier)
  `);

  const insertCards = db.transaction((cards, metadata) => {
    let inserted = 0;
    let duplicates = 0;
    let invalid = 0;

    for (const card of cards) {
      const serial = String(card.serial ?? '').trim();
      const pin = String(card.pin ?? '').trim();
      const category = String(card.category ?? '').trim();
      if (!/^\d{10,11}$/.test(serial) || !/^\d{13,18}$/.test(pin) || !category) {
        invalid += 1;
        continue;
      }

      const result = insertCard.run({
        serial,
        pin,
        category,
        expiresOn: String(card.expiresOn ?? '').slice(0, 10),
        batch: String(metadata.batch ?? '').trim(),
        source: String(metadata.source ?? '').trim(),
        supplier: String(metadata.supplier ?? '').trim(),
      });
      if (result.changes) inserted += 1;
      else duplicates += 1;
    }

    return { inserted, duplicates, invalid };
  });

  const createSale = db.transaction(({ cardIds, company, source, saleDate, exportFormat = null }) => {
    const ids = [...new Set(cardIds.map(Number))];
    if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new Error('Select at least one valid card.');
    }
    if (!String(company ?? '').trim()) {
      throw new Error('Company name is required.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(saleDate ?? ''))) {
      throw new Error('Enter a valid sale date.');
    }
    if (exportFormat !== null && !['txt', 'pdf'].includes(exportFormat)) {
      throw new Error('Choose TXT or PDF for the sale export.');
    }

    const selectedCards = getCardsByIds(ids);
    if (selectedCards.length !== ids.length) {
      throw new Error('Some selected cards no longer exist.');
    }
    if (selectedCards.some((card) => card.status !== 'available')) {
      throw new Error('Some selected cards have already been sold.');
    }

    const saleResult = db.prepare(`
      INSERT INTO sales (company, source, sale_date, export_format)
      VALUES (?, ?, ?, ?)
    `).run(String(company).trim(), String(source ?? '').trim(), saleDate, exportFormat);

    const saleId = Number(saleResult.lastInsertRowid);
    const fileNumber = `P-${saleDate.replaceAll('-', '')}-${String(saleId).padStart(5, '0')}`;
    db.prepare('UPDATE sales SET file_number = ? WHERE id = ?').run(fileNumber, saleId);
    const addSaleCard = db.prepare('INSERT INTO sale_cards (sale_id, card_id) VALUES (?, ?)');
    const markSold = db.prepare(`
      UPDATE cards
      SET status = 'sold', sale_id = ?
      WHERE id = ?
    `);
    for (const id of ids) {
      addSaleCard.run(saleId, id);
      markSold.run(saleId, id);
    }

    return { id: saleId, fileNumber, company: String(company).trim(), saleDate, count: ids.length, exportFormat };
  });

  const returnCard = db.transaction((cardId) => {
    if (!Number.isSafeInteger(cardId) || cardId < 1) {
      throw new Error('Invalid card ID.');
    }
    const card = db.prepare('SELECT status, sale_id FROM cards WHERE id = ?').get(cardId);
    if (!card) throw new Error('Card not found.');
    if (card.status !== 'sold' || !card.sale_id) {
      throw new Error('Only sold cards can be returned.');
    }
    const history = db.prepare(`
      UPDATE sale_cards SET returned_at = datetime('now', 'localtime')
      WHERE sale_id = ? AND card_id = ? AND returned_at IS NULL
    `).run(card.sale_id, cardId);
    if (history.changes !== 1) throw new Error('Sale history is missing for this card.');
    db.prepare("UPDATE cards SET status = 'available', sale_id = NULL WHERE id = ?").run(cardId);
    return { cardId };
  });

  const createBulkSale = db.transaction(({ quantity, category, company, source, saleDate, exportFormat }) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error('Enter a positive whole number of cards.');
    }
    if (typeof category !== 'string' || !category.trim()) {
      throw new Error('Select a card category.');
    }
    const selected = db.prepare(`
      SELECT id FROM cards
      WHERE status = 'available' AND category = ?
      ORDER BY imported_at, id
      LIMIT ?
    `).all(category.trim(), quantity);
    if (selected.length !== quantity) {
      throw new Error('Not enough available cards in this category.');
    }
    const sale = createSale({
      cardIds: selected.map((card) => card.id), company, source, saleDate, exportFormat,
    });
    return { sale: { ...sale, source: String(source ?? '').trim() }, cards: getSaleCards(sale.id).cards };
  });

  const returnCards = db.transaction((cardIds) => {
    if (!Array.isArray(cardIds) || !cardIds.length ||
        cardIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new Error('Select at least one valid sold card.');
    }
    const ids = [...new Set(cardIds)];
    for (const id of ids) returnCard(id);
    return { count: ids.length };
  });

  const returnCardsByRange = db.transaction(({ range, matches }) => {
    if (!Array.isArray(matches) || !matches.length) {
      throw new Error('Preview a non-empty return range first.');
    }
    returnRangeSql(range);
    const current = listCards({ returnRange: range, limit: 1 }).returnMatches;
    if (matches.length !== current.length || matches.some((match, index) =>
      !match || match.id !== current[index].id || match.saleId !== current[index].saleId)) {
      throw new Error('Matching sold cards have changed. Preview the range again.');
    }
    return returnCards(current.map((card) => card.id));
  });

  function getDashboard() {
    const totals = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold
      FROM cards
    `).get();
    const soldToday = db.prepare(`
      SELECT COUNT(*) AS count
      FROM cards
      WHERE status = 'sold'
        AND sale_id IN (
          SELECT id FROM sales WHERE sale_date = strftime('%Y-%m-%d', 'now', 'localtime')
        )
    `).get().count;
    const categories = db.prepare(`
      SELECT category,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold
      FROM cards
      GROUP BY category
      ORDER BY category COLLATE NOCASE
    `).all();
    return { ...totals, soldToday, categories };
  }

  const listCards = db.transaction(({ query = '', status = '', category = '', limit = 100, offset = 0, returnRange = null } = {}) => {
    const conditions = [];
    const params = {};
    if (returnRange !== null) {
      const range = returnRangeSql(returnRange);
      conditions.push("c.status = 'sold'", range.condition);
      Object.assign(params, range.params);
    }
    if (query.trim()) {
      conditions.push(`(
        c.serial LIKE @query OR c.pin LIKE @query OR
        ${CARD_ID_SQL} LIKE @query OR COALESCE(s.file_number, '') LIKE @query OR
        EXISTS (
          SELECT 1 FROM sale_cards sc JOIN sales history ON history.id = sc.sale_id
          WHERE sc.card_id = c.id AND history.file_number LIKE @query
        )
      )`);
      params.query = `%${query.trim()}%`;
    }
    if (status === 'available' || status === 'sold') {
      conditions.push('c.status = @status');
      params.status = status;
    }
    if (category.trim()) {
      conditions.push('c.category = @category');
      params.category = category.trim();
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);
    const cards = db.prepare(`
      SELECT c.id, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
        c.expires_on AS expiresOn, c.batch, c.source, c.supplier, c.status,
        c.imported_at AS importedAt, s.id AS saleId, s.file_number AS printId,
        s.company, s.sale_date AS saleDate
      FROM cards c
      LEFT JOIN sales s ON c.sale_id = s.id
      ${where}
      ORDER BY c.id DESC
      LIMIT @limit OFFSET @offset
    `).all({ ...params, limit: safeLimit, offset: safeOffset });
    if (returnRange !== null) {
      const returnMatches = db.prepare(`
        SELECT c.id, c.sale_id AS saleId FROM cards c
        LEFT JOIN sales s ON c.sale_id = s.id
        ${where}
        ORDER BY c.id DESC
      `).all(params);
      return { cards, total: returnMatches.length, returnMatches };
    }
    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM cards c
      LEFT JOIN sales s ON c.sale_id = s.id
      ${where}
    `).get(params).count;
    return { cards, total };
  });

  function getCardsByIds(cardIds) {
    if (!Array.isArray(cardIds)) return [];
    const ids = [...new Set(cardIds.map(Number))].filter(
      (id) => Number.isSafeInteger(id) && id > 0
    );
    const cards = [];
    for (let index = 0; index < ids.length; index += 900) {
      const batch = ids.slice(index, index + 900);
      const placeholders = batch.map(() => '?').join(', ');
      cards.push(...db.prepare(`
        SELECT c.id, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
          c.expires_on AS expiresOn, c.batch, c.source, c.supplier, c.status,
          c.imported_at AS importedAt, s.id AS saleId, s.file_number AS printId,
          s.company, s.sale_date AS saleDate
        FROM cards c
        LEFT JOIN sales s ON c.sale_id = s.id
        WHERE c.id IN (${placeholders})
        ORDER BY c.id DESC
      `).all(...batch));
    }
    return cards;
  }

  function listSales({ query = '', fromDate = '', toDate = '' } = {}) {
    const conditions = [];
    const params = {};
    if (query.trim()) {
      conditions.push('(s.company LIKE @query OR s.source LIKE @query OR s.file_number LIKE @query)');
      params.query = `%${query.trim()}%`;
    }
    if (fromDate) {
      conditions.push('s.sale_date >= @fromDate');
      params.fromDate = fromDate;
    }
    if (toDate) {
      conditions.push('s.sale_date <= @toDate');
      params.toDate = toDate;
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    return db.prepare(`
      SELECT s.id, s.file_number AS fileNumber, s.company, s.source,
        s.sale_date AS saleDate, s.export_format AS exportFormat, s.created_at AS createdAt, COUNT(c.card_id) AS count
      FROM sales s
      LEFT JOIN sale_cards c ON c.sale_id = s.id
      ${where}
      GROUP BY s.id
      ORDER BY s.sale_date DESC, s.id DESC
    `).all(params);
  }

  function getSaleCards(saleId) {
    const sale = db.prepare(`
      SELECT id, file_number AS fileNumber, company, source, sale_date AS saleDate, export_format AS exportFormat
      FROM sales WHERE id = ?
    `).get(Number(saleId));
    if (!sale) return null;
    const cards = db.prepare(`
      SELECT c.id, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
        c.expires_on AS expiresOn, c.batch, c.source, c.supplier,
        CASE WHEN sc.returned_at IS NOT NULL THEN 'returned' ELSE 'sold' END AS status,
        sc.returned_at AS returnedAt
      FROM cards c
      JOIN sale_cards sc ON sc.card_id = c.id
      WHERE sc.sale_id = ?
      ORDER BY c.category, c.serial
    `).all(sale.id);
    return { sale, cards };
  }

  return {
    close: () => db.close(),
    getDashboard,
    getCardsByIds,
    getSaleCards,
    importCards: (cards, metadata = {}) => insertCards(cards, metadata),
    listCards,
    listSales,
    recordSale: (sale) => createSale(sale),
    recordBulkSale: (sale) => createBulkSale.immediate(sale),
    returnCard: (cardId) => returnCard.immediate(cardId),
    returnCards: (cardIds) => returnCards.immediate(cardIds),
    returnCardsByRange: (request) => returnCardsByRange.immediate(request),
    reserveBatchNumber: () => allocateBatchNumber.immediate(),
  };
}

module.exports = { createDatabase };
