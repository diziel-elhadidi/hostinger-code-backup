// TEST-FILTER-ALL: سكريبت توليد HTML محلي — ليس مسار مستخدم.
process.env.DATA_DIR = process.env.HOME + '/domains/test.diziel.app/ops-data';
const fs = require('node:fs'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
const bol = require('./bol');
const b = db.prepare('SELECT * FROM bols WHERE bol_no=?').get('DZL-2026-000004');
const sigs = db.prepare('SELECT * FROM bol_signatures WHERE bol_id=? ORDER BY id').all(b.id).map(s => ({ role: s.role, name: s.signer_name, at: s.signed_at, method: s.method }));
const withSigs = Object.assign({}, b, { signatures: sigs });
const live = bol.liveExtras(b.op_code, b.snapshot, b.id, sigs);
fs.mkdirSync('/tmp/bolpdf', { recursive: true });
for (const copy of ['client', 'carrier']) {
  const html = bol.printHtml(withSigs, copy, { gate: false, lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false, fontPath: 'file:///tmp/bol2/fonts', baseUrl: 'https://test.diziel.app', live });
  fs.writeFileSync('/tmp/bolpdf/' + copy + '.html', html);
  console.log(copy, 'bytes', html.length, 'version', b.version);
}
