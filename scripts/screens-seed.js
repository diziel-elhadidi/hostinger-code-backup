'use strict';
// scripts/screens-seed.js — يزرع جدولي screens و buttons من جرد الأزرار (docs/button-inventory.csv).
// الترقيم ثابت: الشاشات أبجديًا 1..n، والأزرار بترتيب ظهورها في الجرد 1..n جوه الشاشة.
// كل صف في الجرد = زرار مستقل حتى لو متطابق (التكرار بنكشفه، مش بنخفيه).
// إعادة التشغيل مابتغيّرش رقم موجود؛ أي شاشة/زرار جديد بياخد رقم في الآخر.
//   node scripts/screens-seed.js --db=/path/app.db [--csv=...] [--dry]
const fs = require('node:fs');
const path = require('node:path');

function parseCsv(txt) {
  const rows = []; let cur = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n') { cur.push(f); rows.push(cur); cur = []; f = ''; }
    else if (c === '\r') { /* skip */ }
    else f += c;
  }
  if (f.length || cur.length) { cur.push(f); rows.push(cur); }
  const head = (rows.shift() || []).map((h) => h.trim());
  return rows.filter((r) => r.length === head.length).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = r[i]; }); return o; });
}

function ensure(db) {
  db.exec("CREATE TABLE IF NOT EXISTS screens(screen_no INTEGER PRIMARY KEY, screen_name TEXT NOT NULL, file TEXT, created_at TEXT)");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS screens_name_uq ON screens(screen_name)");
  db.exec("CREATE TABLE IF NOT EXISTS buttons(id INTEGER PRIMARY KEY AUTOINCREMENT, screen_no INTEGER NOT NULL, button_no INTEGER NOT NULL, button_label TEXT, button_id TEXT, handler TEXT, gate TEXT, unlabeled INTEGER DEFAULT 0, created_at TEXT)");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS buttons_uq ON buttons(screen_no, button_no)");
}

const K = (l, i, h) => l + '\u0001' + i + '\u0001' + h;

function seed(db, csvPath, dry) {
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  if (!dry) ensure(db);
  const now = new Date().toISOString();
  const names = [...new Set(rows.map((r) => String(r.screen || '').trim()).filter(Boolean))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out = { screens: names.length, added_screens: 0, buttons: 0, added_buttons: 0, unlabeled: 0, added_unlabeled: 0 };
  if (dry) {
    for (const n of names) {
      const list = rows.filter((r) => String(r.screen || '').trim() === n);
      out.buttons += list.length;
      out.unlabeled += list.filter((r) => !String(r.button_label || '').trim()).length;
    }
    return out;
  }
  const have = new Map(db.prepare('SELECT screen_no, screen_name FROM screens').all().map((r) => [r.screen_name, r.screen_no]));
  let maxNo = db.prepare('SELECT COALESCE(MAX(screen_no),0) m FROM screens').get().m;
  const insS = db.prepare('INSERT INTO screens(screen_no, screen_name, file, created_at) VALUES(?,?,?,?)');
  for (const name of names) {
    if (have.has(name)) continue;
    const file = (rows.find((r) => String(r.screen || '').trim() === name) || {}).file || '';
    maxNo += 1;
    insS.run(maxNo, name, String(file).trim(), now);
    have.set(name, maxNo);
    out.added_screens += 1;
  }
  const insB = db.prepare('INSERT INTO buttons(screen_no, button_no, button_label, button_id, handler, gate, unlabeled, created_at) VALUES(?,?,?,?,?,?,?,?)');
  for (const name of names) {
    const no = have.get(name);
    const list = rows.filter((r) => String(r.screen || '').trim() === name);
    const cur = db.prepare("SELECT button_no, COALESCE(button_label,'') l, COALESCE(button_id,'') i, COALESCE(handler,'') h FROM buttons WHERE screen_no=?").all(no);
    const haveCnt = new Map();
    for (const r of cur) { const k = K(r.l, r.i, r.h); haveCnt.set(k, (haveCnt.get(k) || 0) + 1); }
    const passCnt = new Map();
    let next = cur.reduce((m, r) => Math.max(m, r.button_no), 0);
    for (const r of list) {
      const lbl = String(r.button_label || '').trim();
      const bid = String(r.button_id || '').trim();
      const hnd = String(r.handler || '').trim();
      const key = K(lbl, bid, hnd);
      const seen = (passCnt.get(key) || 0) + 1;
      passCnt.set(key, seen);
      if (seen <= (haveCnt.get(key) || 0)) continue;   // موجود أصلاً من تشغيل سابق
      next += 1;
      insB.run(no, next, lbl, bid, hnd, String(r.button_gate || '').trim(), lbl ? 0 : 1, now);
      out.added_buttons += 1;
      if (!lbl) out.added_unlabeled += 1;
    }
  }
  out.buttons = db.prepare('SELECT COUNT(*) c FROM buttons').get().c;
  out.unlabeled = db.prepare('SELECT COUNT(*) c FROM buttons WHERE unlabeled=1').get().c;
  out.screens = db.prepare('SELECT COUNT(*) c FROM screens').get().c;
  return out;
}

module.exports = { seed, parseCsv, ensure };

if (require.main === module) {
  // بيتكلم مع القاعدة مباشرة (node:sqlite) — عشان يشتغل من الريبو من غير حارس البيئة
  const { DatabaseSync } = require('node:sqlite');
  const argv = process.argv.slice(2);
  const dbArg = argv.find((a) => a.startsWith('--db='));
  const csvArg = argv.find((a) => a.startsWith('--csv='));
  const dbPath = dbArg ? dbArg.slice(5) : process.env.DZ_DB;
  if (!dbPath) { console.error('مطلوب --db=/path/app.db'); process.exit(2); }
  const csv = csvArg ? csvArg.slice(6) : path.join(__dirname, '..', 'docs', 'button-inventory.csv');
  const dry = argv.includes('--dry');
  const db = new DatabaseSync(dbPath);
  try { db.exec('PRAGMA busy_timeout=5000'); } catch (e) { /* ignore */ }
  const r = seed(db, csv, dry);
  try { db.close(); } catch (e) { /* ignore */ }
  console.log(JSON.stringify(r, null, 1));
}
