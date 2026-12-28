'use strict';
// CONTRACT-SNAPSHOT-LOCK — سناب شوت العقد عند «بانتظار العميل» + قفل القوالب بعده.
const D0 = require('./_drill').mk('g3actrlock');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CONTRACT-SNAPSHOT-LOCK: ' + l); } else { fail++; console.log('x CONTRACT-SNAPSHOT-LOCK: ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } };
(async () => {
  try {
    const D = require('../db');
    const CT = require('../ctrtpl');
    const CS = require('../contractsign');
    CT.ensure(); CS.ensure();
    const tpl = D.db.prepare('SELECT * FROM contract_templates ORDER BY id LIMIT 1').get();
    ok('فيه قالب', !!tpl);
    D.db.prepare('UPDATE contract_templates SET terms_json=? WHERE id=?').run(JSON.stringify(['بند أول — النسخة القديمة']), tpl.id);
    D.db.prepare("INSERT INTO client_contracts (party_code, kind, status, price, price_cur, contract_no, template_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run('CL-G3A', 'نقل', 'بانتظار العميل', 1000, 'EGP', 'CTR-G3A-1', tpl.id, new Date().toISOString());
    const row = D.db.prepare("SELECT * FROM client_contracts WHERE contract_no='CTR-G3A-1'").get();
    const snap = CS.snapshotOf(row);
    ok('السناب شوت فيه بنود القالب وقت الإرسال', !!snap && !!snap.__template && /النسخة القديمة/.test(JSON.stringify(snap.__template.terms || '')));
    const hash = CS.hashOf(snap);
    D.db.prepare("INSERT INTO contract_signatures (contract_id, contract_no, party_code, doc_version, snapshot, snapshot_hash, method, status) VALUES (?,?,?,?,?,?,'otp','signed')")
      .run(row.id, row.contract_no, row.party_code, 'v1', JSON.stringify(snap), hash);
    D.db.prepare('UPDATE contract_templates SET terms_json=?, updated_at=? WHERE id=?').run(JSON.stringify(['بند أول — النسخة الجديدة']), new Date().toISOString(), tpl.id);
    const saved = D.db.prepare('SELECT snapshot, snapshot_hash FROM contract_signatures WHERE contract_id=? ORDER BY id DESC LIMIT 1').get(row.id);
    const savedSnap = JSON.parse(saved.snapshot) || {};
    ok('السناب شوت الموقّع ما اتحركش بعد تغيير القالب', /النسخة القديمة/.test(JSON.stringify((savedSnap.__template || {}).terms)) && !/النسخة الجديدة/.test(JSON.stringify((savedSnap.__template || {}).terms)));
    ok('البصمة المحفوظة ما اتغيّرتش', saved.snapshot_hash === hash);
    ok('البصمة الحالية اختلفت بعد تغيير القالب', CS.currentHash(row.id) !== hash);
    console.log('g3a-CONTRACT-SNAPSHOT-LOCK: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('x CONTRACT-SNAPSHOT-LOCK: الفحص وقع — ' + String(e && e.message).slice(0, 200)); process.exit(1); }
})();
