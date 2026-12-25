#!/usr/bin/env node
'use strict';
/* فحص حي لنصوص المستندات المخزّنة في الداتابيز — CONTRACT-NO-CAP-WORD على البيانات، مش على الملفات.
   الاستخدام: node tools/live-no-cap.js <path-to-app.db>
   قراءة فقط (readOnly). exit 1 = فيه صيغة حد للمسؤولية مخزّنة، والرسالة فيها الإعداد والعبارة.
   بيغطي: كل إعداد نص مستند (waybill_terms · waybill_terms_en · أي مفتاح فيه terms/text/policy/contract)
   وأي قيمة فيها نص البوليصة حتى لو مفتاحها مش متوقع. */
const { DatabaseSync } = require('node:sqlite');
const dbPath = process.argv[2];
if (!dbPath) { console.error('usage: live-no-cap.js <app.db>'); process.exit(2); }
const AR_CAP = ['لا تتجاوز مسؤولية', 'سقف المسؤولية', 'ثلث قيمة', 'عمولة الوساطة'];
const EN_CAP = ['liability cap', 'brokerage commission', 'declared value'];
const DECL = ['القيمة المعلنة في البوليصة', 'declared value in the bill of lading'];
const KEY_RE = /(terms|text|policy|contract|conditions|clause)/i;
const MARK = ['ديزل وسيط شحن', 'المسؤولية عن البضاعة', 'Liability for the cargo'];

let db;
try { db = new DatabaseSync(dbPath, { readOnly: true }); }
catch (e) { console.error('LIVE_DB_OPEN_FAIL ' + dbPath + ' — ' + e.message); process.exit(2); }
let rows = [];
try { rows = db.prepare('SELECT k, v FROM settings').all(); }
catch (e) { console.error('LIVE_DB_READ_FAIL ' + e.message); process.exit(2); }
const hits = [];
for (const r of rows) {
  const k = String(r.k || ''), raw = String(r.v == null ? '' : r.v);
  let val = raw;
  try { const j = JSON.parse(raw); if (typeof j === 'string') val = j; } catch (e) {}
  const isDoc = KEY_RE.test(k) || MARK.some((m) => val.includes(m));
  if (!isDoc || !val.trim()) continue;
  for (const ph of AR_CAP.concat(EN_CAP, DECL)) if (val.includes(ph)) hits.push({ k, ph, len: val.length });
}
if (hits.length) {
  console.log('LIVE-NO-CAP — ' + hits.length + ' صيغة حد مخزّنة في ' + dbPath + ':');
  for (const h of hits) console.log('  settings.' + h.k + ' (طول ' + h.len + '): «' + h.ph + '»');
  console.log('LIVE_NO_CAP_FAIL');
  process.exit(1);
}
console.log('LIVE_NO_CAP_OK — ' + rows.length + ' إعداد مقروء، مفيش صيغة حد في أي نص مستند');
