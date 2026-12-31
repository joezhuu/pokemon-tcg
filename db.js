// The site's database (tcg.db, SQLite, next to server.js): accounts, logins, invite codes, each user's decks,
// and the card pool. One file, opened once; every query is a prepared statement with ? parameters.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

export const DB_FILE = join(import.meta.dirname, 'tcg.db');
export const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    pw_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created TEXT NOT NULL
  );

  -- A login: the browser keeps a random token in a cookie; only its SHA-256 is stored here.
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created TEXT NOT NULL,
    expires TEXT NOT NULL
  );

  -- Sign up needs a code an admin made. Each code works once.
  CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created TEXT NOT NULL,
    used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    used TEXT,
    note TEXT
  );

  -- An imported deck belongs to the user who saved it. cards: the deck's cards (JSON, with counts).
  CREATE TABLE IF NOT EXISTS decks (
    key TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    format TEXT NOT NULL,
    standard INTEGER NOT NULL DEFAULT 0,
    cards TEXT NOT NULL,
    list TEXT NOT NULL,
    created TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS decks_user ON decks(user_id);

  -- One row per print (set + number). A reprint points at the first print's rules row (rules_id),
  -- so the rules are written and reviewed once. Only the print keeps its own image.
  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY,
    set_code TEXT NOT NULL,
    number TEXT NOT NULL,
    lang TEXT NOT NULL DEFAULT 'EN' CHECK (lang IN ('EN', 'JP')),
    name TEXT NOT NULL,
    img TEXT,
    rules_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'review', 'approved', 'needs code', 'recheck')),
    rules TEXT,
    created TEXT NOT NULL,
    UNIQUE (set_code, number, lang)
  );
  CREATE INDEX IF NOT EXISTS cards_name ON cards(name);
`);

// local_img: the picture saved on this PC (blank until downloaded). img keeps the Limitless link.
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'local_img')) {
  db.exec('ALTER TABLE cards ADD COLUMN local_img TEXT');
}
// set_name: the set's full name (set_code is the abbreviation).
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'set_name')) {
  db.exec('ALTER TABLE cards ADD COLUMN set_name TEXT');
}
// decks.cover: the three card ids chosen as the deck cover (JSON), or [] for three card backs.
if (!db.prepare('PRAGMA table_info(decks)').all().some((c) => c.name === 'cover')) {
  db.exec("ALTER TABLE decks ADD COLUMN cover TEXT NOT NULL DEFAULT '[]'");
}
// decks.updated: when the deck list last changed (shown as "last modified").
if (!db.prepare('PRAGMA table_info(decks)').all().some((c) => c.name === 'updated')) {
  db.exec('ALTER TABLE decks ADD COLUMN updated TEXT');
  db.exec('UPDATE decks SET updated = created WHERE updated IS NULL');
}
// decks.fav: 1 when the owner starred the deck (favourites come first in My Deck).
if (!db.prepare('PRAGMA table_info(decks)').all().some((c) => c.name === 'fav')) {
  db.exec('ALTER TABLE decks ADD COLUMN fav INTEGER NOT NULL DEFAULT 0');
}
// set_date: the set's release date (YYYY/MM/DD), used to order the sets.
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'set_date')) {
  db.exec('ALTER TABLE cards ADD COLUMN set_date TEXT');
}
// reg_mark: the Regulation Mark letter (H, I, J...) that decides Standard legality.
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'reg_mark')) {
  db.exec('ALTER TABLE cards ADD COLUMN reg_mark TEXT');
}
// code: the card's code as JSON (Ability flag, and each attack's damage and effects).
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'code')) {
  db.exec('ALTER TABLE cards ADD COLUMN code TEXT');
}
// review_note: the admin's feedback when a card is sent back for rework.
if (!db.prepare('PRAGMA table_info(cards)').all().some((c) => c.name === 'review_note')) {
  db.exec('ALTER TABLE cards ADD COLUMN review_note TEXT');
}

export const now = () => new Date().toISOString();
