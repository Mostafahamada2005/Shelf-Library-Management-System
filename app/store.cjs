'use strict';
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const derive = promisify(scrypt);
const SCRYPT = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const digest = value => createHash('sha256').update(value).digest('hex');
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64, SCRYPT);
  return `scrypt$32768$8$3$${salt}$${key.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  const parts = stored.split('$');
  const key = await derive(password, parts[4], 64, SCRYPT);
  const expected = Buffer.from(parts[5], 'hex');
  return key.length === expected.length && timingSafeEqual(key, expected);
}
function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'library.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('student','librarian','admin')));
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      csrf TEXT NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL,
      copies INTEGER NOT NULL CHECK(copies BETWEEN 1 AND 100));
    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      book_id INTEGER NOT NULL REFERENCES books(id), borrowed_at TEXT NOT NULL,
      due_at TEXT NOT NULL, returned_at TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_loan ON loans(user_id,book_id) WHERE returned_at IS NULL;
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id INTEGER,
      event TEXT NOT NULL, target TEXT NOT NULL, outcome TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;`);
  const audit = (actor, event, target = '', outcome = 'success') => db.prepare(
    'INSERT INTO audit(at,actor_id,event,target,outcome) VALUES (?,?,?,?,?)'
  ).run(new Date().toISOString(), actor ?? null, event, String(target).slice(0,150), outcome);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name='disabled'").get())
    db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
  db.exec(`CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL,
      link TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read);`);
  // In-app notice for one reader. Text is stored as data and rendered with textContent.
  const notify = (userId, text, link = '') => { if (userId) db.prepare(
    'INSERT INTO notifications(user_id,text,link,created) VALUES (?,?,?,?)'
  ).run(userId, String(text).slice(0, 300), String(link).slice(0, 100), new Date().toISOString()); };
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  return { db, audit, transaction, notify };
}
async function seed(store, dataDir) {
  if (store.db.prepare('SELECT count(*) n FROM users').get().n) return null;
  const accounts = [];
  for (const [username, name, role] of [
    ['student','Alex Student','student'], ['librarian','Sam Librarian','librarian'], ['admin','Library Administrator','admin']
  ]) {
    const password = randomBytes(15).toString('base64url');
    const hash = await hashPassword(password);
    store.db.prepare('INSERT INTO users(username,name,password_hash,role) VALUES (?,?,?,?)').run(username,name,hash,role);
    accounts.push({username,password,role});
  }
  for (const [title,author,copies] of [
    ['Security Engineering','Ross Anderson',3], ['Clean Code','Robert C. Martin',2],
    ['The Pragmatic Programmer','David Thomas & Andrew Hunt',2],
    ['Designing Data-Intensive Applications','Martin Kleppmann',2],
    ['Software Engineering','Ian Sommerville',3], ['Threat Modeling','Adam Shostack',1]
  ]) store.db.prepare('INSERT INTO books(title,author,copies) VALUES (?,?,?)').run(title,author,copies);
  store.audit(null,'initial_setup','demo accounts and catalogue');
  fs.writeFileSync(path.join(dataDir,'demo-accounts.txt'),
    'Local demonstration accounts. Keep this file private.\nChange passwords after first login.\n\n'+accounts.map(a=>`${a.role}: ${a.username}\nPassword: ${a.password}\n`).join('\n'),{mode:0o600});
  return accounts;
}
module.exports = { openStore, seed, hashPassword, verifyPassword, digest };
