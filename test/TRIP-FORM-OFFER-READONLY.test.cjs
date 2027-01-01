'use strict';
// ============================================================================
// test/TRIP-FORM-OFFER-READONLY.test.cjs — ٢ يناير ٢٠٢٧ · تكملة صف ٤١٢٩
//   المسافة ومدة الرحلة على النقلة ممكن تكون متخزنة على **الطلب** بس. القرار (main):
//   تتعرض في الفورم **للقراءة فقط** بعلامة «من الطلب»، و**متبعتش في الحفظ** خالص —
//   لأن حفظ من غير تعديل كان بيكتب قيمة الطلب على النقلة (تغيير رقم مخزّن، ومُدخل تسعير).
//   الفحص بيشغّل **الفورم الحقيقي** في jsdom على رد السيرفر الحقيقي (server.emit) —
//   مش grep على النص.
//   التشغيل: node test/TRIP-FORM-OFFER-READONLY.test.cjs
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const H = require('./_evharness').boot('trip-offer-readonly');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

(async () => {
  H.ins('places', { code: 'PL-002', name: 'المنطقة الصناعية', type: 'مكان' });
  H.ins('places', { code: 'PL-003', name: 'أبو رواش', type: 'مكان' });
  H.ins('parties', { code: 'CL-G1', name: 'عميل الفحص', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('projects', { code: 'PRJ-1', name: 'مشروع الفحص', status: 'نشط', client: 'CL-G1' });
  H.ins('trucks', { code: 'TR-G1', head_plate: 'TST-700', type: 'تريلا ستارة', status: 'نشط', supplier: 'CL-G1' });
  H.ins('offers', { code: 'OF-700', client: 'CL-G1', status: 'تم الاتفاق', approval: 'معتمد',
    from_place: 'المنطقة الصناعية', from_place_id: 'PL-002', to_place: 'أبو رواش', to_place_id: 'PL-003',
    distance_km: 120, project: 'PRJ-1', is_test: 0 });
  H.ins('operations', { code: 'OP-2026-700', offer: 'OF-700', client: 'CL-G1', client_name: 'عميل الفحص', truck: 'TR-G1',
    status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2027-01-01', is_test: 0 });
  H.D.bump();

  const ck = H.sess(H.user('qa.offerro', 'operations'));
  const meta = (await H.call('GET', '/api/meta', { cookie: ck })).json;
  const opRow = (await H.call('GET', '/api/operations/OP-2026-700', { cookie: ck })).json || {};
  const places = (await H.call('GET', '/api/places', { cookie: ck })).json || [];   // الأماكن الحقيقية (النموذج بيتحقق منها)
  ok(!!meta && !!meta.entities, '٠) الميتا الحقيقية وصلت من السيرفر', !!meta);

  // ---- ١) السيرفر بيبعت قيم الطلب بمفاتيح منفصلة، والنقلة نفسها لسه فاضية ----
  ok(opRow.distance_km == null, '١) ★ النقلة نفسها لسه من غير مسافة مخزّنة', opRow.distance_km);
  ok(Number(opRow.offer_distance_km) === 120, '٢) ★ وقيمة الطلب وصلت بمفتاح منفصل (offer_distance_km = 120)', opRow.offer_distance_km);

  // ---- ٢) الفورم الحقيقي في DOM ----
  const html = '<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head>'
    + '<body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
  const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/staff/#/operations/OP-2026-700', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const sent = [];
  w.fetch = async (u, o) => {
    const url = String(u || '');
    const body = (o && o.body) ? String(o.body) : '';
    if (o && o.method && o.method !== 'GET') sent.push({ url, body });
    if (process.env.DZ_DBG) console.log('FETCH>>> ' + url);
    let data = null;   // الردود اللي مش محتاجينها بترجع null — زي السيرفر لما مفيش بيانات (مش {} عشان مايكسرش الشاشة)
    if (/\/api\/meta$/.test(url)) data = meta;
    else if (/\/api\/operations\/OP-2026-700$/.test(url)) data = opRow;
    else if (/\/api\/operations(\?|$)/.test(url)) data = [opRow];
    else if (/\/api\/places(\?|$)/.test(url)) data = places;        // أماكن: مصفوفة زي السيرفر
    else if (/\/api\/places\/warnings/.test(url)) data = { rows: [] };  // تحذيرات الأماكن: {rows:[]} زي السيرفر
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => data, text: async () => JSON.stringify(data) };
  };
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  ok(!err, '٣) app.js اتحمّل في DOM حقيقي', err && (err.name + ': ' + err.message));
  // الفورم نفسه: بنحط الميتا الحقيقية وبعدين ننادي صفحة الكيان اللي بتفتح النموذج من الرابط
  try {
    ctx.S = undefined;
    await vm.runInContext('(async () => { S.meta = ' + JSON.stringify(meta) + '; S.data = S.data || {};'
      + ' location.hash = "#/operations/OP-2026-700";'
      + ' await pageEntity(document.getElementById("main"), "operations", "OP-2026-700"); })()', ctx);
  } catch (e) { err = e; }
  // openForm بينده من غير await جوه صفحة الكيان — بنستنى النموذج يظهر (استطلاع مش setTimeout ثابت)
  for (let i = 0; i < 60 && !w.document.querySelector('.dz-from-offer'); i++) { await new Promise((r) => setTimeout(r, 50)); }
  const txt = (w.document.body.textContent || '').replace(/\u00a0/g, ' ');
  if (process.env.DZ_DBG) { console.log('BODY>>> ' + w.document.body.innerHTML.slice(0, 500));
    console.log('GLOBALS>>> ' + vm.runInContext('Object.keys(globalThis).filter(function(k){return /^page|^route|^openForm/.test(k);}).join(",")', ctx));
    console.log('SMETA>>> ' + vm.runInContext('S.meta ? (S.meta.user && S.meta.user.role) : "null"', ctx));
    console.log('HASH>>> ' + w.location.hash + ' toast=' + ((w.document.getElementById('toast') || {}).textContent || '').slice(0,120));
    console.log('MODALS>>> ' + w.document.querySelectorAll('.overlay,.modal,.dz-modal').length + ' fields=' + w.document.querySelectorAll('.field').length);
    const t2 = (w.document.body.textContent || '').replace(/\s+/g, ' ');
    console.log('TXT>>> ' + t2.slice(-700)); }
  const fo = [...w.document.querySelectorAll('.dz-from-offer')];
  ok(fo.length >= 1, '٤) ★ الفورم بيعرض قيمة الطلب في خانة مخصّصة (.dz-from-offer)', { count: fo.length, sample: txt.slice(0, 200) });
  ok(fo.some((e2) => /120/.test(e2.textContent || '')), '٥) ★ والقيمة ١٢٠ ظاهرة', fo.map((e2) => e2.textContent).join(' | '));
  ok(fo.some((e2) => /من الطلب/.test(e2.textContent || '')), '٦) ★ وعليها علامة إنها من الطلب', fo.map((e2) => e2.textContent).join(' | '));
  // مفيش input قابل للكتابة للمسافة (لو ظهر input يبقى هيتبعت)
  const kmInput = [...w.document.querySelectorAll('input')].filter((i2) => String(i2.value) === '120');
  ok(kmInput.length === 0, '٧) ★ مفيش خانة كتابة فيها ١٢٠ (مش مُدخل في الفورم)', kmInput.length);
  // ---- ٣) الحفظ: المسافة والمدة مايتبعتوش في الـpayload خالص ----
  const saveBtn = [...w.document.querySelectorAll('button')].find((b2) => /^حفظ/.test(String(b2.textContent || '').trim()));
  ok(!!saveBtn, '٨) زرار الحفظ موجود في النموذج', saveBtn && saveBtn.textContent);
  // بنغيّر خانة نص عادية عشان الحفظ يبعت payload فعلي — وإلا «مفيش تغيير» مش هيثبت حاجة
  const labOf = (i2) => { const f2 = i2.closest('.field'); const l2 = f2 && f2.querySelector('label'); return l2 ? String(l2.textContent || '') : ''; };
  // مش خانة مكان (دي ليها تحقق «اختر من الاقتراحات») ومش خانة عرض من الطلب
  const txtInp = [...w.document.querySelectorAll('.field input')].find((i2) => !i2.disabled && (i2.type === 'text' || !i2.type) && !i2.readOnly
    && i2.closest('.field') && !i2.closest('.dz-from-offer') && labOf(i2) && !/مكان/.test(labOf(i2)) && !i2.getAttribute('list'));
  ok(!!txtInp, '٩) فيه خانة نص قابلة للتعديل في النموذج', txtInp && txtInp.outerHTML.slice(0, 80));
  if (txtInp) { txtInp.value = 'ملاحظة فحص'; txtInp.dispatchEvent(new w.Event('input', { bubbles: true })); txtInp.dispatchEvent(new w.Event('change', { bubbles: true })); }
  if (saveBtn) {
    try { saveBtn.click(); } catch (e) { }
    await new Promise((r) => setTimeout(r, 600));
  }
  ok(sent.length > 0, '١٠) ★ الحفظ بعت payload فعلي (مش اختبار فاضي)', sent.length);
  if (process.env.DZ_DBG) { console.log('SENT>>> ' + JSON.stringify(sent).slice(0, 600));
    console.log('BTNS>>> ' + [...w.document.querySelectorAll('button')].map((b3) => String(b3.textContent || '').trim().slice(0, 14)).join('|').slice(0, 400));
    console.log('TOAST>>> ' + ((w.document.getElementById('toast') || {}).textContent || '').slice(0, 200)); }
  const bodies = sent.map((x) => String(x.body || ''));
  const leakedKeys = bodies.filter((b2) => /distance_km|trip_hours/.test(b2));
  ok(leakedKeys.length === 0, '١١) ★ الحفظ مابيبعتش distance_km ولا trip_hours خالص', { leaked: leakedKeys.slice(0, 2), bodies });
  console.log('\nTRIP-FORM-OFFER-READONLY: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(fail ? new Error(fail + ' فحص فشل') : null, { pass, fail });
})();
