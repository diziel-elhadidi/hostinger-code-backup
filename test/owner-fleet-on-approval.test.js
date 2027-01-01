'use strict';
// test/owner-fleet-on-approval.test.js — OWNER-FLEET-ON-APPROVAL (C-OWNER-FLEET-ON-APPROVAL · قرار محمد M-162 · ١ يناير ٢٠٢٧)
// المالك ياخد صلاحية «الأسطول» لحظة اعتماده، فيضيف عربيته من البوابة من غير ٤٠٣ (UJ-AQO-1).
// المسار كامل: تسجيل من الموقع (POST /api/signup) ⇒ اعتماد الإدارة (onboard.convert) ⇒ POST /api/portal/trucks.
// والمورد العادي مايتأثرش (صلاحياته زي ما هي — PORTAL_PERMS من غير fleet).
const H = require('./_evharness').boot('ownerfleet');

(async () => {
  const OB = require('../onboard');
  const admin = { id: 1, username: 'qa-adm', name: 'QA Admin', role: 'admin' };
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  try { const CG = require('../cargo'); CG.seedIfEmpty(); if (!CG.stdBodyNames().length) { let i = 0; for (const [c, ar, en] of CG.SEED_TRAILERS) H.db.prepare('INSERT OR IGNORE INTO trailer_types (code,name_ar,name_en,active,sort) VALUES (?,?,?,1,?)').run(c, ar, en, ++i); } } catch (e) { }
  const BODY = (require('../cargo').stdBodyNames() || [])[0] || null;

  async function signupAndApprove(name, phone, email, type) {
    const r = await H.call('POST', '/api/signup', { body: { kind: 'supplier', supplier_class: type === 'مورد' ? 'عام' : 'فرد', name, phone, password: 'StrongPass!23456', email } });
    const u = H.db.prepare('SELECT * FROM users WHERE phone=? OR username=?').get(phone, phone);
    const s = u ? H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id) : null;
    let err = null; try { OB.convert(s, { type, supplier_class: type === 'مورد' ? 'عام' : undefined }, admin, bad); } catch (e) { err = e; }
    const u2 = u ? H.db.prepare('SELECT * FROM users WHERE id=?').get(u.id) : null;
    return { r, u: u2, err };
  }

  const own = await signupAndApprove('مالك اعتماد تجربة', '01012340071', 'qa-owner-fleet@example.com', 'مالك فرد');
  H.ok('التسجيل من الموقع والاعتماد عدّوا', !!own.u && !own.err, own.err && own.err.message);
  const perms = own.u ? JSON.parse(own.u.perms || '{}') : {};
  H.ok('المالك المعتمد واخد «الأسطول» لحظة الاعتماد', perms.fleet === true, own.u && own.u.perms);
  H.ok('ولسه واخد فلوسه (accounts) زي قرار ١٥ ديسمبر', perms.accounts === true, own.u && own.u.perms);

  const ck = own.u ? H.sess(own.u.id) : '';
  const hd = { 'x-app-area': 'partner' };
  const add = await H.call('POST', '/api/portal/trucks', { cookie: ck, headers: hd, body: { head_plate: 'ف ل ت 8101', type: 'تريلا ستارة', body_type: BODY, tons: '40', brand: 'مرسيدس', chassis: 'CH-OFA-0001', license_owner_name: 'مالك اعتماد تجربة', head_exp: '2027-10-01', insurance_exp: '2027-09-01' } });
  H.ok('المالك ضاف عربيته من البوابة من غير ٤٠٣', add.status === 200 && add.json && !!add.json.code, add.status + ' ' + String(add.body).slice(0, 200));
  const tr = add.json && add.json.code ? H.db.prepare('SELECT owner1 FROM trucks WHERE code=?').get(add.json.code) : null;
  H.ok('العربية مكتوب عليها المالك', !!tr && String(tr.owner1) === String(own.u && own.u.party), JSON.stringify(tr));

  const sup = await signupAndApprove('مورد اعتماد تجربة', '01012340072', 'qa-supplier-fleet@example.com', 'مورد');
  const sp = sup.u ? JSON.parse(sup.u.perms || '{}') : {};
  H.ok('المورد العادي اتعتمد', !!sup.u && !sup.err, sup.err && sup.err.message);
  H.ok('المورد مااتغيرش: مفيش «أسطول» تلقائي', sp.fleet !== true, sup.u && sup.u.perms);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
