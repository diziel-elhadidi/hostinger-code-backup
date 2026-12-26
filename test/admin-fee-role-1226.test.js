// قرار محمد ٢٦ ديسمبر ٢٠٢٦ (268694572 عبر Main): نسبة الرسوم الإدارية تتعدل من المالك + مدير الحسابات (acc_mgr).
// باقي الأدوار مرفوضة بسبب واضح. التحقق 0→0.5 باقي، والتغيير بيتسجل في التدقيق (قديم/جديد/الفاعل)،
// والقيمة بتتطبق على الفواتير الجديدة، وتجاوز النقلة بيغلبها.
// بيفشل على الكود القديم: المسار كان محصور في admin/executive، و admin_fee_pct كانت في OWNER_ONLY.
const H = require('./_evharness').boot('adminfeerole1226');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;

const PL = require('../pricelayer');
const TS = require('../tripsplit');
const INV = require('../invoices');

// الحسابات
const ownId = H.user('own1226', 'admin');
H.ins('owner_accounts', { username: 'own1226', decision_txt: 'owner', set_by: 'test', at: '2026-12-26' });
const accId = H.user('accmgr1226', 'acc_mgr');
const acctId = H.user('acct1226', 'accountant');
const admId = H.user('adm1226', 'admin');
const cOwn = H.sess(ownId), cAcc = H.sess(accId), cAcct = H.sess(acctId), cAdm = H.sess(admId);

// مسار مستقل لنسبة الرسوم الإدارية: /api/settings/admin-fee (قسم الإعدادات كله مقفول بمنحة IT)
const put = (cookie, body) => H.call('PUT', '/api/settings/admin-fee', { cookie, body });

