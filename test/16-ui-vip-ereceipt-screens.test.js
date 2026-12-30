'use strict';
// test/16-ui-vip-ereceipt-screens.test.js — UJ-NEW-10 + UJ-NEW-15 SCREENS (٣٠ ديسمبر ٢٠٢٦)
// الشاشتين كانوا على السيرفر بس (vipumbrella.js · ereceipt.js) ومفيش شاشة.
// التيست: (١) الشاشتين موجودين ومربوطين وكل نص عربي له مفتاح وترجمة.
// (٢) الراوتات على قاعدة حقيقية: طلب مظلة وعروض وترتيب وترسية، وإيصال برقم متسلسل وتحقّق وإلغاء بحالة.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const AR = Object.values(CAT.entries).map((v) => v.ar);

for (const [fn, pre] of [['pageVipUmbrella', 'vipumbrella'], ['pageEReceipts', 'ereceipts']]) {
  const i = SRC.indexOf('async function ' + fn + '(');
  const body = i > 0 ? SRC.slice(i, SRC.indexOf('\n}\n', i) + 2) : '';
  ok('دالة الشاشة موجودة: ' + fn, !!body);
  ok('الشاشة بتقرا من راوتها (' + pre + ')', body.indexOf("api('" + pre) >= 0);
  const LITS = (body.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
  ok('كل نص عربي له مفتاح (' + pre + ')', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
  ok('كل نص عربي له ترجمة (' + pre + ')', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));
  ok('مفيش نداء كتابة على حسابات (' + pre + ')', !/api\('(ledger|invoices|payments)/.test(body));
}
ok('الترسية من الشاشة للمخوّل بس', /canAward = \['admin', 'executive', 'sales_mgr', 'ops_mgr'\]/.test(SRC));
ok('الإلغاء من الشاشة للحسابات بس', /canVoid = \['accountant', 'acc_mgr', 'fin_mgr', 'admin', 'executive'\]/.test(SRC));
ok('التابين في القايمة', /NAV\.push\(\['vip', 'عقود VIP'\], \['ereceipts', 'الإيصالات الإلكترونية'\]\)/.test(SRC));
ok('VIP في مجموعة المبيعات والعملاء', /'payterms', 'carrierspecialty', 'vip'\]\]/.test(SRC));
ok('الإيصالات في مجموعة الحسابات', /'taxclients', 'assets', 'ereceipts'\]\]/.test(SRC));
ok('الراوتر بيرسم الاتنين', /k === 'vip'\) await pageVipUmbrella\(main\)/.test(SRC) && /k === 'ereceipts'\) await pageEReceipts\(main\)/.test(SRC));
ok('صلاحية VIP = نفس السيرفر', /k === 'vip' \? \['operations', 'ops_mgr', 'admin', 'executive', 'sales', 'sales_mgr'\]\.includes\(m\.user\.role\)/.test(SRC));
ok('صلاحية الإيصالات = نفس السيرفر', /k === 'ereceipts' \? \['accountant', 'acc_mgr', 'fin_mgr', 'admin', 'executive', 'sales', 'operations'\]\.includes\(m\.user\.role\)/.test(SRC));

