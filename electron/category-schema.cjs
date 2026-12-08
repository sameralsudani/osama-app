const CATEGORY_SCHEMA = `
  CREATE TABLE IF NOT EXISTS category_overrides (
    code TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    aliases TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS deleted_categories (
    code TEXT PRIMARY KEY
  )
`;

module.exports = { CATEGORY_SCHEMA };
