'use strict';
// ============================================================================
// بند ٤١٤ — تعديل الطلب بعد التسعير: شاشة العميل (٣ مراحل) + طابور طلبات التعديل للتشغيل
//
// السيرفر هو اللي بيفرض القواعد (portal.js PUT + reqchange.js)، والشاشة بتوضحها.
// الاختبار بيتأكد من: تطابق قوايم الحقول والأدوار بين الشاشة والسيرفر، والسلوك الفعلي
// (ريندر بـDOM مزيّف): المرحلة ١ حفظ مباشر، ٢ و٣ طلب تعديل، والطابور بيقرر بأدوار التشغيل.
//   node test/414-request-edit.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const RC = fs.readFileSync(path.join(ROOT, 'reqchange.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---------- ١) التوصيل ----------
ok(/async function portalReqEdit\(code\)/.test(APP), 'شاشة تعديل الطلب (العميل) موجودة');
ok(/async function pageReqChanges\(main\)/.test(APP), 'شاشة طابور طلبات التعديل (التشغيل) موجودة');
ok(/parts\[2\] === 'edit' && hm\.requests/.test(APP), 'المسار #/request/<كود>/edit موصول في بوابة العميل');
ok(/k === 'reqchanges'\) await pageReqChanges\(main\)/.test(APP), 'المسار #/reqchanges موصول في تطبيق الموظفين');
ok(/\['reqchanges', 'طلبات تعديل العملاء'\]/.test(APP), 'الشاشة في قايمة التطبيق');
ok(/require\('\.\/reqchange'\)\.route\(ctx\)/.test(SRV), 'السيرفر موصّل مأمورية reqchange');
ok(/p\[1\] === 'request-changes' && !p\[2\]/.test(PORTAL), 'بوابة العميل موصّلة على /api/portal/request-changes');
ok(/p\[0\] !== 'request-changes'/.test(RC), 'reqchange بيخدم /api/request-changes');

