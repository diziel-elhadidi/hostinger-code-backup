'use strict';
// ============================================================================
// test/def-061-owner-nid-form.test.js — DEF-061 (تابع، ٣١ ديسمبر ٢٠٢٦)
//   العيب: «مالك فرد» بيرفض من غير رقم قومي ١٤ رقم (NID_REQUIRED 422) — وخانة الرقم القومي
//   كانت مخفية في قسم «المزيد» في فورم الطرف ومش متعلَّم عليها إجباري، فالمستخدم بياخد ٤٢٢
//   بعد ما يملا الفورم كله.
//   الفحص: (١) الحقل موجود في ميتا parties وظاهر (مش في «المزيد»)  (٢) الحارس اللي الفورم بينادي
//   عليه فعلًا (partyNaturalPersonErr) بيمنع مالك فرد من غير رقم وبيقبل بالـ١٤ رقم.
//   التشغيل: node test/def-061-owner-nid-form.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const M = require('../meta');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

// ١) الميتا: الحقل موجود وظاهر
const pf = (M.entities.parties.fields || []).find((f) => f.k === 'national_id');
ok(!!pf, '١) حقل national_id موجود في فورم الطرف', pf ? pf.l : 'مفيش حقل');
ok(!!pf && pf.group !== 'more', '٢) الحقل ظاهر في الفورم (مش مخفي في «المزيد»)', pf && String(pf.group));
ok(!!pf && /إجباري/.test(String(pf.hint || '')), '٣) الشرح بيقول إنه إجباري للشخص الطبيعي', pf && String(pf.hint).slice(0, 60));

// ٢) الحارس الحقيقي اللي الفورم بينادي عليه
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://dashboard.diziel.app/#/parties', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const guard = (o) => vm.runInContext('partyNaturalPersonErr(' + JSON.stringify(o) + ')', ctx);

const e1 = guard({ type: 'مالك فرد' });
ok(/الرقم القومي/.test(e1), '٤) «مالك فرد» من غير رقم قومي ⇒ الفورم بيمنع ويقول السبب', e1);
ok(guard({ type: 'مالك فرد', national_id: '2950101123456' }).length > 0, '٥) ١٣ رقم ⇒ مرفوض', guard({ type: 'مالك فرد', national_id: '2950101123456' }));
ok(guard({ type: 'مالك فرد', national_id: '29501011234567' }) === '', '٦) ١٤ رقم ⇒ بيعدي', guard({ type: 'مالك فرد', national_id: '29501011234567' }));
ok(guard({ type: 'مالك فرد', national_id: '٢٩٥٠١٠١١٢٣٤٥٦٧' }) === '', '٧) أرقام عربية (٢٩٥...) بتتحسب صح', guard({ type: 'مالك فرد', national_id: '٢٩٥٠١٠١١٢٣٤٥٦٧' }));
ok(guard({ type: 'عميل مباشر', client_class: 'فرد' }).length > 0, '٨) العميل «فرد» من غير رقم قومي ⇒ مرفوض', guard({ type: 'عميل مباشر', client_class: 'فرد' }));
ok(guard({ type: 'عميل مباشر', client_class: 'شركة' }) === '', '٩) العميل «شركة» مش محتاج رقم قومي', guard({ type: 'عميل مباشر', client_class: 'شركة' }));
ok(guard({ type: 'مورد', supplier_class: 'عام' }) === '', '١٠) المورد مش محتاج رقم قومي (السجل التجاري)', guard({ type: 'مورد', supplier_class: 'عام' }));

// ٣) الفورم فعلًا بينادي الحارس قبل الإرسال
ok(/if \(key === 'parties'\) \{ const pe = partyNaturalPersonErr\(body\)/.test(SRC), '١١) فورم الطرف بينادي الحارس قبل أي POST', '');

console.log('\nDEF-061-NID: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
