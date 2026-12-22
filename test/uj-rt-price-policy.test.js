'use strict';
// ============================================================================
// بنود إدارة الأسعار لكل خط — UJ-RT-4 · UJ-RT-5 · UJ-RT-6 · UJ-RT-8
//   node test/uj-rt-price-policy.test.js
// بيشتغل من غير سيرفر ومن غير قاعدة حقيقية: مجلد بيانات مؤقت + بديل للحارس.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-rt-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const PP = require(path.join(ROOT, 'pricepolicy'));
const SQ = require(path.join(ROOT, 'salesquotes'));

const now = D.now();
const user = { username: 'owner_test', role: 'admin', name: 'اختبار' };
function party(code, tier) {
  try { D.db.prepare('INSERT INTO parties(code,name,type,tier,status,created_at) VALUES(?,?,?,?,?,?)').run(code, 'عميل ' + code, 'عميل', tier || null, 'نشط', now); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
  return code;
}
party('C-KEY', 'كبار');
party('C-2', null);
// قايمة أسعار بسيطة عشان المرجع يتحسب (في قاعدة فاضية مفيش قوايم)
try {
  D.db.exec('CREATE TABLE IF NOT EXISTS price_lists (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, company TEXT, list_date TEXT, origin TEXT, currency TEXT, pricing_basis TEXT, source_doc TEXT, source_sheet TEXT, import_batch TEXT, superseded_by TEXT, created_at TEXT, type TEXT, fuel_indexed INTEGER DEFAULT 1)');
  D.db.exec('CREATE TABLE IF NOT EXISTS price_list_items (id INTEGER PRIMARY KEY AUTOINCREMENT, list_id INTEGER, price REAL, currency TEXT, unit TEXT, destination TEXT, origin TEXT, size_condition TEXT)');
  const lr = D.db.prepare("INSERT INTO price_lists(code,name,type,origin,currency) VALUES('PL-T','قايمة اختبار','cost','القاهرة','EGP')").run();
  // TEST-EDIT-CITES-DECISION (221739224 بند ٤): مفيش قرار — التيست بيقيس سكيما قديمة من عنده.
  // الأعمدة الإجبارية جاية من DDL في db.js (موجودة من f18b6d55)، والفحص بقى يكتبها.
  // سكيما برود بتفرض source_seq و dedupe_key و destination مش NULL، ومفيش عمود origin.
  // التيست كان بيكتب سكيما مصغّرة بتاعته، فالإدخال كان بيرمي NOT NULL ويسيب المرجع null.
  D.db.prepare('INSERT INTO price_list_items(list_id,source_seq,destination,price,currency,unit,dedupe_key) VALUES(?,?,?,?,?,?,?)').run(lr.lastInsertRowid, 1, 'الإسكندرية', 12000, 'EGP', 'trip', 'PL-T-1');
} catch (e) { console.log('seed list failed: ' + e.message); }

// ---------- UJ-RT-4: حد أدنى للسعر ----------
const f = PP.upsertFloor({ to_place: 'الإسكندرية', from_place: 'القاهرة', truck: 'تريلا', currency: 'EGP', min_price: 9000, unit: 'للنقلة', note: 'اختبار' }, user);
ok(f && f.created === true, 'UJ-RT-4 · الحد الأدنى اتسجّل كصف جديد', JSON.stringify(f));
const mn = PP.minFor({ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP' });
ok(mn && mn.min_price === 9000, 'UJ-RT-4 · الحد الأدنى بيرجع للخط المطابق', mn && mn.min_price);
let g = PP.gate({ quote: 'SQ-T1', line: 1, price: 8000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 });
ok(g.ok === false && g.code === 'BELOW_MIN', 'UJ-RT-4 · البيع تحت الحد الأدنى مرفوض', g.code);
g = PP.gate({ quote: 'SQ-T1', line: 1, price: 9000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 9000 });
ok(g.ok === true, 'UJ-RT-4 · عند الحد الأدنى بالظبط بيعدي', g.code);
// الأخص يغلب الأعم: صف بنفس العربية أغلى
PP.upsertFloor({ to_place: 'الإسكندرية', from_place: 'القاهرة', truck: 'تريلا', currency: 'EGP', min_price: 9500 }, user);
const mn2 = PP.minFor({ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP' });
ok(mn2 && mn2.min_price === 9500, 'UJ-RT-4 · الصف الأحدث لنفس الخط بيحل محل القديم (مفيش تعارض صامت)', mn2 && mn2.min_price);

// ---------- UJ-RT-5: موافقة على البيع تحت المرجع ----------
g = PP.gate({ quote: 'SQ-T2', line: 2, price: 10000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 });
ok(g.ok === false && g.code === 'BELOW_REF', 'UJ-RT-5 · البيع تحت المرجع من غير موافقة = مرفوض', g.code);
const ap = PP.approve('SQ-T2', 2, user, 'خصم عميل قديم', { price: 10000, reference: 12000, client: 'C-2' });
ok(ap && ap.id > 0 && ap.by === 'owner_test', 'UJ-RT-5 · الموافقة اتسجلت باسم صاحبها ووقته', JSON.stringify(ap));
g = PP.gate({ quote: 'SQ-T2', line: 2, price: 10000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 });
ok(g.ok === true && g.code === 'BELOW_REF_APPROVED', 'UJ-RT-5 · نفس السعر بعد الموافقة بيعدي', g.code);
g = PP.gate({ quote: 'SQ-T2', line: 2, price: 9800, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 });
ok(g.ok === false && g.code === 'BELOW_REF', 'UJ-RT-5 · سعر تاني على نفس السطر محتاج موافقة تانية (الموافقة مش مفتوحة)', g.code);
PP.revoke(ap.id, user, 'اختبار');
g = PP.gate({ quote: 'SQ-T2', line: 2, price: 10000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', reference: 12000 });
ok(g.ok === false, 'UJ-RT-5 · الموافقة الملغية مابتعملش', g.code);

// ---------- UJ-RT-8: سعر خاص لكل عميل ----------
PP.upsertClientPrice({ client: 'C-KEY', to_place: 'الإسكندرية', from_place: 'القاهرة', price: 11000, unit: 'للنقلة' }, user);
const sp = PP.specialFor('C-KEY', { from: 'القاهرة', to: 'الإسكندرية' });
ok(sp && sp.price === 11000, 'UJ-RT-8 · السعر الخاص اتسجل للعميل', sp && sp.price);
g = PP.gate({ quote: 'SQ-T3', line: 1, price: 10500, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', client: 'C-KEY', reference: 12000 });
ok(g.ok === false && g.reference === 11000, 'UJ-RT-8 · المرجع للعميل بقى سعره الخاص مش سعر القايمة', g.reference);
g = PP.gate({ quote: 'SQ-T3', line: 1, price: 11000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', client: 'C-KEY', reference: 12000 });
ok(g.ok === true && g.code === 'AT_SPECIAL', 'UJ-RT-8 · عند السعر الخاص بالظبط بيعدي', g.code);
g = PP.gate({ quote: 'SQ-T3', line: 1, price: 9000, from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', currency: 'EGP', client: 'C-KEY', reference: 12000 });
ok(g.ok === false && g.code === 'BELOW_MIN', 'UJ-RT-4 · الحد الأدنى بيغلب السعر الخاص (مفيش بيع تحته)', g.code);

// ---------- UJ-RT-6: تقرير انحراف الأسعار ----------
try { D.db.prepare('INSERT INTO price_log(at,side,kind,party,party_name,offer,from_place,to_place,price,per_truck,basis,currency) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(now, 'عميل', 'اتفاق', 'C-2', 'عميل C-2', 'OP-1', 'القاهرة', 'الإسكندرية', 10000, 10000, 'للنقلة', 'EGP'); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
const rep = PP.deviationReport({});
ok(rep && Array.isArray(rep.rows), 'UJ-RT-6 · التقرير بيرجع صفوف', rep && rep.rows.length);
const row = (rep.rows || []).find((x) => x.offer === 'OP-1');
ok(row && row.reference != null && row.deviation != null, 'UJ-RT-6 · السعر الفعلي جنب المرجع وفرق محسوب', row && JSON.stringify({ p: row.price, r: row.reference, d: row.deviation }));
ok(row && ['list', 'client'].includes(row.source), 'UJ-RT-6 · المرجع من قايمة الأسعار أو السعر الخاص', row && row.source);
ok(rep.totals && rep.totals.rows >= 1, 'UJ-RT-6 · إجماليات التقرير محسوبة', JSON.stringify(rep.totals));

// ---------- البوابة في مسار العرض ----------
const sqSrc = fs.readFileSync(path.join(ROOT, 'salesquotes.js'), 'utf8');
ok(/require\('\.\/pricepolicy'\)/.test(sqSrc), 'البوابة موصولة في gateCheck (مسار عروض الأسعار)');
ok(/BELOW_MIN/.test(sqSrc) && /BELOW_REF/.test(sqSrc), 'البلوك بيطلع من gateCheck بالكودين BELOW_MIN و BELOW_REF');
const g2 = SQ.gateCheck({ code: 'SQ-T9', client: 'C-2', lines: [{ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', price: 5000, currency: null }], info: { basis: 'للنقلة' } });
ok(g2 && Array.isArray(g2.blocks) && g2.blocks.some((b) => b.code === 'BELOW_MIN'), 'gateCheck بيمنع سطر تحت الحد الأدنى فعليًا', JSON.stringify((g2.blocks || []).map((b) => b.code)));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