// ---------- ٢) القواعد متطابقة ----------
const uiSafe = (APP.match(/const REQ_EDIT_SAFE = \[([^\]]+)\]/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const beSafe = (PORTAL.match(/const SAFE_AFTER_PRICE = \[([^\]]+)\]/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(uiSafe.length >= 4 && uiSafe.every((k) => beSafe.includes(k)), 'كل حقل تعديل مباشر في الشاشة مسموح بيه على السيرفر', uiSafe.join(',') + ' ⊄ ' + beSafe.join(','));
const STG_SRC = fs.readFileSync(path.join(ROOT, 'statuses.js'), 'utf8');
ok(/OP_CANCELED: from\(F\.op_status, 'ملغاة', 'OP_CANCELED'\)/.test(STG_SRC), 'GATES-KEYED-ON-FREE-TEXT: STG.OP_CANCELED = «ملغاة» — المقارنة مفتاحية مش نص حر');
// GATES-194/183 (٢٨ ديسمبر): الشرط القديم اللي كان مكتوب في الراوت نفسه بقى بوابة واحدة
// `gates.clientCanEditOrder` — نفس السلوك (الرحلة تقفل التعديل) من مكان واحد. الفحص بيتأكد من الجديد
// وبيتأكد إن النسخة القديمة اتشالت، عشان ميرجعوش يتفرقوا تاني.
ok(/clientCanEditOrder\(\{ code: cur\.code/.test(PORTAL), 'بعد فتح الرحلة السيرفر بيرفض التعديل المباشر (عبر gates.clientCanEditOrder)');
ok(!/c\.R\.operations\.some\(o => o\.offer === cur\.code && o\.status !== STG\.OP_CANCELED\)/.test(PORTAL), 'مفيش نسخة تانية من شرط الرحلة في الراوت');
ok(/_safeOnly/.test(PORTAL), 'السيرفر بيفرق بين تعديل آمن وتعديل محتاج موافقة');
const uiDecide = (APP.match(/const REQCH_DECIDE = \[([^\]]+)\]/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const beDecide = (RC.match(/const DECIDE_ROLES = \[([^\]]+)\]/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(JSON.stringify(uiDecide.slice().sort()) === JSON.stringify(beDecide.slice().sort()), 'أدوار قرار طلب التعديل = نفس أدوار السيرفر', uiDecide + ' ≠ ' + beDecide);
ok(/D\.audit\([\s\S]{0,120}?'request_change_open'/.test(RC), 'فتح طلب التعديل بيتسجل في سجل التدقيق');
ok(/D\.audit\([\s\S]{0,120}?'request_change_approve'/.test(RC), 'الموافقة بتتسجل في سجل التدقيق');
ok(/request_change_reject/.test(RC), 'الرفض بيتسجل في سجل التدقيق');
ok(/NT\.notify\(NT\.staff/.test(RC), 'طلب التعديل بيوصل إشعار للتشغيل');
ok(/if \(!reason\) throw bad\('اكتب سبب التعديل/.test(RC), 'السبب إجباري على السيرفر');
ok(/if \(!note\) throw bad\('اكتب سبب الرفض/.test(RC), 'سبب الرفض إجباري على السيرفر');
ok(/unknown\.length\) throw bad\('حقول غير مسموح تعديلها/.test(RC), 'السيرفر بيرفض أي حقل غريب في طلب التعديل');

// ---------- ٣) الريندر ----------
function el(tag, attrs, ...kids) {
  const e = { tag, attrs: attrs || {}, children: [], _text: '', value: (attrs && 'value' in attrs) ? String(attrs.value) : '', style: {}, dataset: {} };
  Object.defineProperty(e, 'childNodes', { get() { return this.children; } });
  Object.defineProperty(e, 'textContent', {
    get() { return this._text + this.children.map(c => (c && c.textContent) || '').join(''); },
    set(v) { this._text = String(v == null ? '' : v); this.children = []; }
  });
  e.append = function (...k) {
    k.flat(Infinity).forEach(x => {
      if (x == null || x === false) return;
      this.children.push(typeof x === 'string' ? { tag: '#text', textContent: x, _text: x, children: [], childNodes: [], attrs: {}, style: {} } : x);
    });
    if (this.tag === 'select' && !this.value) { const o = this.children.find(c => c.tag === 'option'); if (o) this.value = o.value; }
    return this;
  };
  e.setAttribute = function (k, v) { this.attrs[k] = v; };
  e.getAttribute = function (k) { return this.attrs[k]; };
  // LIST-ROW-CLICKABLE: الصف بقى `rowlink` مش `onclick`. هنا بنحاكي نفس مكوّن `h()`
  // (app.js: `else if (k === 'rowlink')`) — الصف بياخد مستمع ضغط، و`click()` بتبعت ضغطة حقيقية،
  // فالفحص بيقيس «الصف بيتفتح» مش «الخاصية موجودة».
  e._listeners = {};
  e.addEventListener = function (k, f) { (this._listeners[k] = this._listeners[k] || []).push(f); };
  e.click = async function () {
    const ev = { target: e, key: '', preventDefault() { }, stopPropagation() { } };
    for (const f of (this._listeners.click || [])) await f(ev);
  };
  if (attrs && typeof attrs.rowlink === 'function') e.addEventListener('click', attrs.rowlink);
  if (kids.length) e.append(...kids);
  return e;
}
const textOf = (n) => String((n && n.textContent) || '');
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach(c => walk(c, out)); return out; };
const hasText = (root, t) => walk(root).some(n => textOf(n).includes(t));
const findBtn = (root, t) => walk(root).find(n => n.tag === 'button' && textOf(n).includes(t));
const findInput = (root, ph) => walk(root).find(n => n.tag === 'input' && String((n.attrs || {}).placeholder || '').includes(ph));

const src414 = (() => {
  const i = APP.indexOf('const REQ_EDIT_FIELDS');
  const j = APP.indexOf('// ---------- بند ٤١٩');
  return APP.slice(i, j);
})();

async function runClient(role, apiMap, req) {
  const calls = []; const toasts = [];
  const shell = el('div', {});
  const ctx = {
    S: { meta: { user: { role } }, data: {} }, PORTAL: { home: {} },
    h: el, tr: (x) => x, trf: (t, v) => { let o = String(t == null ? '' : t); if (v) o = o.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k]))); return o; }, toast: (m) => toasts.push(String(m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'),
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console, setTimeout,
    location: { hash: '#/request/' + (req && req.code || 'OF-1') + '/edit' },
    portalRoute: () => { },
    portalShell: (cur, ...kids) => { shell.append(kids); return shell; },
    api: async (p, o) => { calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body }); const v = apiMap[p]; if (v instanceof Error) throw v; return v; }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src414 + '\n; globalThis.__edit = portalReqEdit; globalThis.__queue = pageReqChanges; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  if (req === null) await ctx.__queue(main); else await ctx.__edit(req.code);
  return { main: req === null ? main : shell, calls, toasts };
}

(async () => {
  const R1 = { code: 'OF-1', status: 'جديد', from_place: 'Cairo', to_place: 'Alex', cargo: 'أسمنت', tons: 20, trips: 0, price: null };
  const a1 = { 'portal/requests/OF-1': R1, 'portal/request-changes?code=OF-1': { rows: [] } };
  const r1 = await runClient('portal', a1, R1);
  ok(hasText(r1.main, 'تعديل الطلب OF-1'), 'شاشة العميل بتفتح على كود الطلب');
  ok(hasText(r1.main, 'قبل التسعير'), 'المرحلة ١ ظاهرة (قبل التسعير)');
  ok(!!findBtn(r1.main, 'حفظ التعديل'), 'المرحلة ١ فيها زرار حفظ مباشر');
  ok(!hasText(r1.main, 'ابعت طلب التعديل'), 'المرحلة ١ مفيش فيها طلب تعديل');
  const tonsIn = walk(r1.main).find(n => n.tag === 'input' && n.attrs.type === 'number');
  ok(!!tonsIn && tonsIn.value === '20', 'خانة الوزن متعبّية بقيمة الطلب');

  // المرحلة ٢: مسعّر
  const R2 = Object.assign({}, R1, { status: 'مرسل للموردين', price: 15000 });
  const r2 = await runClient('portal', { 'portal/requests/OF-1': R2, 'portal/request-changes?code=OF-1': { rows: [] } }, R2);
  ok(hasText(r2.main, 'بعد التسعير'), 'المرحلة ٢ ظاهرة (بعد التسعير)');
  ok(!!findBtn(r2.main, 'حفظ التعديل'), 'المرحلة ٢ فيها حفظ للحقول الآمنة');
  ok(!!findBtn(r2.main, 'ابعت طلب التعديل'), 'المرحلة ٢ فيها طلب تعديل للحقول المقفولة');
  ok(hasText(r2.main, 'المواعيد والملاحظات وبيانات المستلم'), 'الشاشة بتشرح للعميل إيه اللي بيتعدل مباشرة');

  // المرحلة ٣: فيه رحلة
  const R3 = Object.assign({}, R2, { trips: 2 });
  const r3 = await runClient('portal', { 'portal/requests/OF-1': R3, 'portal/request-changes?code=OF-1': { rows: [] } }, R3);
  ok(hasText(r3.main, 'بعد فتح الرحلة'), 'المرحلة ٣ ظاهرة (فيه رحلة)');
  ok(!findBtn(r3.main, 'حفظ التعديل'), 'المرحلة ٣ مفيش تعديل مباشر خالص');
  ok(!!findBtn(r3.main, 'ابعت طلب التعديل'), 'المرحلة ٣ طريقها الوحيد طلب تعديل مكتوب');

  // إرسال طلب تعديل فعلًا
  const r4 = await runClient('portal', { 'portal/requests/OF-1': R2, 'portal/request-changes?code=OF-1': { rows: [] } }, R2);
  const send = findBtn(r4.main, 'ابعت طلب التعديل');
  const reasonIn = findInput(r4.main, 'سبب التعديل');
  const cargoIn = walk(r4.main).find(n => n.tag === 'input' && n.attrs.value === 'أسمنت');
  ok(!!send && !!reasonIn && !!cargoIn, 'خانات طلب التعديل موجودة');
  if (send && reasonIn && cargoIn) {
    cargoIn.value = 'حديد';
    await send.attrs.onclick();
    ok(!r4.calls.some(c => c.path === 'portal/request-changes' && c.method === 'POST'), 'من غير سبب مايتشالش طلب');
    reasonIn.value = 'العميل غيّر البضاعة';
    await send.attrs.onclick();
    const post = r4.calls.find(c => c.path === 'portal/request-changes' && c.method === 'POST');
    ok(!!post, 'الطلب بيتبعت على POST /api/portal/request-changes');
    ok(post && post.body.code === 'OF-1' && post.body.changes.cargo === 'حديد' && post.body.reason === 'العميل غيّر البضاعة', 'الحقول المبعوتة صح', JSON.stringify(post && post.body));
  }

  // الطابور للتشغيل
  const q = { 'request-changes?status=بانتظار الموافقة': { pending: 1, rows: [{ id: 7, code: 'OF-9', reason: 'تغيير ميعاد', status: 'بانتظار الموافقة', changes: { pickup_at: '2026-12-25' }, before: { pickup_at: '2026-12-20' }, created_at: '2026-12-21T01:00:00Z' }] } };
  const rq = await runClient('operations', q, null);
  ok(hasText(rq.main, 'طلبات تعديل العملاء'), 'شاشة الطابور بتفتح');
  ok(hasText(rq.main, 'OF-9'), 'الطلب صاحب التعديل ظاهر');
  ok(hasText(rq.main, 'بانتظار القرار'), 'العدّاد ظاهر');
  const row = walk(rq.main).find(n => n.tag === 'tr' && textOf(n).includes('OF-9'));
  ok(!!row && (row._listeners.click || []).length > 0, 'الصف مربوط بضغطة (rowlink) مش نص بس');
  await row.click();
  ok(hasText(rq.main, 'قبل') && hasText(rq.main, 'بعد'), 'تفاصيل التعديل قبل/بعد ظاهرة');
  const appr = findBtn(rq.main, 'وافق على التعديل');
  ok(!!appr, 'زرار الموافقة ظاهر لدور تشغيل');
  if (appr) { await appr.attrs.onclick(); ok(rq.calls.some(c => c.path === 'request-changes/7/approve' && c.method === 'POST'), 'الموافقة بتبعت POST للطابور'); }

  const rq2 = await runClient('accountant', q, null);
  const row2 = walk(rq2.main).find(n => n.tag === 'tr' && textOf(n).includes('OF-9'));
  await row2.click();
  ok(!findBtn(rq2.main, 'وافق على التعديل'), 'دور مش من أدوار القرار مايشوفش زرار الموافقة');

  console.log(fails ? '\nFAILED 414 — ' + fails + ' فحص فشل' : '\nOK 414 — كل الفحوصات نجحت');
  process.exit(fails ? 1 : 0);
})();
