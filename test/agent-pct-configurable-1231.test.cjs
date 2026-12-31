// AGENT-PCT-CONFIG — ٣١ ديسمبر ٢٠٢٦ (أمر main): نسبة الوكيل بقت قابلة للتعديل.
//   إعداد افتراضي للمالك (settings.agent_commission_pct) + تجاوز لكل نقلة (op_split.agent_commission_pct).
//   القيمة المخصوصة (النقلة) تكسب · الإعداد يكسب على الافتراضي · التجاوز بيتسجل في التدقيق ·
//   مجموع (عمولة + تأمين + وكيل) لازم يفضل تحت ١٠٠٪ وإلا OWNER_CUT_OVER_100.
//   الأساس: نموذج ٣١ ديسمبر (المنشور على برود 1476f38209) — الوكيل نسبة من سعر العربية (سعر المالك).
const H = require('./_evharness').boot('agent-pct-1231');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const setS = (k, v) => { if (v == null) D.db.prepare('DELETE FROM settings WHERE k=?').run(k); else D.db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, JSON.stringify(v)); D.bump(); };
const P = 100000, SUP = 100000;

// ١) الافتراضي: ٢٪ من سعر العربية = ٢٬٠٠٠
setS('agent_commission_pct', null);
const a = PL.splitPrice(P, 'single', SUP, 0, null, { operation: 'OP-A' });
assert.strictEqual(r2(a.agent), 2000, 'الافتراضي: وكيل ٢٪ × ١٠٠٬٠٠٠ = ٢٬٠٠٠ — الفعلي ' + a.agent);

// ٢) إعداد المالك: ٥٪ ⇒ الوكيل ٥٬٠٠٠ ونصيب ديزل بيقل بنفس الفرق
setS('agent_commission_pct', 0.05);
const b = PL.splitPrice(P, 'single', SUP, 0, null, { operation: 'OP-B' });
assert.strictEqual(r2(b.agent), 5000, 'إعداد ٥٪ ⇒ وكيل ٥٬٠٠٠ — الفعلي ' + b.agent);
assert.strictEqual(r2(b.dizel_take), r2(a.dizel_take - 3000), 'ديزل قل ٣٬٠٠٠ (الفرق بيروح للوكيل) — الفعلي ' + b.dizel_take);
assert.strictEqual(r2(b.owner_net), r2(a.owner_net), 'نصيب المالك مااتغيرش من نسبة الوكيل');

// ٣) تجاوز النقلة بيكسب على الإعداد: ١٪ ⇒ ١٬٠٠٠
const c = PL.splitPrice(P, 'single', SUP, 0, { agent_pct: 0.01 }, { operation: 'OP-C', by: 'owner_test' });
assert.strictEqual(r2(c.agent), 1000, 'تجاوز النقلة ١٪ ⇒ وكيل ١٬٠٠٠ (مش ٥٬٠٠٠) — الفعلي ' + c.agent);

// ٤) التجاوز بيتسجل في التدقيق
const aud = D.db.prepare("SELECT * FROM audit WHERE action='agent_pct_override' AND code='OP-C' ORDER BY at DESC").get();
let ad = {}; try { ad = JSON.parse(aud.detail); } catch (e) {}
assert.ok(aud, 'فيه سطر تدقيق agent_pct_override للنقلة');
assert.strictEqual(ad.from, 0.05, 'التدقيق سجّل «من» ٥٪ — الفعلي ' + ad.from);
assert.strictEqual(ad.to, 0.01, 'التدقيق سجّل «إلى» ١٪ — الفعلي ' + ad.to);
assert.strictEqual(aud.user, 'owner_test', 'ومين عمله — الفعلي ' + aud.user);

// ٥) مجموع النسب ≥ ١٠٠٪ مرفوض (تأمين ١٣٪ + عمولة ٧٪ + وكيل ٨٥٪)
const d = PL.splitPrice(P, 'single', SUP, 0, { agent_pct: 0.4, comm_pct: 0.4 }, { operation: 'OP-D', insurancePct: 0.45 });
assert.strictEqual(d.ok, false, 'مجموع ٤٥٪ تأمين + ٤٠٪ عمولة + ٤٠٪ وكيل = ١٢٥٪ ⇒ مرفوض');
assert.strictEqual(d.code, 'OWNER_CUT_OVER_100', 'كود الرفض — الفعلي ' + d.code);

// ٦) إعداد بره المدى (٩٠٪) بيتجاهَل ويرجع للافتراضي ٢٪
setS('agent_commission_pct', 0.9);
const e = PL.splitPrice(P, 'single', SUP, 0, null, { operation: 'OP-E' });
assert.strictEqual(r2(e.agent), 2000, 'إعداد بره المدى بيتجاهَل ⇒ ٢٬٠٠٠ — الفعلي ' + e.agent);

// ٧) من طرف النقلة: op_split.agent_commission_pct بيوصل للمحرك
setS('agent_commission_pct', null);
H.ins('operations', { code: 'OP-APC', status: 'جاري التنفيذ' });
TS.setOverride('OP-APC', { admin_fee_pct: 3, diesel_margin_pct: 7, agent_commission_pct: 4, reason: 'اتفاق خاص' }, { username: 'own1', role: 'admin' });
const rr = TS.resolve('OP-APC');
const t = TS.calc(P, rr.pct, 0);
assert.strictEqual(r2(t.agent_commission), 4000, 'تجاوز النقلة ٤٪ ⇒ وكيل ٤٬٠٠٠ — الفعلي ' + t.agent_commission);
const t2 = TS.calc(P, TS.resolve('OP-APC-2').pct, 0);   // نقلة من غير تجاوز ⇒ الافتراضي ٢٪
assert.strictEqual(r2(t2.agent_commission), 2000, 'نقلة من غير تجاوز ⇒ ٢٪ — الفعلي ' + t2.agent_commission);

// ٨) من شاشة الإعدادات الحقيقية: PUT /api/settings ⇒ المحرك بيمشي على القيمة المحفوظة
(async () => {
  const adm = H.user('adm_apc', 'admin');
  const ck = H.sess(adm);
  // النسب المالية للمالك فقط (server.js:3810) — الحساب بيتسجل مالك زي ما بيعمل backupx
  D.db.prepare('INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES(?,?,?,?)').run('adm_apc', 'test', 'test', new Date().toISOString());
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { account_password: 'pw-adm_apc', agent_commission_pct: 0.06 } });
  const meta = await H.call('GET', '/api/meta', { cookie: ck });
  let mb = {}; try { mb = JSON.parse(meta.body); } catch (e) {}
  const shown = mb && mb.settings ? mb.settings.agent_commission_pct : null;
  const g = PL.splitPrice(P, 'single', SUP, 0, null, { operation: 'OP-G' });
  assert.strictEqual(put.status, 200, 'حفظ الإعداد من شاشة الإعدادات = ٢٠٠ — الفعلي ' + put.status + ' ' + String(put.body).slice(0, 140));
  assert.strictEqual(r2(shown), 0.06, 'الشاشة بقت بتعرض ٦٪ — الفعلي ' + JSON.stringify(shown));
  assert.strictEqual(r2(g.agent), 6000, 'والمحرك بيحسب وكيل ٦٬٠٠٠ — الفعلي ' + g.agent);
  console.log('AGENT-PCT-CONFIG PASS ' + JSON.stringify({ def: r2(a.agent), settings: r2(b.agent), override: r2(c.agent), trip: r2(t.agent_commission), via_ui: r2(g.agent) }));
  H.done();
})().catch((e) => { console.log('FAIL — ' + String((e && e.message) || e)); process.exit(1); });
