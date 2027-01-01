'use strict';
// PERMS-2-AXLE — صف محور بحد = ٠ معناه «الحد مش متقرر»: تنبيه limit_unknown مع السعر، مش «بلا حد»
// الكود: pricing.js:687 (limitUnknown) · pricing.js:705-708 (الحقن في النتيجة)
const path = require('node:path'); const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('axle2');
let pass = 0, fail = 0; const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const PR = require(path.join(ROOT, 'pricing.js'));
const base = { from: 'القاهرة', to: 'أسيوط', km: 400, truck_type: 'تريلا' };
const cfgWith = (maxTons, policy) => Object.assign({}, PR.defaults(), {
  axles: { on: true, options: [{ n: 3, label: '٣ محاور', max_tons: maxTons, mult: 1, add: 0 }] },
  policy: Object.assign({}, (PR.defaults().policy || {}), policy || {}),
});

// ١) حد = ٠ ⇒ «مش متقرر» ⇒ تنبيه مع السعر
{ const a = PR.quote(cfgWith(0), Object.assign({}, base, { tons: 20, axles: 3 }));
  ok(a.limit_unknown === true, '١) صف محور بحد ٠ بيطلّع limit_unknown', a.limit_unknown);
  ok(/مش متقرر/.test(String(a.limit_unknown_reason || '')), '٢) السبب بيقول «مش متقرر»', a.limit_unknown_reason);
  ok(a.price > 0, '٣) والسعر بيتحسب برضه (تنبيه مش منع)', a.price); }

// ٢) من غير محور: مفيش تنبيه
{ const b = PR.quote(cfgWith(0), Object.assign({}, base, { tons: 20 }));
  ok(!b.limit_unknown, '٤) طلب من غير اختيار محور: مفيش limit_unknown', b.limit_unknown); }

// ٣) حد متقرر (٣٠ طن) وحمولة ٢٠ ⇒ مفيش تنبيه، والحد ظاهر
{ const c = PR.quote(cfgWith(30), Object.assign({}, base, { tons: 20, axles: 3 }));
  ok(!c.limit_unknown, '٥) حد متقرر: مفيش limit_unknown', c.limit_unknown);
  ok(+c.max_tons === 30, '٦) الحد المتقرر ظاهر في النتيجة', c.max_tons); }

// ٤) الحد المتقرر بيتطبق: حمولة فوقه + block_over ⇒ رفض
{ let th = null; try { PR.quote(cfgWith(30, { block_over: true }), Object.assign({}, base, { tons: 40, axles: 3 })); } catch (e) { th = e; }
  ok(!!th, '٧) حمولة ٤٠ على حد ٣٠ مع block_over بتترفض', th ? String(th.message || th).slice(0, 80) : null); }

// ٥) الحد = ٠ مابيمنعش حتى مع block_over — لأن مفيش حد يتطبق
{ let th = null, d = null; try { d = PR.quote(cfgWith(0, { block_over: true }), Object.assign({}, base, { tons: 60, axles: 3 })); } catch (e) { th = e; }
  ok(!th && d && d.price > 0, '٨) حد ٠ + block_over: مفيش رفض، تنبيه بس', th ? String(th.message || th) : (d && d.limit_unknown)); }

// ٦) التنبيه بيعدي من quote لصيغة الرد (portalquote/pricing.js:767)
{ const e = PR.quote(cfgWith(0), Object.assign({}, base, { tons: 20, axles: 3 }));
  const shaped = PR.shape ? PR.shape(e) : null;
  ok(!PR.shape || (shaped && shaped.limit_unknown === true), '٩) التنبيه بيفضل في الرد الموجّه', shaped && shaped.limit_unknown); }

console.log('RESULT PERMS-2-AXLE pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) {}
process.exit(fail ? 1 : 0);
