#!/usr/bin/env node
'use strict';
// scripts/truck-trailer-pairing.js — تقرير ربط المقطورات (قراءة فقط، صفر كتابة)
// الاستخدام: node scripts/truck-trailer-pairing.js --db /path/to/app.db --out /tmp/pairing.csv
//   بيقرا القاطرات اللي نوعها تريلا/جرار ومفيهاش مقطورة مربوطة، وبيقسّمهم:
//     • ليها مقطورة مسجّلة في الجدول بس مش مربوطة (مرشّحين للربط)
//     • مالهاش مقطورة خالص
//   وبيطلّع قايمة اقتراحات (قاطرة ← مقطورة) بمطابقة المورد/المالك أولًا وبعدها اللوحة.
//   السكربت **ما بيكتبش في القاعدة** — قراءة بس.
const fs = require('node:fs');
const path = require('node:path');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; }
const DB = arg('db'); const OUT = arg('out', '/tmp/truck-trailer-pairing.csv');
if (!DB || !fs.existsSync(DB)) { console.error('لازم --db لملف قاعدة موجود'); process.exit(2); }

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(DB, { readOnly: true });
const all = (sql, ...p) => { try { return db.prepare(sql).all(...p); } catch (e) { return []; } };

const NEEDS = ['تريلا', 'ترلة', 'جرار'];
const norm = (v) => String(v == null ? '' : v).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

const trucks = all('SELECT code, head_plate, type, trailer, supplier, owner, status, is_archived FROM trucks');
const trailers = all('SELECT code, plate, type, supplier, owner, status FROM trailers');
const linked = new Set(trucks.map((t) => String(t.trailer || '').trim()).filter(Boolean));

const need = trucks.filter((t) => NEEDS.map(norm).includes(norm(t.type)) && !String(t.trailer || '').trim() && !Number(t.is_archived || 0));
const free = trailers.filter((r) => !linked.has(String(r.code || '').trim()));

const withTrailerAvailable = [];
const withoutAny = [];
for (const t of need) {
  const cand = free.filter((r) => (t.supplier && r.supplier && String(t.supplier) === String(r.supplier)) || (t.owner && r.owner && String(t.owner) === String(r.owner)));
  if (cand.length) withTrailerAvailable.push({ truck: t, cand }); else withoutAny.push(t);
}

const lines = [];
lines.push('ملخص');
lines.push('قاطرات محتاجة مقطورة (تريلا/جرار بلا ربط),' + need.length);
lines.push('منها ليها مقطورة مسجّلة غير مربوطة (بنفس المورد/المالك),' + withTrailerAvailable.length);
lines.push('ومنها مالهاش مقطورة خالص,,' + withoutAny.length);
lines.push('');
lines.push('قاطرة,اللوحة,النوع,المورد,المالك,مقطورة مقترحة,لوحة المقطورة,نوع المقطورة,سبب الاقتراح');
for (const x of withTrailerAvailable) {
  for (const c of x.cand.slice(0, 3)) {
    lines.push([x.truck.code, x.truck.head_plate || '', x.truck.type || '', x.truck.supplier || '', x.truck.owner || '', c.code, c.plate || '', c.type || '', 'نفس المورد/المالك'].map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','));
  }
}
lines.push('');
lines.push('قاطرة بلا أي مقطورة مسجّلة,اللوحة,النوع,المورد,المالك');
for (const t of withoutAny) lines.push([t.code, t.head_plate || '', t.type || '', t.supplier || '', t.owner || ''].map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','));
lines.push('');
lines.push('مقطورات غير مربوطة بأي قاطرة,' + free.length);
for (const r of free) lines.push(['', r.code, r.plate || '', r.type || '', r.supplier || '', r.owner || ''].map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','));

fs.writeFileSync(OUT, '\uFEFF' + lines.join('\r\n'), 'utf8');
console.log('NEED=' + need.length + ' WITH_AVAILABLE=' + withTrailerAvailable.length + ' WITHOUT_ANY=' + withoutAny.length + ' FREE_TRAILERS=' + free.length);
console.log('OUT=' + OUT);
