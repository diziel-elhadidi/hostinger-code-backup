'use strict';
// ============================================================================
// test/contract-snapshot-lock.test.js — CONTRACT-SNAPSHOT-LOCK
//   العيب: العقد بيتطبع من قالب حيّ (`contract_templates.terms_json`)، والسناب شوت اللي بيتحفظ
//   وقت طلب التوقيع كان نسخة من **أعمدة العقد بس** — من غير بنود القالب.
//   يعني تعديل القالب بعد كده بيغيّر العقد الموقّع، والبصمة ما بتتحركش.
//   الحل: السناب شوت بياخد نسخة كاملة من بنود القالب وقت الإرسال — مش مرجع.
//   node test/contract-snapshot-lock.test.js
// ============================================================================
const D0 = require('./_drill').mk('ctrlock');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const CT = require('../ctrtpl');
    const CS = require('../contractsign');
    CT.ensure(); CS.ensure();
    // قالب فيه بند واضح
    const tpl = D.db.prepare('SELECT * FROM contract_templates ORDER BY id LIMIT 1').get();
    ok('٠) فيه قالب', !!tpl, JSON.stringify(tpl && tpl.id));
    D.db.prepare('UPDATE contract_templates SET terms_json=? WHERE id=?').run(JSON.stringify(['بند أول — النسخة القديمة']), tpl.id);

    // عقد بانتظار التوقيع
    D.db.prepare("INSERT INTO client_contracts (party_code, kind, status, price, price_cur, contract_no, template_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run('CL-CT1', 'نقل', 'بانتظار العميل', 1000, 'EGP', 'CTR-LOCK-1', tpl.id, new Date().toISOString());
    const row = D.db.prepare("SELECT * FROM client_contracts WHERE contract_no='CTR-LOCK-1'").get();

    // ١) السناب شوت فيه بنود القالب وقت الإرسال
    const snap = CS.snapshotOf(row);
    ok('١) السناب شوت فيه بنود القالب', !!!!snap.__template && /النسخة القديمة/.test(JSON.stringify((snap.__template || {}).terms)), JSON.stringify(snap.__template || null));

    // ٢) التوقيع: بنعمل صف توقيع مفتوح بالسناب شوت ده (زي start)
    const hash = CS.hashOf(snap);
    D.db.prepare("INSERT INTO contract_signatures (contract_id, contract_no, party_code, doc_version, snapshot, snapshot_hash, method, status) VALUES (?,?,?,?,?,?,'otp','signed')")
      .run(row.id, row.contract_no, row.party_code, 'v1', JSON.stringify(snap), hash);

    // ٣) القالب بيتغيّر بعد التوقيع
    D.db.prepare('UPDATE contract_templates SET terms_json=?, updated_at=? WHERE id=?').run(JSON.stringify(['بند أول — النسخة الجديدة']), new Date().toISOString(), tpl.id);

    // ٤) السناب شوت الموقّع مايتحركش
    const saved = D.db.prepare('SELECT snapshot, snapshot_hash FROM contract_signatures WHERE contract_id=? ORDER BY id DESC LIMIT 1').get(row.id);
    const savedSnap = JSON.parse(saved.snapshot) || {};
    ok('٤) السناب شوت الموقّع لسه النسخة القديمة', /النسخة القديمة/.test(JSON.stringify((savedSnap.__template || {}).terms)) && !/النسخة الجديدة/.test(JSON.stringify((savedSnap.__template || {}).terms)), JSON.stringify((savedSnap.__template || {}).terms));
    ok('٤) البصمة المحفوظة ما اتغيّرتش', saved.snapshot_hash === hash, saved.snapshot_hash + ' vs ' + hash);

    // ٥) تغيير القالب بيتكشف في البصمة الحالية (يعني توقيع جديد بنفس الكود كان هيترفض 409)
    ok('٥) البصمة الحالية اختلفت بعد تغيير القالب', CS.currentHash(row.id) !== hash, 'same hash — تعديل القالب مش داخل البصمة');

    // ٦) عقد بلا قالب: مايكسرش
    D.db.prepare("UPDATE client_contracts SET template_id=NULL WHERE id=?").run(row.id);
    const snap2 = CS.snapshotOf(D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(row.id));
    ok('٦) عقد بلا template_id لسه بيطلع سناب شوت', !!snap2 && typeof snap2 === 'object' && !!snap2.__template, JSON.stringify(Object.keys(snap2 || {}).slice(0, 3)));

    console.log('contract-snapshot-lock: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
