'use strict';
// test/client-signup-no-duplicate-kind.test.js — CLIENT-SIGNUP-DUPLICATE-KIND-CHOICE (٣١ ديسمبر ٢٠٢٦)
//   العيب: فورم التسجيل كان فيه اختيارين متسألين نفس السؤال («نوع الحساب» و«نوع العميل»).
//   الفحص: بيشغّل فورم التسجيل الحقيقي (showSignup('client')) في jsdom مع رد /api/public الحقيقي
//   (test/_public-api-payload.json — مأخوذ من برود) عشان الشاشة ترسم زي ما المستخدم شايفها،
//   ويعدّ اختيارات التصنيف: واحد بس بيسأل شركة/فرد، ومفيش سؤال مكرر.
//   التشغيل: node test/client-signup-no-duplicate-kind.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const PUB = JSON.parse(fs.readFileSync(path.join(__dirname, '_public-api-payload.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>', { url: 'https://diziel.com/#signup', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const NF = { ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' };
w.fetch = async (u) => /api\/public/.test(String(u)) ? { ok: true, status: 200, headers: { get: () => null }, json: async () => PUB, text: async () => JSON.stringify(PUB) } : NF;
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run('(async () => { await new Promise((r) => setTimeout(r, 150)); })()').catch(() => { });
  const r = run(`(() => { try { S.pub = S.pub || ${JSON.stringify(PUB)}; showSignup('client'); } catch (e) { return { err: String(e && e.message) }; }
    const sels = [...document.querySelectorAll('select')];
    const asksCompanyOrPerson = sels.filter((s) => [...s.options].some((o) => /شركة/.test(o.textContent || '')) && [...s.options].some((o) => /فرد/.test(o.textContent || '')));
    const labels = [...document.querySelectorAll('label')].map((l) => (l.textContent || '').trim());
    return { selects: sels.length, dup: asksCompanyOrPerson.length, labels, opts: sels.map((x) => [...x.options].map((o) => o.textContent.trim())) }; })()`);
  ok(r && !r.err, '١) فورم التسجيل اترسم من غير أخطاء (بـ/api/public الحقيقي)', r && r.err);
  ok(r && r.selects >= 1, '٢) الفورم فيه حقول اختيار (الشاشة مش فاضية)', r && ('selects: ' + r.selects + ' · labels: ' + JSON.stringify((r.labels || []).slice(0, 8))));
  ok(r && r.dup === 1, '٣) اختيار واحد بس بيسأل «شركة أم فرد»', r && ('عدد: ' + r.dup + ' من ' + r.selects));
  // «نوع الحساب» (عميل/مورد/سائق/وكيل) سؤال مختلف عن «صفتك: شركة أم فرد؟» — الممنوع إن الاتنين يسألوا نفس الحاجة
  const kindSels = (r && r.opts ? r.opts : []).filter((o) => o.some((t) => /عميل —|مورد —|سائق —/.test(t)));
  ok(kindSels.length === 1, '٤) سؤال «نوع الحساب» موجود مرة واحدة بس (مش مكرر)', 'عدد: ' + kindSels.length);
  ok(r && (r.labels || []).filter((l) => /شركة أم فرد/.test(l)).length === 1, '٥) سؤال «صفتك: شركة أم فرد؟» مرة واحدة بس', r && JSON.stringify((r.labels || []).filter((l) => /شركة أم فرد/.test(l))));
  console.log('\nCLIENT-SIGNUP-DUPLICATE-KIND-CHOICE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