(async () => {
  // ---- ١) acc_mgr بيعدّل ----
  const r1 = await put(cAcc, { admin_fee_pct: 0.05 });
  ok(r1.status === 200, 'acc_mgr يقدر يعدّل نسبة الرسوم الإدارية', { status: r1.status, body: String(r1.body).slice(0, 160) });
  ok(near(PL.adminPct(), 0.05), 'القيمة اتطبقت على المحرك (0.05)', PL.adminPct());

  // ---- ٢) accountant مرفوض بسبب واضح ----
  const r2 = await put(cAcct, { admin_fee_pct: 0.06 });
  ok(r2.status === 403, 'accountant مرفوض (403)', { status: r2.status, body: String(r2.body).slice(0, 160) });
  ok(near(PL.adminPct(), 0.05), 'القيمة ماتغيّرتش بعد محاولة accountant (لسه 0.05)', PL.adminPct());

  // ---- ٣) acc_mgr مع مفتاح تاني = رفض ومفيش كتابة ----
  const r3 = await H.call('PUT', '/api/settings', { cookie: cAcc, body: { admin_fee_pct: 0.09 } });
  ok(r3.status === 403, 'قسم الإعدادات كله لسه مقفول على acc_mgr (403)', { status: r3.status, body: String(r3.body).slice(0, 200) });
  ok(near(PL.adminPct(), 0.05), 'القيمة ماتغيّرتش من المحاولة المرفوضة', PL.adminPct());

  // ---- ٤) أدمن مش مالك مرفوض على المفتاح ده ----
  const r4 = await put(cAdm, { admin_fee_pct: 0.08 });
  ok(r4.status === 403, 'أدمن مش مالك مرفوض على النسبة (403)', { status: r4.status, body: String(r4.body).slice(0, 200) });

  // ---- ٥) المالك بيعدّل ----
  const r5 = await put(cOwn, { admin_fee_pct: 0.03 });
  ok(r5.status === 200, 'المالك يقدر يعدّل', { status: r5.status });
  ok(near(PL.adminPct(), 0.03), 'القيمة رجعت 0.03 من المالك', PL.adminPct());

  // ---- ٦) التحقق 0→0.5 باقي ----
  const r6 = await put(cAcc, { admin_fee_pct: 0.9 });
  ok(r6.status === 400, 'قيمة فوق 0.5 مرفوضة (400)', { status: r6.status, body: String(r6.body).slice(0, 160) });

  // ---- ٧) التدقيق فيه قديم/جديد/الفاعل ----
  let aud = [];
  try { aud = D.db.prepare("SELECT \"user\",action,code,detail FROM audit WHERE code='admin_fee_pct' ORDER BY id DESC LIMIT 5").all(); } catch (e) { aud = []; }
  let aud2 = [];
  try { aud2 = D.db.prepare("SELECT \"user\",action,detail FROM audit WHERE action='settings_admin_fee_pct' ORDER BY id DESC LIMIT 5").all(); } catch (e) { aud2 = []; }
  ok(aud2.some((a) => a.user === 'accmgr1226'), 'تغيير acc_mgr مسجّل في التدقيق باسمه', aud2.map((a) => a.user));
  ok(aud.some((a) => /old|new/.test(String(a.detail || ''))), 'التدقيق فيه القيمة القديمة والجديدة', String(aud[0] && aud[0].detail).slice(0, 160));

  // ---- ٨) القيمة بتتطبق على فاتورة جديدة، وتجاوز النقلة بيغلبها ----
  const op = 'OP-2026-900002';
  try { D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,0)").run(op, 'تم التسليم', '2026-12-26', 10000, 8000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1); } catch (e) { console.log('WARN op: ' + e.message); }
  const linesOf = () => { try { const o = require('../compute').computeAll().maps.ops.get(op); return o ? INV.linesFor(o) : null; } catch (e) { return null; } };
  const L = linesOf();
  const line = L && (L.lines || []).find((x) => /رسوم إدارية/.test(String(x.description)));
  ok(!!line, 'سطر الرسوم الإدارية موجود على الفاتورة', L && L.lines);
  if (line) { const base = Number(L.subtotal) - Number(line.line_total); ok(near(line.line_total, Math.round(base * 0.03 * 100) / 100), 'الرسوم = ٣٪ (القيمة من الإعداد)', { base, fee: line.line_total }); }
  await put(cAcc, { admin_fee_pct: 0.05 });
  const L2 = linesOf();
  const line2 = L2 && (L2.lines || []).find((x) => /رسوم إدارية/.test(String(x.description)));
  if (line2) { const base2 = Number(L2.subtotal) - Number(line2.line_total); ok(near(line2.line_total, Math.round(base2 * 0.05 * 100) / 100), 'بعد التغيير لـ5٪ الفاتورة الجديدة بتاخد ٥٪', { base2, fee: line2.line_total }); }
  try { TS.setOverride(op, { admin_fee_pct: 0.07, diesel_margin_pct: 0.2, agent_commission_pct: 0.02, reason: 'اتفاق خاص' }, { username: 'own1226', role: 'admin' }); } catch (e) { console.log('WARN override: ' + e.message); }
  ok(near(INV.adminRateFor(op), 0.07), 'تجاوز النقلة بيغلب الإعداد (0.07)', INV.adminRateFor(op));


  // ---- ٩) أي مفتاح تاني في نفس الطلب = رفض، وصفر صفوف اتغيّرت ----
  const _snapSettings = JSON.stringify(D.db.prepare("SELECT k,v FROM settings ORDER BY k").all());
  const r7 = await put(cAcc, { admin_fee_pct: 0.04, vat_rate: 0.2 });
  ok(r7.status === 400, 'acc_mgr + مفتاح تاني = 400 ومفيش كتابة', { status: r7.status, body: String(r7.body).slice(0, 160) });
  ok(JSON.stringify(D.db.prepare("SELECT k,v FROM settings ORDER BY k").all()) === _snapSettings, 'جدول settings ما اتغيّرش بالحرف بعد الطلب المرفوض');

  // ---- ١٠) accountant: صفر صفوف اتغيّرت ----
  const _s2 = JSON.stringify(D.db.prepare("SELECT k,v FROM settings ORDER BY k").all());
  const r8 = await put(cAcct, { admin_fee_pct: 0.11 });
  ok(r8.status === 403, 'accountant = 403', r8.status);
  ok(JSON.stringify(D.db.prepare("SELECT k,v FROM settings ORDER BY k").all()) === _s2, 'accountant ماغيّرش أي صف في settings');

  // ---- ١١) ترتيب الأولويات كامل: نقلة > حالة > إعداد > ٣٪ ----
  D.setSetting('admin_fee_pct', 0.04);
  { const stx = D.getSettings() || {}; const prx = Object.assign({}, stx.pricing || {}); const lx = Object.assign({}, prx.sales_layer || {});
    const cx = Object.assign({}, lx.cases || {}); cx.single = Object.assign({}, cx.single || {}, { admin_pct: 0.06 }); lx.cases = cx; prx.sales_layer = lx; D.setSetting('pricing', prx); }
  ok(near(PL.ratesFor('single').admin_pct, 0.06), 'الحالة (cases) تغلب الإعداد', PL.ratesFor('single').admin_pct);
  ok(near(INV.adminRateFor(op), 0.07), 'تجاوز النقلة يغلب الحالة والإعداد', INV.adminRateFor(op));
  try { TS.clearOverride(op); } catch (e) { console.log('WARN clear: ' + (e && e.message)); }
  const st2 = D.getSettings() || {};
  const pr2 = Object.assign({}, st2.pricing || {});
  const l2 = Object.assign({}, pr2.sales_layer || {});
  const c2 = Object.assign({}, l2.cases || {}); delete c2.single; l2.cases = c2; pr2.sales_layer = l2;
  D.setSetting('pricing', pr2);
  ok(near(PL.ratesFor('single').admin_pct, 0.04), 'من غير تجاوزات ⇒ الإعداد (0.04)', PL.ratesFor('single').admin_pct);
  D.db.prepare("DELETE FROM settings WHERE k='admin_fee_pct'").run();
  try { D.bump(); } catch (e) { }
  ok(near(PL.ratesFor('single').admin_pct, 0.03), 'من غير أي إعداد ⇒ ٣٪ الافتراضي', PL.ratesFor('single').admin_pct);

  console.log('TOTAL ok=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
