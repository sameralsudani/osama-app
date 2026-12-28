const Database = require('better-sqlite3');
const categoryTags = require('./assets/category-tags.json');
const { CATEGORY_SCHEMA } = require('./category-schema.cjs');
const { migrateCompanies } = require('./company-schema.cjs');
const { ORDER_DELETION_REPORT_SCHEMA } = require('./order-deletion-schema.cjs');

const CARD_ID_SQL = "'CARD-' || printf('%08d', c.id)";
const CARD_SOURCE_SQL = "COALESCE(sp.name, NULLIF(c.supplier, ''), c.source)";
const ORDER_FIELDS_SQL = `o.id, 'O-' || printf('%08d', o.id) AS orderNumber,
  COALESCE(sp.name, o.company) AS company, o.supplier_id AS supplierId,
  o.category, o.quantity, o.order_date AS orderDate, o.created_at_utc AS createdAtUtc, o.status, o.batch`;
const DELETION_REPORT_FIELDS_SQL = `id, order_id AS orderId, order_number AS orderNumber,
  supplier, category, quantity, order_date AS orderDate, batch, status,
  deleted_at AS deletedAt, deleted_card_count AS deletedCardCount`;

function returnRangeSql(range) {
  const from = typeof range?.from === 'string' ? range.from.trim() : '';
  const to = typeof range?.to === 'string' ? range.to.trim() : '';
  let start;
  let end;
  let condition;
  if (range?.type === 'serialExact') {
    if (!/^\d{10,11}$/.test(from) || from !== to) {
      throw new Error('Enter a valid serial number (10 or 11 digits).');
    }
    return { condition: 'c.serial = @rangeSerial', params: { rangeSerial: from } };
  } else if (range?.type === 'serial') {
    if (!/^\d{10,11}$/.test(from) || !/^\d{10,11}$/.test(to)) {
      throw new Error('Enter valid From and To serial numbers (10 or 11 digits).');
    }
    start = Number(from);
    end = Number(to);
    condition = 'CAST(c.serial AS INTEGER) BETWEEN @rangeFrom AND @rangeTo';
  } else if (range?.type === 'cardId' || range?.type === 'cardIdExact') {
    const first = /^CARD-(\d+)$/i.exec(from);
    const last = /^CARD-(\d+)$/i.exec(to);
    start = first ? Number(first[1]) : NaN;
    end = last ? Number(last[1]) : NaN;
    if (!Number.isSafeInteger(start) || start < 1 || !Number.isSafeInteger(end) || end < 1 ||
        (range.type === 'cardIdExact' && start !== end)) {
      throw new Error(range.type === 'cardIdExact'
        ? 'Enter a valid Card ID (CARD-00000001).'
        : 'Enter valid From and To Card IDs (CARD-00000001).');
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
  db.exec(CATEGORY_SCHEMA);
  db.exec(`
    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      contact TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS supplier_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      order_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'cancelled')),
      batch TEXT NOT NULL DEFAULT '',
      supplier_id INTEGER REFERENCES suppliers(id),
      created_at_utc TEXT
    );

    ${ORDER_DELETION_REPORT_SCHEMA}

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
      order_id INTEGER REFERENCES supplier_orders(id),
      supplier_id INTEGER REFERENCES suppliers(id),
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
  if (!db.prepare('PRAGMA table_info(cards)').all().some((column) => column.name === 'order_id')) {
    db.exec('ALTER TABLE cards ADD COLUMN order_id INTEGER REFERENCES supplier_orders(id)');
  }
  migrateCompanies(db);
  for (const table of ['cards', 'supplier_orders']) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((column) => column.name === 'supplier_id')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id)`);
    }
    if (!db.prepare('PRAGMA table_info(supplier_orders)').all().some((column) => column.name === 'created_at_utc')) {
      db.exec('ALTER TABLE supplier_orders ADD COLUMN created_at_utc TEXT');
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_cards_order ON cards(order_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_cards_supplier ON cards(supplier_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_orders_supplier ON supplier_orders(supplier_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_sale_cards_card ON sale_cards(card_id)');

  const insertOrder = db.prepare(`
    INSERT INTO supplier_orders (company, category, quantity, order_date, status, batch, supplier_id, created_at_utc)
    VALUES (@company, @category, @quantity, @orderDate, @status, @batch, @supplierId, @createdAtUtc)
  `);
  db.transaction(() => {
    const batches = db.prepare(`
      SELECT supplier AS company, category, batch, COUNT(*) AS quantity,
        MIN(substr(imported_at, 1, 10)) AS orderDate,
        CASE WHEN batch = '' THEN substr(imported_at, 1, 10) ELSE '' END AS legacyDay
      FROM cards WHERE order_id IS NULL
      GROUP BY supplier, category, batch, legacyDay
    `).all();
    const attach = db.prepare(`
      UPDATE cards SET order_id = @orderId
      WHERE order_id IS NULL AND supplier = @company AND category = @category
        AND batch = @batch AND (batch <> '' OR substr(imported_at, 1, 10) = @legacyDay)
    `);
    for (const batch of batches) {
      const { legacyDay, ...order } = batch;
      const result = insertOrder.run({ ...order, status: 'completed', supplierId: null, createdAtUtc: null });
      attach.run({ orderId: Number(result.lastInsertRowid), company: order.company, category: order.category, batch: order.batch, legacyDay });
    }
  }).immediate();

  db.transaction(() => {
    db.exec(`
      INSERT OR IGNORE INTO suppliers (name)
        SELECT trim(COALESCE(NULLIF(trim(supplier), ''), source)) FROM cards
        WHERE supplier_id IS NULL AND trim(COALESCE(NULLIF(trim(supplier), ''), source)) <> ''
        UNION SELECT trim(company) FROM supplier_orders
        WHERE supplier_id IS NULL AND trim(company) <> '';
      UPDATE cards SET supplier_id = (
        SELECT id FROM suppliers
        WHERE name = trim(COALESCE(NULLIF(trim(cards.supplier), ''), cards.source)) COLLATE NOCASE
      ) WHERE supplier_id IS NULL;
      UPDATE supplier_orders SET supplier_id = (
        SELECT id FROM suppliers WHERE name = trim(supplier_orders.company) COLLATE NOCASE
      ) WHERE supplier_id IS NULL;
      UPDATE supplier_orders SET supplier_id = (
        SELECT MIN(c.supplier_id) FROM cards c WHERE c.order_id = supplier_orders.id
        HAVING COUNT(DISTINCT c.supplier_id) = 1 AND COUNT(c.supplier_id) = COUNT(*)
      ) WHERE supplier_id IS NULL;
    `);
  }).immediate();

  function getSupplier(supplierId) {
    if (!Number.isSafeInteger(supplierId) || supplierId < 1) throw new Error('Invalid supplier ID.');
    const supplier = db.prepare('SELECT id, name, contact, notes, active FROM suppliers WHERE id = ?').get(supplierId);
    if (!supplier) throw new Error('Supplier not found.');
    return { ...supplier, active: Boolean(supplier.active) };
  }

  function getCompany(companyId) {
    if (!Number.isSafeInteger(companyId) || companyId < 1) throw new Error('Select a company.');
    const company = db.prepare('SELECT id, name FROM companies WHERE id = ?').get(companyId);
    if (!company) throw new Error('Company not found.');
    return company;
  }

  const saveCompany = db.transaction(({ id, name, encryptedZipPin } = {}) => {
    name = String(name ?? '').trim();
    if (!name) throw new Error('Company name is required.');
    if (id !== undefined) getCompany(id);
    if (db.prepare('SELECT id FROM companies WHERE name = ? COLLATE NOCASE AND id <> ?').get(name, id ?? 0)) {
      throw new Error('A company with this name already exists.');
    }
    if (id === undefined) {
      id = Number(db.prepare('INSERT INTO companies (name, zip_pin) VALUES (?, ?)').run(name, encryptedZipPin ?? null).lastInsertRowid);
    } else {
      db.prepare('UPDATE companies SET name = ? WHERE id = ?').run(name, id);
      if (encryptedZipPin !== undefined) db.prepare('UPDATE companies SET zip_pin = ? WHERE id = ?').run(encryptedZipPin, id);
    }
    return getCompany(id);
  });

  function listCompanies() {
    return db.prepare(`
      SELECT co.id, co.name, co.zip_pin IS NOT NULL AS hasZipPin, (SELECT COUNT(*) FROM sales s WHERE s.company_id = co.id) AS saleCount
      FROM companies co ORDER BY co.name COLLATE NOCASE, co.id
    `).all().map((company) => ({ ...company, hasZipPin: Boolean(company.hasZipPin) }));
  }

  function getCompanyZipPin(companyId) {
    getCompany(companyId);
    return db.prepare('SELECT zip_pin FROM companies WHERE id = ?').get(companyId).zip_pin;
  }

  const saveSupplier = db.transaction(({ id, name, contact = '', notes = '' }) => {
    name = String(name ?? '').trim();
    if (!name) throw new Error('Supplier name is required.');
    if (id !== undefined) getSupplier(id);
    if (db.prepare('SELECT id FROM suppliers WHERE name = ? COLLATE NOCASE AND id <> ?').get(name, id ?? 0)) {
      throw new Error('A supplier with this name already exists.');
    }
    const fields = { name, contact: String(contact ?? '').trim(), notes: String(notes ?? '').trim() };
    if (id === undefined) {
      id = Number(db.prepare('INSERT INTO suppliers (name, contact, notes) VALUES (@name, @contact, @notes)').run(fields).lastInsertRowid);
    } else {
      db.prepare('UPDATE suppliers SET name = @name, contact = @contact, notes = @notes WHERE id = @id').run({ ...fields, id });
    }
    return getSupplier(id);
  });

  const setSupplierActive = db.transaction((supplierId, active) => {
    getSupplier(supplierId);
    if (typeof active !== 'boolean') throw new Error('Invalid supplier active status.');
    db.prepare('UPDATE suppliers SET active = ? WHERE id = ?').run(Number(active), supplierId);
    return getSupplier(supplierId);
  });

  function resolveImportSupplier(metadata) {
    let supplier;
    if (metadata.supplierId !== undefined && metadata.supplierId !== null && metadata.supplierId !== '') {
      supplier = getSupplier(metadata.supplierId);
    } else {
      const name = String(metadata.supplier ?? '').trim() || String(metadata.source ?? '').trim();
      if (!name) return null;
      const existing = db.prepare('SELECT id FROM suppliers WHERE name = ? COLLATE NOCASE').get(name);
      supplier = existing ? getSupplier(existing.id) : saveSupplier({ name });
    }
    if (!supplier.active) throw new Error('This supplier is inactive. Reactivate it before importing cards.');
    return supplier;
  }

  function listSuppliers() {
    return db.prepare(`
      SELECT sp.id, sp.name, sp.contact, sp.notes, sp.active,
        (SELECT COUNT(*) FROM supplier_orders o WHERE o.supplier_id = sp.id) AS orderCount,
        (SELECT COUNT(*) FROM cards c WHERE c.supplier_id = sp.id) AS totalCards,
        (SELECT COUNT(*) FROM cards c WHERE c.supplier_id = sp.id AND c.status = 'available') AS availableCards,
        (SELECT COUNT(*) FROM cards c WHERE c.supplier_id = sp.id AND c.status = 'sold') AS soldCards
      FROM suppliers sp ORDER BY sp.name COLLATE NOCASE, sp.id
    `).all().map((supplier) => ({ ...supplier, active: Boolean(supplier.active) }));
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
      (serial, pin, category, expires_on, batch, source, supplier, order_id, supplier_id)
    VALUES
      (@serial, @pin, @category, @expiresOn, @batch, @source, @supplier, @orderId, @supplierId)
  `);
  const findCardIdBySerial = db.prepare('SELECT id FROM cards WHERE serial = ?');

  const insertCards = db.transaction((cards, metadata, orderId = null) => {
    const supplier = resolveImportSupplier(metadata);
    let inserted = 0;
    let duplicates = 0;
    let invalid = 0;
    const insertedIds = [];
    const duplicateIds = [];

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
        source: supplier?.name || '',
        supplier: supplier?.name || '',
        supplierId: supplier?.id ?? null,
        orderId,
      });
      if (result.changes) {
        inserted += 1;
        insertedIds.push(Number(result.lastInsertRowid));
      }
      else {
        const existing = findCardIdBySerial.get(serial);
        if (!existing) throw new Error('Unable to find the skipped card in inventory.');
        duplicates += 1;
        duplicateIds.push(existing.id);
      }
    }

    return { inserted, duplicates, invalid, insertedIds, duplicateIds };
  });

  const importCards = db.transaction((cards, metadata) => {
    const { insertedIds, duplicateIds, ...result } = insertCards(cards, metadata);
    const groups = new Map();
    for (const card of getCardsByIds(insertedIds)) {
      const group = groups.get(card.category) || [];
      group.push(card);
      groups.set(card.category, group);
    }
    const attach = db.prepare('UPDATE cards SET order_id = ? WHERE id = ?');
    for (const [category, group] of groups) {
      const order = insertOrder.run({
        company: group[0].supplier, category, quantity: group.length,
        orderDate: group[0].importedAt.slice(0, 10), status: 'completed', batch: group[0].batch,
        supplierId: group[0].supplierId, createdAtUtc: new Date().toISOString(),
      });
      for (const card of group) attach.run(Number(order.lastInsertRowid), card.id);
    }
    const existingCards = new Map(getCardsByIds(duplicateIds).map((card) => [card.id, {
      cardId: card.cardId, serial: card.serial, category: card.category, batch: card.batch,
      supplier: card.supplier, status: card.status, printId: card.printId,
    }]));
    const duplicateCards = duplicateIds.map((id) => {
      const card = existingCards.get(id);
      if (!card) throw new Error('Unable to find the skipped card in inventory.');
      return card;
    });
    return { ...result, duplicateCards };
  });

  function getOrder(orderId) {
    if (!Number.isSafeInteger(orderId) || orderId < 1) throw new Error('Invalid supplier order ID.');
    const order = db.prepare(`
      SELECT ${ORDER_FIELDS_SQL} FROM supplier_orders o
      LEFT JOIN suppliers sp ON sp.id = o.supplier_id WHERE o.id = ?
    `).get(orderId);
    if (!order) throw new Error('Supplier order not found.');
    return order;
  }

  function requirePendingOrder(orderId) {
    const order = getOrder(orderId);
    if (order.status !== 'pending') throw new Error('Only pending supplier orders can be changed.');
    return order;
  }

  const createOrder = db.transaction(({ company, category, quantity, orderDate }) => {
    company = String(company ?? '').trim();
    category = String(category ?? '').trim();
    if (!company) throw new Error('Company name is required.');
    if (!category) throw new Error('Select a card category.');
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Enter a positive whole number of cards.');
    const date = typeof orderDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(orderDate) ? new Date(`${orderDate}T00:00:00Z`) : null;
    if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== orderDate) {
      throw new Error('Enter a valid order date.');
    }
    const result = insertOrder.run({
      company, category, quantity, orderDate, status: 'pending', batch: allocateBatchNumber(),
      supplierId: resolveImportSupplier({ supplier: company }).id, createdAtUtc: new Date().toISOString(),
    });
    return getOrder(Number(result.lastInsertRowid));
  });

  const cancelOrder = db.transaction((orderId) => {
    requirePendingOrder(orderId);
    db.prepare("UPDATE supplier_orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    return getOrder(orderId);
  });

  const deleteOrder = db.transaction((orderId, expectedCardCount) => {
    const order = getOrder(orderId);
    if (!Number.isSafeInteger(expectedCardCount) || expectedCardCount < 0) {
      throw new Error('Review the order and card count before deleting.');
    }
    const count = db.prepare('SELECT COUNT(*) AS count FROM cards WHERE order_id = ?').get(orderId).count;
    if (count !== expectedCardCount) throw new Error('Order cards changed. Refresh the orders list and try again.');
    const sold = db.prepare("SELECT 1 FROM cards WHERE order_id = ? AND (status = 'sold' OR sale_id IS NOT NULL) LIMIT 1").get(orderId);
    if (sold) throw new Error('Cannot delete an order containing sold cards. Return them first.');
    const cards = db.prepare(`
      SELECT ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
        c.expires_on AS expiresOn, c.batch, c.status, c.imported_at AS importedAt
      FROM cards c WHERE c.order_id = ? ORDER BY c.id
    `).all(orderId);
    db.prepare(`
      INSERT INTO order_deletion_reports (
        order_id, order_number, supplier, category, quantity, order_date, batch,
        status, deleted_at, deleted_card_count, cards_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(order.id, order.orderNumber, order.company, order.category, order.quantity,
      order.orderDate, order.batch, order.status, new Date().toISOString(), count, JSON.stringify(cards));
    db.prepare('DELETE FROM sale_cards WHERE card_id IN (SELECT id FROM cards WHERE order_id = ?)').run(orderId);
    db.prepare('DELETE FROM cards WHERE order_id = ?').run(orderId);
    db.prepare('DELETE FROM supplier_orders WHERE id = ?').run(orderId);
    return { deletedCards: count };
  });

  function listOrderDeletionReports() {
    return db.prepare(`
      SELECT ${DELETION_REPORT_FIELDS_SQL}
      FROM order_deletion_reports ORDER BY id DESC
    `).all();
  }

  function getOrderDeletionReport(reportId) {
    if (!Number.isSafeInteger(reportId) || reportId < 1) throw new Error('Invalid order deletion report ID.');
    const report = db.prepare(`SELECT ${DELETION_REPORT_FIELDS_SQL}, cards_json AS cardsJson
      FROM order_deletion_reports WHERE id = ?`).get(reportId);
    if (!report) throw new Error('Order deletion report not found.');
    const { cardsJson, ...summary } = report;
    return { ...summary, cards: JSON.parse(cardsJson) };
  }

  const deleteOrderCard = db.transaction((orderId, cardId) => {
    const order = getOrder(orderId);
    if (!Number.isSafeInteger(cardId) || cardId < 1) throw new Error('Invalid card ID.');
    const card = db.prepare(`
      SELECT c.status, c.sale_id AS saleId,
        EXISTS(SELECT 1 FROM sale_cards sc WHERE sc.card_id = c.id) AS hasSales
      FROM cards c WHERE c.id = ? AND c.order_id = ?
    `).get(cardId, orderId);
    if (!card) throw new Error('Card not found in this order.');
    if (card.status !== 'available' || card.saleId !== null || card.hasSales) {
      throw new Error('Cannot delete a card with sales history.');
    }
    const count = db.prepare('SELECT COUNT(*) AS count FROM cards WHERE order_id = ?').get(orderId).count;
    if (count <= 1 || order.quantity <= 1) {
      throw new Error('Cannot delete the last card in an order. Delete the order instead.');
    }
    db.prepare('DELETE FROM cards WHERE id = ? AND order_id = ?').run(cardId, orderId);
    db.prepare('UPDATE supplier_orders SET quantity = quantity - 1 WHERE id = ?').run(orderId);
  });

  const fulfillOrder = db.transaction((orderId, cards) => {
    const order = requirePendingOrder(orderId);
    if (!Array.isArray(cards) || cards.length !== order.quantity) {
      throw new Error('Imported card quantity must exactly match the supplier order.');
    }
    if (cards.some((card) => String(card?.category ?? '').trim() !== order.category)) {
      throw new Error('Every imported card must match the supplier order category.');
    }
    const { inserted, duplicates, invalid } = insertCards(cards, {
      supplierId: order.supplierId, supplier: order.company, batch: order.batch,
    }, orderId);
    if (invalid || duplicates || inserted !== order.quantity) {
      throw new Error('Order import contains invalid or duplicate cards. No cards were imported.');
    }
    db.prepare("UPDATE supplier_orders SET status = 'completed' WHERE id = ?").run(orderId);
    return { inserted, duplicates, invalid, order: getOrder(orderId) };
  });

  function listCategories() {
    const categories = new Map(Object.entries(categoryTags).map(([code, label]) => [code, { code, label, aliases: [] }]));
    for (const { code } of db.prepare(`
      SELECT category AS code FROM cards
      UNION SELECT category AS code FROM supplier_orders
    `).all()) {
      if (!categories.has(code)) categories.set(code, { code, label: code, aliases: [] });
    }
    for (const { code, label, aliases: storedAliases } of db.prepare('SELECT code, label, aliases FROM category_overrides').all()) {
      const aliases = JSON.parse(storedAliases);
      if (!Array.isArray(aliases) || aliases.some((alias) => typeof alias !== 'string')) {
        throw new Error('Invalid category aliases.');
      }
      categories.set(code, { code, label, aliases });
    }
    const deleted = new Set(db.prepare('SELECT code FROM deleted_categories').all().map(({ code }) => code));
    return [...categories.values()].map((category) => ({ ...category, deleted: deleted.has(category.code) }));
  }

  const saveCategory = db.transaction(({ code, label, isNew } = {}) => {
    if (typeof isNew !== 'boolean') throw new Error('Invalid category operation.');
    if (typeof code !== 'string' || !code || (isNew && !/^[A-Z][A-Z0-9_-]{0,39}$/.test(code))) {
      throw new Error('Category code must contain only uppercase letters, digits, hyphens or underscores.');
    }
    if (typeof label !== 'string' || !label.trim() || label.trim().length > 80 || /[,\r\n]/.test(label)) {
      throw new Error('Category name is required and must be at most 80 characters without commas or line breaks.');
    }
    const name = label.trim();
    const categories = listCategories();
    const existing = categories.find((category) => category.code === code);
    if (isNew && existing) throw new Error('Category code already exists.');
    if (!isNew && !existing) throw new Error('Category not found.');
    const compact = (value) => value.toUpperCase().replace(/[\s_]/g, '');
    const reservedDefaults = Object.entries(categoryTags).map(([defaultCode, defaultLabel]) => ({ code: defaultCode, label: defaultLabel, aliases: [] }));
    if ([...categories, ...reservedDefaults].some((category) => category.code !== code &&
      [category.code, category.label, ...category.aliases].some((value) =>
        compact(value) === compact(name) || compact(value) === compact(code)))) {
      throw new Error('Category code or name conflicts with another category.');
    }
    const aliases = existing ? [...existing.aliases] : [];
    if (existing && compact(existing.label) !== compact(name) &&
      !aliases.some((alias) => compact(alias) === compact(existing.label))) {
      aliases.push(existing.label);
    }
    db.prepare(`
      INSERT INTO category_overrides (code, label, aliases) VALUES (?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET label = excluded.label, aliases = excluded.aliases
    `).run(code, name, JSON.stringify(aliases));
    return listCategories();
  });

  const setCategoryDeleted = db.transaction((code, deleted) => {
    if (typeof deleted !== 'boolean') throw new Error('Invalid category operation.');
    const category = listCategories().find((item) => item.code === code);
    if (!category) throw new Error('Category not found.');
    if (deleted) {
      db.prepare('INSERT OR IGNORE INTO category_overrides (code, label, aliases) VALUES (?, ?, ?)')
        .run(code, category.label, JSON.stringify(category.aliases));
      db.prepare('INSERT OR IGNORE INTO deleted_categories (code) VALUES (?)').run(code);
    } else {
      db.prepare('DELETE FROM deleted_categories WHERE code = ?').run(code);
    }
    return listCategories();
  });

  function listOrders({ query = '', status = '', supplierId = null } = {}) {
    const conditions = [];
    const params = {};
    if (query.trim()) {
      const matchingCategories = listCategories()
        .filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()))
        .map(({ code }, index) => {
          params[`categoryLabel${index}`] = code;
          return `@categoryLabel${index}`;
        });
      const categoryLabels = matchingCategories.length ? ` OR o.category IN (${matchingCategories.join(', ')})` : '';
      conditions.push(`(COALESCE(sp.name, o.company) LIKE @query OR o.category LIKE @query OR o.batch LIKE @query OR 'O-' || printf('%08d', o.id) LIKE @query${categoryLabels})`);
      params.query = `%${query.trim()}%`;
    }
    if (status) {
      if (!['pending', 'completed', 'cancelled'].includes(status)) throw new Error('Invalid supplier order status.');
      conditions.push('o.status = @status');
      params.status = status;
    }
    if (supplierId !== null) {
      getSupplier(supplierId);
      conditions.push('o.supplier_id = @supplierId');
      params.supplierId = supplierId;
    }
    return db.prepare(`
      SELECT ${ORDER_FIELDS_SQL}, (SELECT COUNT(*) FROM cards c WHERE c.order_id = o.id) AS linkedCardCount
      FROM supplier_orders o
      LEFT JOIN suppliers sp ON sp.id = o.supplier_id
      ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
      ORDER BY o.order_date DESC, o.id DESC
    `).all(params);
  }

  const createSale = db.transaction(({ cardIds, companyId, source, saleDate, exportFormat = null }) => {
    const ids = [...new Set(cardIds.map(Number))];
    if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new Error('Select at least one valid card.');
    }
    const company = getCompany(companyId);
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
    if (!selectedCards[0].category.trim() || selectedCards.some((card) => card.category !== selectedCards[0].category)) {
      throw new Error('Select cards from only one category.');
    }

    const saleResult = db.prepare(`
      INSERT INTO sales (company, company_id, source, sale_date, export_format)
      VALUES (?, ?, ?, ?, ?)
    `).run(company.name, company.id, String(source ?? '').trim(), saleDate, exportFormat);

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

    return { id: saleId, fileNumber, company: company.name, companyId: company.id, saleDate, count: ids.length, exportFormat };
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

  const createBulkSale = db.transaction(({ quantity, category, companyId, source, saleDate, exportFormat }) => {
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
      cardIds: selected.map((card) => card.id), companyId, source, saleDate, exportFormat,
    });
    return { sale: { ...sale, source: String(source ?? '').trim() }, cards: getSaleCards(sale.id).cards };
  });

  const createBulkSales = db.transaction(({ rows, companyId, source, saleDate }) => {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Add at least one sale.');
    return rows.map(({ category, quantity }) => createBulkSale({
      category, quantity, companyId, source, saleDate, exportFormat: 'txt',
    }));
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

  const listCards = db.transaction(({ query = '', status = '', category = '', limit = 100, offset = 0, returnRange = null, orderId = null } = {}) => {
    const conditions = [];
    const params = {};
    if (orderId !== null) {
      getOrder(orderId);
      conditions.push('c.order_id = @orderId');
      params.orderId = orderId;
    }
    if (returnRange !== null) {
      const range = returnRangeSql(returnRange);
      conditions.push("c.status = 'sold'", range.condition);
      Object.assign(params, range.params);
    }
    if (query.trim()) {
      conditions.push(`(
        c.serial LIKE @query OR c.pin LIKE @query OR
        ${CARD_ID_SQL} LIKE @query OR COALESCE(s.file_number, '') LIKE @query OR
        c.id IN (
          SELECT sc.card_id FROM sale_cards sc JOIN sales history ON history.id = sc.sale_id
          WHERE history.file_number LIKE @query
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
      SELECT c.id, c.order_id AS orderId, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
        c.expires_on AS expiresOn, c.batch, ${CARD_SOURCE_SQL} AS source,
        ${CARD_SOURCE_SQL} AS supplier, c.supplier_id AS supplierId, c.status,
        c.imported_at AS importedAt, s.id AS saleId, s.file_number AS printId,
        COALESCE(co.name, s.company) AS company, s.sale_date AS saleDate
      FROM cards c
      LEFT JOIN sales s ON c.sale_id = s.id
      LEFT JOIN companies co ON co.id = s.company_id
      LEFT JOIN suppliers sp ON c.supplier_id = sp.id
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
        SELECT c.id, c.order_id AS orderId, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
          c.expires_on AS expiresOn, c.batch, ${CARD_SOURCE_SQL} AS source,
          ${CARD_SOURCE_SQL} AS supplier, c.supplier_id AS supplierId, c.status,
          c.imported_at AS importedAt, s.id AS saleId, s.file_number AS printId,
          COALESCE(co.name, s.company) AS company, s.sale_date AS saleDate
        FROM cards c
        LEFT JOIN sales s ON c.sale_id = s.id
        LEFT JOIN companies co ON co.id = s.company_id
        LEFT JOIN suppliers sp ON c.supplier_id = sp.id
        WHERE c.id IN (${placeholders})
        ORDER BY c.id DESC
      `).all(...batch));
    }
    return cards;
  }

  function listSales({ query = '', fromDate = '', toDate = '', includeCardGroups = false } = {}) {
    const conditions = [];
    const params = {};
    if (query.trim()) {
      conditions.push('(COALESCE(co.name, s.company) LIKE @query OR s.file_number LIKE @query)');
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
    const cardGroupsSelect = includeCardGroups ? `(
      SELECT json_group_array(json_object(
        'category', cardGroup.category,
        'supplierId', cardGroup.supplierId,
        'count', cardGroup.cardCount
      ))
      FROM (
        SELECT groupedInventory.category, groupedInventory.supplier_id AS supplierId, COUNT(*) AS cardCount
        FROM sale_cards groupedSaleCards
        JOIN cards groupedInventory ON groupedInventory.id = groupedSaleCards.card_id
        WHERE groupedSaleCards.sale_id = s.id
        GROUP BY groupedInventory.category, groupedInventory.supplier_id
      ) cardGroup
    )` : "'[]'";
    return db.prepare(`
      SELECT s.id, s.file_number AS fileNumber, COALESCE(co.name, s.company) AS company, s.company_id AS companyId, s.source,
        s.sale_date AS saleDate, s.export_format AS exportFormat, s.created_at AS createdAt, COUNT(c.card_id) AS count,
        json_group_array(DISTINCT inventory.category) FILTER (WHERE inventory.category IS NOT NULL) AS categoriesJson,
        ${cardGroupsSelect} AS cardGroupsJson
      FROM sales s
      LEFT JOIN companies co ON co.id = s.company_id
      LEFT JOIN sale_cards c ON c.sale_id = s.id
      LEFT JOIN cards inventory ON inventory.id = c.card_id
      ${where}
      GROUP BY s.id
      ORDER BY s.sale_date DESC, s.id DESC
    `).all(params).map(({ categoriesJson, cardGroupsJson, ...sale }) => ({
      ...sale,
      categories: JSON.parse(categoriesJson || '[]'),
      cardGroups: JSON.parse(cardGroupsJson || '[]'),
    }));
  }

  function getSaleCards(saleId) {
    const sale = db.prepare(`
      SELECT s.id, s.file_number AS fileNumber, COALESCE(co.name, s.company) AS company,
        s.company_id AS companyId, s.source, s.sale_date AS saleDate, s.export_format AS exportFormat
      FROM sales s LEFT JOIN companies co ON co.id = s.company_id WHERE s.id = ?
    `).get(Number(saleId));
    if (!sale) return null;
    const cards = db.prepare(`
      SELECT c.id, ${CARD_ID_SQL} AS cardId, c.serial, c.pin, c.category,
        c.expires_on AS expiresOn, c.batch, ${CARD_SOURCE_SQL} AS source,
        ${CARD_SOURCE_SQL} AS supplier, c.supplier_id AS supplierId, s.file_number AS printId,
        CASE WHEN sc.returned_at IS NOT NULL THEN 'returned' ELSE 'sold' END AS status,
        sc.returned_at AS returnedAt
      FROM cards c
      JOIN sale_cards sc ON sc.card_id = c.id
      JOIN sales s ON s.id = sc.sale_id
      LEFT JOIN suppliers sp ON c.supplier_id = sp.id
      WHERE sc.sale_id = ?
      ORDER BY c.category, c.serial
    `).all(sale.id);
    return { sale, cards };
  }

  // One row per card per sale, so returned and resold cards keep every entry. PINs are deliberately excluded.
  function listSoldCardHistory() {
    return db.prepare(`
      SELECT sc.sale_id AS saleId, c.serial, c.category, ${CARD_ID_SQL} AS cardId, s.file_number AS printId,
        s.sale_date AS saleDate, COALESCE(co.name, s.company) AS company,
        ${CARD_SOURCE_SQL} AS supplier, s.export_format AS exportFormat, c.batch, c.expires_on AS expiresOn,
        CASE WHEN sc.returned_at IS NOT NULL THEN 'returned' ELSE 'sold' END AS status,
        sc.returned_at AS returnedAt
      FROM sale_cards sc
      JOIN sales s ON s.id = sc.sale_id
      JOIN cards c ON c.id = sc.card_id
      LEFT JOIN companies co ON co.id = s.company_id
      LEFT JOIN suppliers sp ON sp.id = c.supplier_id
      ORDER BY s.sale_date, s.id, c.category, c.serial
    `).all();
  }

  const resetData = db.transaction(() => {
    db.exec(`
      DELETE FROM sale_cards;
      DELETE FROM cards;
      DELETE FROM supplier_orders;
      DELETE FROM order_deletion_reports;
      DELETE FROM sales;
      DELETE FROM companies;
      DELETE FROM suppliers;
      DELETE FROM deleted_categories;
      DELETE FROM category_overrides;
    `);
  });

  return {
    close: () => db.close(),
    backup: (destination) => db.backup(destination),
    resetData: () => resetData.immediate(),
    getDashboard,
    exportData: () => ({
      version: 1,
      exportedAt: new Date().toISOString(),
      cards: db.prepare('SELECT * FROM cards ORDER BY id').all(),
      sales: listSales({ includeCardGroups: true }),
      saleCards: db.prepare('SELECT * FROM sale_cards ORDER BY sale_id, card_id').all(),
      orders: listOrders(),
      companies: listCompanies(),
      suppliers: listSuppliers(),
      categories: listCategories(),
      orderDeletionReports: listOrderDeletionReports().map(({ id }) => getOrderDeletionReport(id)),
    }),
    getCardsByIds,
    getSaleCards,
    listSoldCardHistory,
    getOrderCards: (orderId, pagination = {}) => {
      getOrder(orderId);
      return listCards({ orderId, query: pagination.query, limit: pagination.limit, offset: pagination.offset });
    },
    importCards: (cards, metadata = {}) => importCards.immediate(cards, metadata),
    listOrders,
    listOrderDeletionReports,
    getOrderDeletionReport,
    listCompanies,
    getCompanyZipPin,
    saveCompany: (company) => saveCompany.immediate(company),
    listCategories,
    saveCategory: (category) => saveCategory.immediate(category),
    setCategoryDeleted: (code, deleted) => setCategoryDeleted.immediate(code, deleted),
    listSuppliers,
    saveSupplier: (supplier) => saveSupplier.immediate(supplier),
    setSupplierActive: (supplierId, active) => setSupplierActive.immediate(supplierId, active),
    createOrder: (order) => createOrder.immediate(order),
    cancelOrder: (orderId) => cancelOrder.immediate(orderId),
    deleteOrder: (orderId, expectedCardCount) => deleteOrder.immediate(orderId, expectedCardCount),
    deleteOrderCard: (orderId, cardId) => deleteOrderCard.immediate(orderId, cardId),
    fulfillOrder: (orderId, cards) => fulfillOrder.immediate(orderId, cards),
    listCards,
    listSales,
    recordSale: (sale) => createSale(sale),
    recordBulkSale: (sale) => createBulkSale.immediate(sale),
    recordBulkSales: (sales) => createBulkSales.immediate(sales),
    returnCard: (cardId) => returnCard.immediate(cardId),
    returnCards: (cardIds) => returnCards.immediate(cardIds),
    returnCardsByRange: (request) => returnCardsByRange.immediate(request),
    reserveBatchNumber: () => allocateBatchNumber.immediate(),
  };
}

module.exports = { createDatabase };
