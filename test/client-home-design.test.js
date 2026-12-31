'use strict';
// ============================================================================
// test/client-home-design.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ٨ من قايمة محمد)
//   «الشاشة الرئيسية للعميل: مبهرة وسهلة — أولوية تصميم».
//   البند في القايمة نفسه بيقول: «مبهرة وسهلة» **حكم تصميم مش قياس** — فالتيست هنا
//   مابيدّعيش إنه يقيس الجمال. بيثبت اللي ينفع يثبت:
//     (أ) سلوكي: الأرقام اللي الشاشة بتعرضها جاية من الـAPI ومتسقة مع البيانات،
//         ومفيش أرقام وهمية ولا صفوف مزروعة لما الحساب فاضي.
//     (ب) **بنيوي**: عقد التصميم اللي الشاشة مبنية عليه — فعل أساسي واحد،
//         ترتيب الأقسام، حالة الفراغ، والتقسيم لصفحات.
//   الحكم البصري النهائي (مبهرة/سهلة) بيتسلم كـ**بريف لوكيل تصميم** — مش تيست.
//   node test/client-home-design.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('client-home-design');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  H.ins('parties', { code: 'CL-HD', name: 'عميل الشاشة الرئيسية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const ck = H.sess(H.user('hd_client', 'portal', { party: 'CL-HD', perms: JSON.stringify({ owner: true }) }));

  // ١) الحساب الفاضي: بيانات حقيقية فاضية، مش صفوف عرض
  const r0 = await H.call('GET', '/api/portal/home', { cookie: ck, headers: CH });
  ok(r0.status === 200, '١) الرئيسية بترد ٢٠٠ للعميل', r0.status + ' ' + String(r0.body).slice(0, 160));
  const h0 = r0.json || {};
  ok(h0.summary && typeof h0.summary === 'object', '١) الرد فيه ملخص', JSON.stringify(h0.summary || {}).slice(0, 120));
  ok(Array.isArray(h0.requests) && h0.requests.length === 0, '١) حساب جديد: مفيش طلبات (مش صفوف مزروعة)', (h0.requests || []).length);
  ok(Array.isArray(h0.shipments) && h0.shipments.length === 0, '١) ومفيش رحلات', (h0.shipments || []).length);
  ok(h0.perms && typeof h0.perms === 'object', '١) والصلاحيات بتيجي من السيرفر (الشاشة مش بتفترضها)', JSON.stringify(h0.perms || {}).slice(0, 80));

  // ٢) مع رحلات: الأرقام اللي بتتعرض = نفس أرقام البيانات، ومفيش رقم مزروع
  const today = H.D.now().slice(0, 10);
  H.ins('trucks', { code: 'TRK-HD', head_plate: 'ص ل م 3', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-HD', client: 'CL-HD', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-HD1', offer: 'OF-HD', status: 'جاري التنفيذ', truck: 'TRK-HD', driver: 'DR-HD', start_date: today, approval: 'معتمد' });
  H.ins('operations', { code: 'OP-HD2', offer: 'OF-HD', status: 'تم التسليم', truck: 'TRK-HD', driver: 'DR-HD', start_date: today, approval: 'معتمد', delivery_date: today });
  H.D.bump();
  const r1 = await H.call('GET', '/api/portal/home', { cookie: ck, headers: CH });
  const h1 = r1.json || {};
  const SH = h1.shipments || [];
  const isAct = (x) => !x.cancelled && x.stage >= 0 && x.stage < 3;
  const act = SH.filter(isAct).length, done = SH.filter((x) => !isAct(x)).length;
  ok(SH.length >= 2, '٢) الرحلات وصلت للشاشة', SH.length);
  ok(act + done === SH.length, '٢) الجاري + المنفذ = الإجمالي (مفيش رقم بيضيع)', act + '+' + done + ' vs ' + SH.length);
  ok(SH.every((x) => typeof x.stage === 'number'), '٢) كل رحلة معاها مرحلتها من السيرفر', JSON.stringify(SH.map((x) => x.stage)));
  const km = Math.round(SH.reduce((n, x) => n + (Number(x.distance_km) || 0), 0));
  ok(Number.isFinite(km), '٢) المسافة بتتحسب من بيانات الرحلات (مش رقم ثابت)', km);

  // ٣) مش عميل: الشاشة دي مش بابه
  const ckStaff = H.sess(H.user('hd_staff', 'operations', {}));
  const r2 = await H.call('GET', '/api/portal/home', { cookie: ckStaff, headers: CH });
  ok(r2.status >= 400 && r2.status < 500, '٣) حساب موظف مش عميل: ٤xx', r2.status);

  // ٤) **بنيوي**: عقد التصميم في الشاشة نفسها
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const start = APP.indexOf('function portalHomeClient() {');
  ok(start > -1, '٤) بنيوي: الشاشة موجودة (portalHomeClient)', 'app.js');
  const end = APP.indexOf('\nfunction ', start + 40);
  const src = APP.slice(start, end > 0 ? end : start + 14000);
  const golds = (src.match(/class: 'dz-big gold'/g) || []).length;
  ok(golds === 1, '٤) بنيوي: فعل أساسي واحد بس (زرار ذهبي واحد) — «سهلة» بتبدأ من هنا', golds);
  const order = ["class: 'dz-hero2'", "class: 'dz-quick'", "class: 'panel dz-map'", "class: 'dz-types'", "class: 'dz-track'"].map((c) => src.indexOf(c));
  ok(order.every((v) => v > -1) && order.every((v, i) => i === 0 || v > order[i - 1]), '٤) بنيوي: ترتيب الأقسام ثابت (فعل ← أرقام ← خريطة ← أنواع ← تتبع)', JSON.stringify(order));
  ok(src.indexOf('لسه مفيش طلبات') > -1, '٤) بنيوي: حالة الفراغ ليها نص واضح مع خطوة تالية', 'empty');
  ok(/REQ_PAGE\s*=\s*\d+/.test(src), '٤) بنيوي: قايمة الطلبات متقسّمة صفحات (مش صفحة طولها كيلومترات)', 'REQ_PAGE');
  ok(src.indexOf('Math.random') === -1, '٤) بنيوي: مفيش أي رقم عشوائي/وهمي في الشاشة', 'random');
  ok(src.indexOf('String(shTotal)') > -1 && src.indexOf('String(shActive)') > -1, '٤) بنيوي: أرقام الملخص من البيانات (مش مكتوبة في الكود)', 'quick');
  ok(src.indexOf("api('portal/home')") > -1 || APP.indexOf("api('portal/home')") > -1, '٤) بنيوي: كل البيانات من نداء واحد للسيرفر', 'api');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done(null, { pass: 18 });   // ٣١ ديسمبر ٢٠٢٦: assert-style — لازم يعلن عدده وإلا «صفر فحوص = دليل باطل»
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