// ---------- الراوتات على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [], SETTINGS = { vip_day_cost_pct: 0.5, vip_min_rating: 3, vip_pay_splits: { deposit: 10, after_load: 50, before_unload: 40 } };
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => SETTINGS, setSetting: (k, v) => { SETTINGS[k] = v; }, DATA_DIR: '/tmp' });
const VU = require('../vipumbrella'), ER = require('../ereceipt');
let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  // VIP
  const j = await VU.route(R({ p: ['vipumbrella', 'job'], method: 'POST', readBody: async () => ({ code: 'VIP-1', client: 'CL-1', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, client_days: 30 }) }));
  ok('حفظ طلب المظلة', last().body.ok === true && last().body.code === 'VIP-1', last().body);
  ok('حفظ الطلب بيتسجل في التدقيق', AUDITS.some((a) => a.a === 'vip_job_save'), AUDITS.map((a) => a.a));
  let e = null; try { await VU.route(R({ p: ['vipumbrella', 'job'], method: 'POST', readBody: async () => ({ client: 'CL-1' }) })); } catch (x) { e = x; }
  ok('طلب من غير كود = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await VU.route(R({ p: ['vipumbrella', 'job'], method: 'POST', readBody: async () => ({ code: 'VIP-1' }) })); } catch (x) { e = x; }
  ok('طلب من غير عميل = bad', e && e.kind === 'bad', e && e.message);

  await VU.route(R({ p: ['vipumbrella', 'bid'], method: 'POST', readBody: async () => ({ job: 'VIP-1', bidder: 'SP-1', price: 10000, payout_days: 10, rating: 4 }) }));
  await VU.route(R({ p: ['vipumbrella', 'bid'], method: 'POST', readBody: async () => ({ job: 'VIP-1', bidder: 'SP-2', price: 9000, payout_days: 45, rating: 4 }) }));
  await VU.route(R({ p: ['vipumbrella', 'bid'], method: 'POST', readBody: async () => ({ job: 'VIP-1', bidder: 'SP-3', price: 8000, payout_days: 10, rating: 1 }) }));
  const rk = await VU.route(R({ p: ['vipumbrella', 'rank'], method: 'GET', req: { url: '/?job=VIP-1' } }));
  const ranked = last().body.ranked || [];
  ok('الترتيب بيرجع العروض المقبولة', ranked.length >= 1, ranked.map((x) => x.bidder));
  ok('العرض اللي تقييمه أقل من الحد بيترفض بسببه', (last().body.rejected || []).some((x) => x.bidder === 'SP-3' && !!x.ar), last().body.rejected);
  ok('تكلفة الحمل بتتزود على السعر لما الصرف يتعدّي أجّل العميل (٤٥ > ٣٠)', ranked.some((x) => x.bidder === 'SP-2' && x.total_cost > x.price), ranked.map((x) => [x.bidder, x.price, x.total_cost]));
  ok('الترتيب بيرجع أجّل العميل', last().body.client_days === 30, last().body.client_days);

  const aw = await VU.route(R({ p: ['vipumbrella', 'award'], method: 'POST', u: { role: 'sales_mgr', username: 's1' }, readBody: async () => ({ job: 'VIP-1', bidder: 'SP-1' }) }));
  ok('الترسية بتحفظ خطة الصرف والتكلفة', last().body.ok === true && !!last().body.payout && last().body.total_cost > 0, last().body);
  ok('الترسية بتغيّر حالة الطلب لـAWARDED', mem.prepare("SELECT status FROM vip_jobs WHERE code='VIP-1'").get().status === 'AWARDED');
  e = null; try { await VU.route(R({ p: ['vipumbrella', 'award'], method: 'POST', u: { role: 'operations', username: 'o1' }, readBody: async () => ({ job: 'VIP-1', bidder: 'SP-1' }) })); } catch (x) { e = x; }
  ok('التشغيل مش مسموح له يترسّي', e && e.kind === 'forbid', e && e.message);
  SETTINGS = { vip_pay_splits: { deposit: 10, after_load: 50, before_unload: 40 } };
  e = null; try { await VU.route(R({ p: ['vipumbrella', 'rank'], method: 'GET', req: { url: '/?job=VIP-1' } })); } catch (x) { e = x; }
  ok('إعدادات المظلة الناقصة = رفض صريح بأسماء المفاتيح', e && e.kind === 'bad' && /vip_day_cost_pct|vip_min_rating/.test(e.message), e && e.message);
  SETTINGS = { vip_day_cost_pct: 0.5, vip_min_rating: 3, vip_pay_splits: { deposit: 10, after_load: 50, before_unload: 40 } };
  e = null; try { await VU.route(R({ p: ['vipumbrella', 'jobs'], method: 'GET', u: { role: 'driver', username: 'd1' } })); } catch (x) { e = x; }
  ok('السواق ممنوع من المظلة', e && e.kind === 'forbid', e && e.message);

  // الإيصالات
  mem.exec(`CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)`);
  mem.exec(`INSERT INTO parties VALUES ('CL-1','شركة العميل')`);
  const is = await ER.route(R({ p: ['ereceipts', 'issue'], method: 'POST', readBody: async () => ({ party: 'CL-1', amount: 5000, method: 'CASH', paid_at: '2026-12-30T10:00:00Z' }) }));
  const num1 = last().body.number;
  ok('إصدار إيصال برقم متسلسل وبصمة', !!num1 && !!last().body.checksum, last().body);
  const is2 = await ER.route(R({ p: ['ereceipts', 'issue'], method: 'POST', readBody: async () => ({ party: 'CL-1', amount: 1000, method: 'BANK', paid_at: '2026-12-30T11:00:00Z' }) }));
  ok('الرقم التالي متسلسل (مش نفس الرقم)', last().body.number !== num1, [num1, last().body.number]);
  const vf = await ER.route(R({ p: ['ereceipts', 'verify'], method: 'GET', req: { url: '/?number=' + encodeURIComponent(num1) } }));
  ok('التحقق بالرقم بيرجّع بصمة مطابقة', last().body.verify && last().body.verify.ok === true && last().body.state === 'ISSUED', last().body.verify);
  const vd = await ER.route(R({ p: ['ereceipts', 'void'], method: 'POST', u: { role: 'accountant', username: 'a1' }, readBody: async () => ({ number: num1, reason: 'غلط في المبلغ' }) }));
  ok('الإلغاء بيحوّل الحالة لـVOID (مش حذف)', last().body.state === 'VOID' && mem.prepare('SELECT state FROM ereceipts WHERE number=?').get(num1).state === 'VOID', last().body);
  ok('الإلغاء بيتسجل في التدقيق بسبب', AUDITS.some((a) => a.a === 'ereceipt_void'), AUDITS.map((a) => a.a));
  const vf2 = await ER.route(R({ p: ['ereceipts', 'verify'], method: 'GET', req: { url: '/?number=' + encodeURIComponent(num1) } }));
  ok('الإيصال الملغي بيفضل موجود وبيتحقق منه', last().body.state === 'VOID' && !!last().body.receipt, last().body.state);
  const ls = await ER.route(R({ p: ['ereceipts', 'list'], method: 'GET', req: { url: '/?party=CL-1' } }));
  ok('القايمة بترجع إيصالات الطرف', last().body.count === 2, last().body.count);
  e = null; try { await ER.route(R({ p: ['ereceipts', 'void'], method: 'POST', u: { role: 'operations', username: 'o1' }, readBody: async () => ({ number: num1 }) })); } catch (x) { e = x; }
  ok('التشغيل مش مسموح له يلغي إيصال', e && e.kind === 'forbid', e && e.message);
  e = null; try { await ER.route(R({ p: ['ereceipts', 'issue'], method: 'POST', readBody: async () => ({ party: 'CL-9', amount: 100 }) })); } catch (x) { e = x; }
  ok('طرف مش مسجل = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await ER.route(R({ p: ['ereceipts', 'issue'], method: 'POST', readBody: async () => ({ party: 'CL-1', amount: 0 }) })); } catch (x) { e = x; }
  ok('مبلغ صفر = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await ER.route(R({ p: ['ereceipts', 'verify'], method: 'GET', req: { url: '/?number=RCP-404' } })); } catch (x) { e = x; }
  ok('رقم مش موجود = nf', e && e.kind === 'nf', e && e.message);

  console.log('\n16-ui-vip-ereceipt-screens: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
