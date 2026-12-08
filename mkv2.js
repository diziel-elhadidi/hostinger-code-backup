// تحذير: السكربت ده بيحدد DATA_DIR على قاعدة التيست (test.diziel.app/ops-data) بالإيد. متشغّلوش على الرئيسي إلا وأنت قاصد، وعدّل المسار الأول.
process.env.DATA_DIR = process.env.HOME + '/domains/test.diziel.app/ops-data';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
const bol = require('./bol');

const OP = 'OP-2026-003', BOLNO = 'DZL-2026-000004';
const row = db.prepare('SELECT * FROM operations WHERE code=?').get(OP);
const b = db.prepare('SELECT * FROM bols WHERE bol_no=?').get(BOLNO);
const snap = bol.buildSnapshot(row, {});
// v2: السعر المتفق عليه + المستلم
const res = bol.bumpVersion(b.id, { snapshot: snap, changeNote: 'v2 — سعر العميل = السعر المتفق عليه في العرض (14,000) + حقول المستلم' }, 'tst.web-admin');
console.log('bumped ->', res && res.bol_no, 'v' + (res && res.version), 'verify', res && res.verify_code);

const fresh = db.prepare('SELECT * FROM bols WHERE id=?').get(b.id);
const sigs = db.prepare('SELECT * FROM bol_signatures WHERE bol_id=? ORDER BY id').all(b.id).map(s => ({ role: s.role, name: s.signer_name, at: s.signed_at, method: s.method }));
const withSigs = Object.assign({}, fresh, { signatures: sigs });
const live = bol.liveExtras(fresh.op_code, fresh.snapshot, fresh.id, sigs);

const out = '/tmp/bolpdf'; fs.mkdirSync(out, { recursive: true });
for (const copy of ['client', 'carrier']) {
  const html = bol.printHtml(withSigs, copy, { gate: false, lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false, fontPath: 'file:///tmp/bol2/fonts', baseUrl: 'https://test.diziel.app', live });
  fs.writeFileSync(path.join(out, copy + '.html'), html);
  const gate = bol.printHtml(withSigs, copy, { gate: true, lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false, fontPath: '/fonts', baseUrl: 'https://test.diziel.app', live });
  console.log(copy, 'html bytes', html.length, '| gate reasons:', bol.gateReasons(JSON.parse(fresh.snapshot), { lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false }).length);
}
console.log('money:', JSON.stringify(JSON.parse(fresh.snapshot).money));
console.log('receiver:', JSON.stringify(JSON.parse(fresh.snapshot).parties.receiver));
