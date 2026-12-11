'use strict';
// ============================================================================
// VERIFY-REAL-CHAIN — هل فيه سلسلة حقيقية واحدة كاملة؟  طرف → نقلة → بوليصة → قيد
//   تشغيل: node test/verify-real-chain.js [مسار app.db]     (الافتراضي DATA_DIR/app.db أو ./data/app.db)
//   قراءة بس: القاعدة بتتفتح readOnly، ومفيش require لـdb.js عشان ده بيرحّل ويكتب.
//   الخروج: 0 = REAL CHAIN: ok · 1 = REAL CHAIN: missing · 2 = ما قدرش يقرا
//   بيطبع أكواد وأعداد بس — مفيش أسماء ولا أرقام موبايل.
// ============================================================================
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const file = process.argv[2] || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'app.db');

function main() {
  if (!fs.existsSync(file)) throw new Error('الملف مش موجود: ' + file);
  const db = new DatabaseSync(file, { readOnly: true });
  const cols = (t) => new Set(db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
  // جدول من غير عمود is_test = ما نقدرش نقول إن صفوفه حقيقية
  for (const t of ['parties', 'offers', 'operations', 'bols', 'ledger']) if (!cols(t).has('is_test')) throw new Error('الجدول ' + t + ' من غير عمود is_test');
  // CAST: العمود في بعض الجداول نصي ('0.0' / '1.0')، والمقارنة المباشرة برقم بتغلط
  const live = (t, a) => `CAST(COALESCE(${a}.is_test,0) AS REAL)=0` + (cols(t).has('is_archived') ? ` AND COALESCE(${a}.is_archived,0)=0` : '');

  // كل خطوة بتتبني على اللي قبلها، عشان نعرف السلسلة واقفة فين
  const party = `parties p WHERE ${live('parties', 'p')}`;
  // نفس قاعدة compute.js: العميل من العرض، والمورد من لقطة النقلة أو من صاحب الشاحنة
  const op = `parties p
    JOIN operations o ON ${live('operations', 'o')} AND COALESCE(o.status,'')<>'ملغاة' AND COALESCE(o.approval,'') IN ('','معتمد')
    JOIN offers f ON f.code=o.offer AND ${live('offers', 'f')}
    LEFT JOIN trucks t ON t.code=o.truck
    WHERE ${live('parties', 'p')} AND (p.code=f.client OR p.code=COALESCE(NULLIF(o.supplier_snap,''), t.supplier))`;
  const bol = op.replace(' WHERE ', ` JOIN bols b ON b.op_code=o.code AND ${live('bols', 'b')} AND b.status='valid' WHERE `);
  const led = bol.replace(' WHERE ', ` JOIN ledger l ON l.operation=o.code AND l.party=p.code AND ${live('ledger', 'l')} AND COALESCE(l.void,'')<>'نعم' AND COALESCE(l.review,'') NOT IN ('بانتظار الاعتماد','مرفوض') WHERE `);

  const count = (key, from) => db.prepare(`SELECT COUNT(DISTINCT ${key}) AS n FROM ${from}`).get().n;
  const steps = [['طرف حقيقي', count('p.code', party)], ['نقلة حقيقية عليه', count('o.code', op)],
    ['بوليصة سارية للنقلة', count('o.code', bol)], ['قيد ليدجر على النقلة والطرف', count('o.code', led)]];
  for (const [name, n] of steps) console.log(name + ': ' + n);

  const hit = db.prepare(`SELECT p.code AS party, o.code AS op, b.bol_no AS bol, l.code AS entry FROM ${led} ORDER BY o.code LIMIT 1`).get();
  db.close();
  if (!hit) { console.log('واقفة عند: ' + steps.find((s) => !s[1])[0]); console.log('REAL CHAIN: missing'); return 1; }
  console.log([hit.party, hit.op, hit.bol, hit.entry].join(' → '));
  console.log('REAL CHAIN: ok');
  return 0;
}

try { process.exitCode = main(); } catch (e) { console.error('ما قدرتش أقرا القاعدة: ' + e.message); process.exitCode = 2; }
