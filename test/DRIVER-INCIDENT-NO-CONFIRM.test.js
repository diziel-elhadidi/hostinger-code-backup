'use strict';
// ============================================================================
// test/DRIVER-INCIDENT-NO-CONFIRM.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد على /driver/: «أرسل البلاغ» بيقفل المودال بلا أي تأكيد ولا سجل بلاغات — فمش باين إن
//   البلاغ وصل ولا مين استلمه. الحارس: بعد الإرسال فيه **تأكيد ثابت** برقم البلاغ ووقته، وفيه
//   صندوق «بلاغاتي» بيعرض البلاغ المفتوح وآخر المقفولة من `GET driver/sos` (مصدر السيرفر نفسه).
//   التشغيل: node test/DRIVER-INCIDENT-NO-CONFIRM.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-SOS-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية', stage_events_active: false };
const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1', username: 'qa.drv' }, every: 20 };
const SOS_LOG = { open: { code: 'SOS-OPEN-1', status: 'open', status_ar: 'مفتوح', handled_by: 'م. عمليات · operations', device_at: '2027-01-02T09:00:00Z' },
  history: [{ code: 'SOS-CLOSED-1', status: 'closed', status_ar: 'مقفول', closed_at: '2027-01-01T10:30:00Z' }], every: 60 };

async function boot() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = [];
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    calls.push({ m, url, body });
    if (m === 'POST' && /\/api\/driver\/sos/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, code: 'SOS-NEW-9' }), text: async () => '{}' };
    let j = {};
    if (/\/api\/driver\/sos/.test(url)) j = SOS_LOG;
    else if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = HOME;
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 1200));
  return { run, calls };
}
const sosText = (run) => run("(() => { const b = document.querySelector('.drv-sos-log'); return b ? String(b.textContent || '') : ''; })()");

(async () => {
  const a = await boot();
  t('١) صندوق «بلاغاتي» موجود على شاشة السواق', a.run("!!document.querySelector('.drv-sos-log')") === true);
  let txt = sosText(a.run);
  t('٢) بيعرض البلاغ المفتوح بكوده وحالته', /SOS-OPEN-1/.test(txt) && /مفتوح/.test(txt), txt.slice(0, 160));
  t('٣) وبيعرض آخر بلاغ مقفول', /SOS-CLOSED-1/.test(txt), txt.slice(0, 200));

  // الإرسال: نص البلاغ من askText (بنستبدلها)، والموقع بيتجاهل
  a.run("askText = async () => 'عطل في الشاحنة';");
  a.run("drvGeo = async () => null;");
  a.run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /بلّغ عن عطل أو حادث/.test(String(x.textContent || ''))); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 900));
  const post = a.calls.filter((c) => c.m === 'POST' && /\/api\/driver\/sos/.test(c.url));
  t('٤) البلاغ اتبعت للسيرفر', post.length === 1 && /عطل/.test(String(post[0].body && post[0].body.reason)), post.length);
  txt = sosText(a.run);
  t('٥) التأكيد ظاهر على الشاشة برقم البلاغ (مش toast بيطير)', /تم إرسال البلاغ/.test(txt) && /SOS-NEW-9/.test(txt), txt.slice(0, 200));
  a.run("driverApp()");
  await new Promise((r) => setTimeout(r, 800));
  txt = sosText(a.run);
  t('٦) والتأكيد بيفضل بعد إعادة رسم الشاشة', /SOS-NEW-9/.test(txt), txt.slice(0, 200));

  console.log('\nDRIVER-INCIDENT-NO-CONFIRM: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
