// DEF-079 — شاشة توزيع فلوس النقلة: «العرض غلط والمحرك صح».
//   البند في الشيت: التأمين بقى ظاهر كسطر، وإجمالي حساب العميل = السعر + الإداري، والتأمين بند منفصل.
//   الحالة في الشيت: «مش قابل للتحقق آليًا — محتاج فحص شاشة». التيست ده بيحوّله لفحص آلي:
//   بيقرا نفس الرد اللي الشاشة بتقراه (GET /api/trip-split/:code) ونفس دالة الشاشة (truckmoney.lines)
//   على نقلة حقيقية: سعر عميل ١٠٬٠٠٠ + قسط تأمين ١٬٢٠٠.
//   المرجع المطلوب: حساب العميل ١٠٬٣٠٠ (السعر + الإداري ٣٠٠) · التأمين ١٬٢٠٠ سطر مستقل مش مضاف على الحساب
//   · الإداري ٣٠٠ · سطور التوزيع بتقفل على (حساب العميل − التأمين).
const H = require('./_evharness').boot('def-079-tripsplit-screen');
const D = H.D, TS = require('../tripsplit'), TM = require('../truckmoney'), assert = require('assert');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const ok = H.ok;

const PRICE = 10000, SUPPLIER = 8000, INS = 1200, ADMIN = 300;
H.ins('parties', { code: 'CL-D79', name: 'عميل توزيع', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100079' });
H.ins('offers', { code: 'OF-D79', client: 'CL-D79', client_name: 'عميل توزيع', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: PRICE, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-D79', offer: 'OF-D79', client: 'CL-D79', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, ins_price: INS, calc: 'مقطوع', c_vat: 'نعم' });
if (D.bump) D.bump();

async function callGet(code) {
  const got = [];
  const ctx = { req: {}, res: {}, url: new URL('http://x/api/trip-split/' + code), p: ['trip-split', code], method: 'GET',
    u: { username: 'fin_d79', role: 'accountant', name: 'مالية' }, send: (res, st, payload) => { got.push({ st, payload }); return true; },
    readBody: async () => ({}), forbid: (m) => { throw Object.assign(new Error(m), { status: 403 }); }, nf: () => { throw Object.assign(new Error('nf'), { status: 404 }); } };
  await TS.route(ctx);
  return got[0];
}

(async () => {
  const r = await callGet('OP-D79');
  ok(r && r.st === 200, 'GET /api/trip-split/OP-D79 بيرد 200 (الشاشة بتقرا الرد ده)', r && r.st);
  const p = (r && r.payload) || {};
  const rows = p.lines || [];
  const row = (k) => rows.find((x) => x.k === k);
  const c = p.calc || {};
  console.log('DEBUG payload keys ' + JSON.stringify(Object.keys(p)) + ' rows ' + JSON.stringify(rows.map((x) => [x.k, x.amount, x.sign])) + ' calc ' + JSON.stringify({ base: c.base, client_account: c.client_account, insurance: c.insurance, admin_fee: c.admin_fee, diesel_net: c.diesel_net, truck_take: c.truck_take, agent_commission: c.agent_commission }));

  // ١) حساب العميل = السعر + الإداري، والتأمين مش مضاف عليه
  ok(!!row('client_account'), 'سطر «حساب العميل» موجود');
  ok(r2(row('client_account').amount) === r2(PRICE + ADMIN), 'حساب العميل = ' + (PRICE + ADMIN) + ' (السعر + الإداري) — الفعلي ' + (row('client_account') || {}).amount);
  ok(r2(row('client_account').amount) !== r2(PRICE + ADMIN + INS), 'التأمين مش مضاف على حساب العميل (مش ' + (PRICE + ADMIN + INS) + ')');

  // ٢) التأمين سطر مستقل بإشارة خصم
  ok(!!row('insurance'), 'سطر «قسط التأمين» ظاهر');
  ok(r2(row('insurance').amount) === INS, 'التأمين = ' + INS + ' — الفعلي ' + (row('insurance') || {}).amount);
  ok(row('insurance').sign === -1, 'التأمين بإشارة خصم (-1) — الفعلي ' + (row('insurance') || {}).sign);

  // ٣) الإداري فوق السعر
  ok(!!row('admin_fee') && r2(row('admin_fee').amount) === ADMIN && row('admin_fee').sign === 1, 'الإداري ' + ADMIN + ' بإشارة جمع — الفعلي ' + JSON.stringify(row('admin_fee') || null));

  // ٤) سطور التوزيع بتقفل على (حساب العميل − التأمين)
  const dist = ['truck_take', 'diesel_margin', 'agent_commission', 'owner_insurance'].reduce((a, k) => a + (row(k) ? r2(row(k).amount) : 0), 0);
  ok(r2(dist) === r2(PRICE + ADMIN - INS), 'مجموع سطور التوزيع (' + r2(dist) + ') = حساب العميل − التأمين (' + r2(PRICE + ADMIN - INS) + ')');

  // ٥) سطر «الوعاء بعد التأمين» لازم يعرض الوعاء فعلًا (حساب العميل − التأمين)
  ok(!!row('base'), 'سطر «الوعاء بعد التأمين» موجود');
  ok(r2(row('base').amount) === r2(PRICE + ADMIN - INS), 'الوعاء بعد التأمين = ' + r2(PRICE + ADMIN - INS) + ' — الفعلي ' + (row('base') || {}).amount);

  // ٦) نص التحذير بيقول نفس رقم الوعاء بعد الخصم
  const m = /الوعاء بعد الخصم\s*([0-9.]+)/.exec(String(p.warn || ''));
  ok(!m || r2(m[1]) === r2(PRICE + ADMIN - INS), 'نص التحذير «الوعاء بعد الخصم» = ' + r2(PRICE + ADMIN - INS) + ' — الفعلي ' + (m ? m[1] : 'مفيش تحذير'));

  // ٧) شاشة الفلوس (truckmoney.lines) بتعرض نفس السطور — مصدر واحد للعرض
  const scr = TM.lines('OP-D79', { username: 'adm_d79', role: 'admin', name: 'مدير' });
  ok(!!scr && !!scr.split, 'شاشة الفلوس رجّعت التوزيع');
  const srows = (scr.split && scr.split.rows) || [];
  ok(JSON.stringify(srows.map((x) => [x.k, r2(x.amount), x.sign])) === JSON.stringify(rows.map((x) => [x.k, r2(x.amount), x.sign])), 'سطور الشاشة = سطور الـAPI حرفيًا (مفيش حساب تاني في الشاشة)');
  ok(r2(scr.client && scr.client.account) === r2(PRICE + ADMIN), 'حساب العميل في الشاشة = ' + (PRICE + ADMIN) + ' — الفعلي ' + (scr.client && scr.client.account));
  ok(r2(scr.client && scr.client.rate) === r2(PRICE), 'نولون العميل في الشاشة = ' + PRICE + ' — الفعلي ' + (scr.client && scr.client.rate));
  ok(r2(scr.total && scr.total.client_account) === r2(PRICE + ADMIN), 'إجمالي الشاشة (client_account) = ' + (PRICE + ADMIN) + ' — الفعلي ' + (scr.total && scr.total.client_account));

  console.log('DEF-079 SCREEN ' + JSON.stringify({
    price: PRICE, insurance: INS, admin: ADMIN,
    client_account: row('client_account') && row('client_account').amount,
    insurance_row: row('insurance') && row('insurance').amount,
    base_row: row('base') && row('base').amount,
    dist_sum: r2(dist), truck_take: row('truck_take') && row('truck_take').amount,
    diesel_net: c.diesel_net, warn: p.warn || ''
  }));
  H.done();
})().catch((e) => { console.error('CRASH ' + (e && e.message)); process.exit(1); });
