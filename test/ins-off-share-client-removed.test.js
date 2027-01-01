'use strict';
// ============================================================================
// test/ins-off-share-client-removed.test.js — ins_off_share='client' اتشالت (قرار محمد ١ يناير ٢٠٢٧)
//   القرار: العميل بيدفع ١٠٣٪ في **كل** الحالات. القيمة `client` بتتشال من الإعدادات نهائيًا،
//   ولو حد بعتها النظام **يرفضها برسالة واضحة** — مش يتجاهلها ويمشي.
//   قبل الإصلاح: `client` كانت قيمة مقبولة في moneyrule.js:75، وفيها الـ١٣٪ بتختفي خالص
//   (لا للمالك ولا لديزل) فالعميل بيدفع ٩٠٪ بدل ١٠٣٪.
//   node test/ins-off-share-client-removed.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('insclient');
const D = H.D;
const MR = require(path.join(__dirname, '..', 'moneyrule'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const CFG = (share) => ({ owner: 0.8, diesel: 0.08, admin: 0.03, ins_reserve: 0.13, agent: 0.02, vat: 0.14, ins_off: true, ins_mode: 'percent', ins_off_share: share });

const P = 103000, OWNER = 80000;   // النموذج المعتمد: مالك ٨٠٬٠٠٠ ⇒ أساس ١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠

// ١) القيمة client ⇒ رفض صريح بكود ورسالة، ومن غير أي أرقام
const a = MR.split(P, OWNER, { cfg: CFG('client'), hasAgent: true });
ok(!!a && a.ok === false, '١) ins_off_share=client ⇒ الحساب بيترفض', a && { ok: a.ok, code: a.code });
ok(!!a && a.code === 'INS_OFF_SHARE_CLIENT_REMOVED', '٢) الكود INS_OFF_SHARE_CLIENT_REMOVED', a && a.code);
ok(!!a && /client/.test(String(a.message || '')) && /١٠٣|103/.test(String(a.message || '')), '٣) الرسالة بتقول إن client اتشالت والعميل ١٠٣٪', a && a.message);
ok(!!a && a.rule_client === undefined && a.pre_vat === undefined && a.invoice === undefined, '٤) مفيش أرقام في نتيجة الرفض', a && Object.keys(a));

// ٥) diesel (الافتراضي) ⇒ بيعدّي والعميل ١٠٣٪
const b = MR.split(P, OWNER, { cfg: CFG('diesel'), hasAgent: true });
ok(!!b && b.ok === true, '٥) ins_off_share=diesel ⇒ بيعدّي', b && b.code);

// ٧) owner ⇒ بيعدّي والعميل ١٠٣٪ برضه
const c = MR.split(P, OWNER, { cfg: CFG('owner'), hasAgent: true });
ok(!!c && c.ok === true, '٧) ins_off_share=owner ⇒ بيعدّي', c && c.code);

// ٩) الإعدادات: كتابة client من setSetting بترفض برسالة واضحة (مش بتتجاهل)
let threw = null;
try { D.setSetting('ins_off_share', 'client', 'qa'); } catch (e) { threw = e; }
ok(!!threw, '٩) setSetting(ins_off_share=client) بيرمي', threw && threw.message);
ok(!!threw && /client/.test(String(threw.message || '')) && /١٠٣|103/.test(String(threw.message || '')), '١٠) رسالة الرفض واضحة', threw && threw.message);
ok(!!threw && threw.status === 400, '١١) الرفض ٤٠٠', threw && threw.status);

// ١٢) ومفيش كتابة حصلت — القيمة القديمة ما اتغيّرتش
const after = (() => { try { return D.getSettings().ins_off_share; } catch (e) { return undefined; } })();
ok(after !== 'client', '١٢) القيمة في القاعدة مش client', after);

// ١٣) القيم المتاحة بتتكتب عادي
let okWrite = null;
try { D.setSetting('ins_off_share', 'owner', 'qa'); okWrite = D.getSettings().ins_off_share; } catch (e) { okWrite = 'THREW ' + e.message; }
ok(okWrite === 'owner', '١٣) كتابة owner بتنجح', okWrite);

// ١٤) قيمة قديمة client محفوظة في القاعدة (من قبل القرار) ⇒ الحساب يرفض برضه، مش يحسب ٩٠٪
try { D.db.prepare("INSERT INTO settings(k,v) VALUES('ins_off_share','\"client\"') ON CONFLICT(k) DO UPDATE SET v='\"client\"'").run(); } catch (e) { }
D.bump();
const d2 = (() => { try { return MR.split(P, OWNER, { hasAgent: true }); } catch (e) { return { ok: false, code: 'THREW', message: e.message }; } })();
ok(!!d2 && d2.ok === false && d2.code === 'INS_OFF_SHARE_CLIENT_REMOVED', '١٤) قيمة client قديمة في القاعدة ⇒ رفض في الحساب كمان', d2 && { ok: d2.ok, code: d2.code });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
