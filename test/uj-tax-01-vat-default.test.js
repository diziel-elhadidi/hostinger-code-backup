'use strict';
// ============================================================================
// test/uj-tax-01-vat-default.test.js — UJ-TAX-01
//   ضريبة المخرجات على فاتورة العميل = ١٤٪ × الإجمالي (الريت + قسط التأمين).
//   القاعدة كانت متعطّلة لأن الفلاج c_vat الفاضي كان بيرجّع صفر، فحارس البوليصة
//   (bol.js vatBaseCheck) كان بيقفل كل نقلة مااتأكدتش من المحاسب.
//   بعد الإصلاح: أي نقلة عليها نولون عميل بتاخد ١٤٪، والإعفاء بقرار صريح «لا».
//   الرقم المرجعي (OP-2026-130048 في برود): ١٢٥٠٠ + ١٢٧٥ تأمين = ١٣٧٧٥ → ١٩٢٨٫٥
//   node test/uj-tax-01-vat-default.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = process.env.DZ_TAX01_DATA || path.join(os.tmpdir(), 'dz-test-tax01');
if (!process.env.DZ_TAX01_DATA) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), ''); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const K = require('../compute');
const M = require('../meta');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const opOf = (code) => { const c = K.computeAll(); return (c.R.operations || []).find((x) => x.code === code); };

ins('parties', { code: 'CL-V1', name: 'مصنع الدلتا', type: 'عميل مباشر', tax_class: 'شركة' });
const base = { client: 'CL-V1', status: 'تم التحميل', calc: M.CALC_LUMP, c_cur: 'جنيه', s_cur: 'جنيه', start_date: '2026-12-21', c_class: 'شركة', c_vat_rate: 0.14 };

// ---- ١) الحالة اللي كانت بتقفل كل النقلات: c_vat فاضي ----
ins('operations', Object.assign({}, base, { code: 'OP-V1', c_rate: 12500, ins_price: 1275, c_vat: null }));
D.bump();
const a = opOf('OP-V1');
ok(a && a.vat_base_amt === 13775, '١أ) وعاء الضريبة = ١٢٥٠٠ + ١٢٧٥ تأمين = ١٣٧٧٥', a && a.vat_base_amt);
ok(a && a.c_vat_amt === 1928.5, '١ب) الضريبة = ١٣٧٧٥ × ١٤٪ = ١٩٢٨٫٥ (نفس المثال الموثّق)', a && a.c_vat_amt);
ok(a && a.c_vat_amt !== 0, '١ج) مش صفر — ده اللي كان بيقفل حارس البوليصة');
ok(a && a.c_vat_amt !== 245, '١د) مش ٢٤٥ (٢٤٥ = ١٤٪ × ١٧٥٠، وده أساس نقلة تانية مش دي)');
ok(!!(a && a._vat), '١هـ) _vat مفتوح من غير تأكيد المحاسب');

// ---- ٢) الإعفاء الصريح «لا» ----
ins('operations', Object.assign({}, base, { code: 'OP-V2', c_rate: 12500, ins_price: 1275, c_vat: 'لا' }));
D.bump();
const b = opOf('OP-V2');
ok(b && b.c_vat_amt === 0, '٢أ) «لا» = إعفاء صريح → الضريبة صفر', b && b.c_vat_amt);
ok(!!(b && b._vat === false), '٢ب) _vat مقفول', b && b._vat);

// ---- ٣) «نعم» زي الأول ----
ins('operations', Object.assign({}, base, { code: 'OP-V3', c_rate: 12500, ins_price: 1275, c_vat: 'نعم' }));
D.bump();
const c3 = opOf('OP-V3');
ok(c3 && c3.c_vat_amt === 1928.5, '٣) «نعم» = نفس الرقم ١٩٢٨٫٥ (السلوك القديم محفوظ)', c3 && c3.c_vat_amt);

// ---- ٤) نقلة من غير نولون عميل: مفيش ضريبة أصلًا ----
ins('operations', Object.assign({}, base, { code: 'OP-V4', c_rate: null, ins_price: null, c_vat: null }));
D.bump();
const d = opOf('OP-V4');
ok(d && d.c_vat_amt === null, '٤) نقلة من غير نولون → الضريبة null مش ١٤٪ على صفر', d && d.c_vat_amt);

// ---- ٥) حارس البوليصة يقبل الرقم ----
const snap = { money: { vat_rate: 0.14, vat: (a ? a.c_vat_amt : null), client_prevat: (a ? a.client_price : null) + 1275, vat_base_mode: 'value' } };
let chk = null;
try { chk = require('../bol').vatBaseCheck(snap, 'OP-V1'); } catch (e) { chk = { error: e.message }; }
ok(chk && chk.ok === true, '٥) bol.js vatBaseCheck يقبل الضريبة المحسوبة (البوليصة مش هتتقفل)', chk);

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
