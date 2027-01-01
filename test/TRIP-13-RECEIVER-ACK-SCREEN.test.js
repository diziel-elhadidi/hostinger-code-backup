'use strict';
// ============================================================================
// test/TRIP-13-RECEIVER-ACK-SCREEN.test.js — ٢ يناير ٢٠٢٧
//   شاشة السواق: «إقرار استلام المستلم» — اسم + توقيع بالرسم، والاتنين إجباريين، والحفظ بيروح
//   `driver/receiver`، وبعد الحفظ الشاشة بتقول «متسجل» ومابتسمحش بالتعديل.
//   التشغيل: node test/TRIP-13-RECEIVER-ACK-SCREEN.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const base = { code: 'OP-RCV-9', status: 'في الطريق', next: 'تم التسليم', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 4, stage_index: 3, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: false,
  can_pod: true, pod: 1, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية',
  stage_events_active: false, recv_name: '', recv_sign: '' };
async function boot(trip) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const posts = [];
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    if (m === 'POST' && /\/api\/driver\/receiver/.test(url)) { posts.push(body); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }), text: async () => '{}' }; }
    let j = {};
    if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = { current: trip, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1' }, every: 20 };
    else if (/\/api\/driver\/sos/.test(url)) j = { open: null, history: [] };
    else if (/\/api\/driver\/link$/.test(url)) j = { link: null };
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 1200));
  return { run, posts, W };
}
const panel = (run) => run("(() => { const p = document.querySelector('.drv-recv') || document.querySelector('.drv-recv-ok'); return p ? String(p.textContent || '') : ''; })()");
const save = (run) => run("(() => { const b = [...document.querySelectorAll('.drv-recv button')].find(x => /حفظ إقرار المستلم/.test(String(x.textContent || ''))); if (!b) return false; b.click(); return true; })()");
const msg = (run) => run("(() => { const p = document.querySelector('.drv-recv'); const m = p && p.querySelector('small.muted:last-of-type'); return m ? String(m.textContent || '') : ''; })()");

(async () => {
  const a = await boot(Object.assign({}, base));
  t('١) بانل «إقرار استلام المستلم» ظاهر على شاشة السواق', /إقرار استلام المستلم/.test(panel(a.run)), panel(a.run).slice(0, 120));
  t('٢) وفيه خانة الاسم ومربع التوقيع وزرار الحفظ', a.run("!!document.querySelector('.drv-recv [data-recv=\"name\"]') && !!document.querySelector('.drv-recv [data-recv=\"pad\"]') && [...document.querySelectorAll('.drv-recv button')].some(b => /حفظ إقرار المستلم/.test(String(b.textContent||'')))") === true);

  // من غير اسم
  t('٣) الحفظ من غير اسم ⇒ رسالة بتطلب الاسم', save(a.run) === true);
  await new Promise((r) => setTimeout(r, 300));
  t('٤) والرسالة بتسمّي «اسم المستلم»', /اسم المستلم/.test(panel(a.run)), panel(a.run).slice(-120));
  t('٥) ومفيش أي إرسال', a.posts.length === 0, a.posts.length);

  // باسم من غير توقيع
  a.run("(() => { const i = document.querySelector('.drv-recv [data-recv=\"name\"]'); i.value = 'أحمد المستلم'; i.dispatchEvent(new Event('input', { bubbles: true })); })()");
  save(a.run);
  await new Promise((r) => setTimeout(r, 300));
  t('٦) من غير رسم التوقيع ⇒ رفض بطلب التوقيع', /توقيع/.test(panel(a.run)) && a.posts.length === 0, { txt: panel(a.run).slice(-120), posts: a.posts.length });

  // بالاسم والتوقيع
  a.run("(() => { const cv = document.querySelector('.drv-recv [data-recv=\"pad\"]'); cv.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo='; try { const c2 = cv.getContext('2d'); if (c2) { c2.beginPath(); c2.moveTo(10,10); c2.lineTo(80,80); c2.stroke(); } } catch (e) {} try { cv.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 })); cv.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); } catch (e) { try { cv.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 })); cv.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); } catch (e2) {} } })()");
  save(a.run);
  await new Promise((r) => setTimeout(r, 500));
  t('٧) الاسم والتوقيع موجودين ⇒ الطلب اتبعت لـdriver/receiver', a.posts.length === 1, a.posts.length);
  t('٨) والـbody فيه الاسم والصورة والكود', !!a.posts[0] && a.posts[0].name === 'أحمد المستلم' && !!a.posts[0].data && a.posts[0].code === 'OP-RCV-9', a.posts[0] && { name: a.posts[0].name, hasData: !!a.posts[0].data, code: a.posts[0].code });

  // الحالة بعد الحفظ: متسجل ومفيش تعديل
  const b = await boot(Object.assign({}, base, { recv_name: 'أحمد المستلم', recv_sign: 'abc.png' }));
  t('٩) بعد الحفظ البانل بيقول «متسجل» ومفيش زرار حفظ', /متسجل/.test(panel(b.run)) && !/حفظ إقرار المستلم/.test(panel(b.run)), panel(b.run).slice(0, 160));
  t('١٠) وبيوضح اسم المستلم', /أحمد المستلم/.test(panel(b.run)), panel(b.run).slice(0, 160));

  console.log('\nTRIP-13-RECEIVER-ACK-SCREEN: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
