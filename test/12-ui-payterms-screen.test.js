'use strict';
// test/12-ui-payterms-screen.test.js — MATCH-PAY-TERMS-SCREEN-1230 (٣٠ ديسمبر ٢٠٢٦)
// الشاشة «شروط الدفع المطابقة»: كانت الميزة مبنية على السيرفر (paytermsmatch.js) ومفيش ليها شاشة خالص.
// التيست بيقيس حاجتين: (١) الشاشة موجودة ومربوطة ومفيش نص عربي من غير مفتاح في الكتالوج.
// (٢) الراوت نفسه على قاعدة حقيقية (node:sqlite): المطابقة بترجع ترتيب بسبب، والتسجيل بيكتب صف،
//     والصلاحية بتمنع اللي مش من حقه — ولو الحارس اتشال التيست بيفشل.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

// ---------- ١) الشاشة في public/app.js ----------
const i = SRC.indexOf('async function pagePayTermsMatch(');
const j = SRC.indexOf('\n}', i);
const FN = i > 0 ? SRC.slice(i, j + 2) : '';
ok('دالة الشاشة موجودة', !!FN);
ok('الشاشة بتقرا قاموس الشروط من السيرفر', /api\('payterms\/terms'\)/.test(FN));
ok('الشاشة بتنادي راوت المطابقة', /api\('payterms\/match'/.test(FN));
ok('الشاشة بتقرا سجل المطابقة لعرض', /api\('payterms\/history\/'/.test(FN));
ok('التسجيل اختياري من الشاشة (save)', /save: !!keep\.checked/.test(FN));
ok('الشاشة بتحذّر لما مفيش ناقلين بشروط', /مفيش ناقلين بيسجلوا شروط/.test(FN));
ok('كل ناقل بيظهر بسببه مش بدرجة بس', /x\.reasons/.test(FN));
ok('مفيش نداء كتابة على قواعد الفلوس من الشاشة', !/api\('(ledger|invoices|payments)/.test(FN));

// الربط بالقايمة والصلاحية
ok('التاب في قايمة السايدبار', /NAV\.push\(\['payterms', 'شروط الدفع المطابقة'\]\)/.test(SRC));
ok('التاب في مجموعة «المبيعات والعملاء»', /'client-plans', 'ctrtpl', 'payterms'\]\]/.test(SRC));
ok('الراوت بيترسم من الراوتر', /k === 'payterms'\) await pagePayTermsMatch\(main\)/.test(SRC));
ok('الصلاحية من نفس أدوار المطابقة على السيرفر', /k === 'payterms' \? \['operations', 'ops_mgr', 'admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'\]\.includes\(m\.user\.role\)/.test(SRC));

// كل نص عربي في الشاشة ليه مفتاح في الكتالوج + ترجمة إنجليزية
const AR = CAT.entries ? Object.values(CAT.entries).map((v) => v.ar) : [];
const LITS = (FN.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
const missing = LITS.filter((x) => AR.indexOf(x) === -1);
ok('كل نص عربي في الشاشة موجود في الكتالوج', missing.length === 0, missing);
const noEn = LITS.filter((x) => ENJS.indexOf('"' + x.replace(/"/g, '\\"') + '"') === -1);
ok('كل نص عربي في الشاشة ليه ترجمة إنجليزية', noEn.length === 0, noEn);

// ---------- ٢) الراوت على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (mod, exports) => { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => ({}) });
const P = require('../paytermsmatch');

mem.exec(`CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT, pay_terms TEXT, pay_method TEXT, credit_days INTEGER)`);
mem.exec(`CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, credit_days INTEGER, supplier_class TEXT, is_archived INTEGER, status TEXT)`);
mem.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, broker TEXT, spay_defer_at TEXT)`);
mem.exec(`INSERT INTO offers VALUES ('OF-1','CL-1','آجل 30','تحويل بنكي',30)`);
mem.exec(`INSERT INTO parties VALUES ('SP-1','ناقل صبره مساوي للأجل',30,NULL,0,'نشط'),('SP-2','ناقل صبره ١٠ يوم بس',10,NULL,0,'نشط')`);
mem.exec(`INSERT INTO operations VALUES ('OP-1','SP-2',NULL)`);

let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: {}, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  const out = await P.route(R({ p: ['payterms', 'terms'], method: 'GET' }));
  ok('قاموس الشروط بيرجع عربي وإنجليزي', last().body.terms.length > 0 && last().body.terms.every((t) => t.ar && t.en && t.code), last().body.terms[0]);

  const m = await P.route(R({ p: ['payterms', 'match'], method: 'POST', readBody: async () => ({ offer: 'of-1' }) }));
  ok('المطابقة بترجع شروط العميل (آجل ٣٠ يوم)', last().body.client_term.code === 'NET' && last().body.client_term.days === 30, last().body.client_term);
  ok('المطابقة بترجع ترتيب الناقلين بدرجة وحكم وسبب', last().body.candidates.length === 2 && last().body.candidates.every((c) => typeof c.score === 'number' && c.verdict && Array.isArray(c.reasons)), last().body.candidates);
  ok('الناقل اللي صبره أقل من أجّل العميل = محتاج موافقة بسبب DAYS مع الفرق', last().body.candidates.some((c) => c.code === 'SP-2' && c.verdict === 'NEEDS_APPROVAL' && c.reasons.some((r) => r.code === 'DAYS' && r.values.gap === 20 && r.ar && r.en)), last().body.candidates.map((c) => [c.code, c.verdict]));
  ok('المطابق بيطلع الأول واللي صبره أقل بعده', last().body.candidates[0].code === 'SP-1' && last().body.candidates[0].verdict === 'OK', last().body.candidates.map((c) => c.code));
  ok('المطابقة العادية مبتكتبش صف', mem.prepare('SELECT COUNT(*) n FROM pay_term_matches').get().n === 0);

  AUDITS = [];
  const sv = await P.route(R({ p: ['payterms', 'match'], method: 'POST', readBody: async () => ({ offer: 'OF-1', save: true }) }));
  const saved = mem.prepare('SELECT offer, carrier, verdict, reasons, by FROM pay_term_matches ORDER BY id').all();
  ok('التسجيل بيكتب أعلى ٥ ناقلين في الجدول', saved.length === 2 && saved[0].offer === 'OF-1', saved);
  ok('السبب متخزن مع الصف (مش درجة بس)', saved.every((r) => { try { return Array.isArray(JSON.parse(r.reasons)); } catch (e) { return false; } }), saved.map((r) => r.reasons));
  ok('التسجيل بيتسجل في التدقيق', AUDITS.some((a) => a.a === 'payterms_match' && a.c === 'OF-1'), AUDITS);

  const h = await P.route(R({ p: ['payterms', 'history', 'of-1'], method: 'GET' }));
  ok('سجل المطابقة بيرجع الصفوف المكتوبة', last().body.rows.length === 2 && last().body.offer === 'OF-1', last().body);

  let e = null; try { await P.route(R({ p: ['payterms', 'match'], method: 'POST', u: { role: 'driver', username: 'd1' }, readBody: async () => ({ offer: 'OF-1' }) })); } catch (x) { e = x; }
  ok('السواق ممنوع من المطابقة (forbid)', e && e.kind === 'forbid', e && e.message);

  e = null; try { await P.route(R({ p: ['payterms', 'match'], method: 'POST', u: null, readBody: async () => ({ offer: 'OF-1' }) })); } catch (x) { e = x; }
  ok('من غير تسجيل دخول ممنوع', e && e.kind === 'forbid', e && e.message);

  e = null; try { await P.route(R({ p: ['payterms', 'match'], method: 'POST', readBody: async () => ({ offer: 'OF-404' }) })); } catch (x) { e = x; }
  ok('عرض مش موجود = nf', e && e.kind === 'nf', e && e.message);

  e = null; try { await P.route(R({ p: ['payterms', 'match'], method: 'POST', readBody: async () => ({}) })); } catch (x) { e = x; }
  ok('من غير كود عرض = bad', e && e.kind === 'bad', e && e.message);

  const other = await P.route(R({ p: ['pallets', 'balance'], method: 'GET' }));
  ok('راوت تاني مش بيتخطف', other === false);

  console.log('\n12-ui-payterms-screen: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
