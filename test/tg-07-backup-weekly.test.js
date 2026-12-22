'use strict';
// test/tg-07-backup-weekly.test.js — 2026-12-22 · TG-07
//
// العيب: فشل النسخة الليلية بيوصل (probe backup_fresh + monitor/index)، لكن النجاح كان صامت —
// nightly.js بيكتب audit بس. يعني لو النسخ شغال محدش يعرف، ولو وقف من غير فشل مسجّل محدش يعرف برضه.
// الإصلاح: ops/backupweekly.js — رسالة نجاح واحدة كل ٧ أيام، مربوطة بنجاح النسخة.
//
// بيفشل على الكود القديم (مفيش الموديول ولا النداء في nightly.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

let B = null;
try { B = require(path.join(ROOT, 'ops', 'backupweekly')); } catch (e) { B = null; }
ok(!!B && typeof B.maybeSend === 'function', 'فيه رسالة نجاح أسبوعية: ops/backupweekly.js');
if (!B) { console.log('\nFAILED: مفيش backupweekly.js'); process.exit(1); }

function mkD(lastOk, successAt, settings) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE backup_auto (id INTEGER PRIMARY KEY, last_ok INTEGER, last_day TEXT, last_success_at TEXT, last_note TEXT)');
  db.prepare('INSERT INTO backup_auto VALUES(1,?,?,?,?)').run(lastOk, (successAt || '').slice(0, 10), successAt || null, 'dz-2026-12-22-1200.dzbk');
  const S = Object.assign({}, settings || {});
  return { db, getSettings: () => S, setSetting: (k, v) => { S[k] = v; }, _settings: S };
}

(async function main() {
  const now = Date.parse('2026-12-22T06:00:00Z');
  const okSent = { sent: true, via: 'telegram' };
  const sent = [];
  const send = async (o) => { sent.push(o); return okSent; };

  // ١) نسخة فشلت = مفيش رسالة نجاح
  let r = await B.maybeSend({ D: mkD(0, null), now, send, result: { ok: false } });
  ok(r.sent === false && r.reason === 'failed' && sent.length === 0, 'نسخة فاشلة = مفيش رسالة نجاح', JSON.stringify(r));

  // ٢) أول مرة = رسالة واحدة
  const d1 = mkD(1, '2026-12-22T00:00:00Z');
  r = await B.maybeSend({ D: d1, now, send });
  ok(r.sent === true && sent.length === 1, 'أول نسخة ناجحة: رسالة', JSON.stringify(r));
  ok(/آخر نسخة ناجحة/.test(sent[0].body) && /dz-2026-12-22-1200/.test(sent[0].body), 'الرسالة فيها اسم آخر نسخة', String(sent[0].body).split('\n')[1]);
  ok(typeof d1._settings.backup_weekly_notified === 'string', 'تاريخ الرسالة اتسجل في الإعدادات', d1._settings.backup_weekly_notified);
  ok(sent[0].key === 'backup:weekly', 'مفتاح التنبيه backup:weekly');

  // ٣) بعد يومين = مفيش رسالة
  const d2 = mkD(1, '2026-12-22T00:00:00Z', { backup_weekly_notified: '2026-12-20T06:00:00Z' });
  r = await B.maybeSend({ D: d2, now, send });
  ok(r.sent === false && r.reason === 'recent' && sent.length === 1, 'بعد يومين: مفيش رسالة', JSON.stringify(r));

  // ٤) بعد ٨ أيام = رسالة
  const d3 = mkD(1, '2026-12-22T00:00:00Z', { backup_weekly_notified: '2026-12-14T06:00:00Z' });
  r = await B.maybeSend({ D: d3, now, send });
  ok(r.sent === true && sent.length === 2, 'بعد ٨ أيام: رسالة', JSON.stringify(r));

  // ٥) النداء مربوط بنجاح النسخة في nightly
  const nl = read('nightly.js');
  ok(/require\('\.\/ops\/backupweekly'\)\.maybeSend\(/.test(nl), 'nightly.js بينادي الرسالة بعد النسخة');
  ok(/result: _o/.test(nl), 'النداء بياخد نتيجة النسخة (نجاح/فشل)');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
