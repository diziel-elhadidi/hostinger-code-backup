'use strict';
// scripts/revoke-dangling-doc-requests.js — DOC-ACCESS-FK-DANGLING (٣١ ديسمبر ٢٠٢٦)
// صفوف في document_access_requests بتشاور على مرفق مش موجود (داتا برود نفسها).
// القرار (main): تتعلّم revoked بسبب attachment_deleted — مش بتتحذف. الرجوع سطر واحد.
// التشغيل: node scripts/revoke-dangling-doc-requests.js          (معاينة)
//          node scripts/revoke-dangling-doc-requests.js --write  (تنفيذ)
const D = require('../db');
const WRITE = process.argv.includes('--write');
const rows = D.db.prepare("SELECT r.id, r.attachment_id, r.status FROM document_access_requests r LEFT JOIN attachments a ON a.id=r.attachment_id WHERE a.id IS NULL").all();
console.log('dangling=' + rows.length + ' · open=' + rows.filter((r) => r.status === 'pending' || r.status === 'approved').length);
if (!rows.length) process.exit(0);
if (!WRITE) { console.log('معاينة بس. للتنفيذ: --write'); process.exit(0); }
const st = D.db.prepare("UPDATE document_access_requests SET status='revoked', revoked_at=datetime('now'), decision_note=TRIM(COALESCE(decision_note,'')||' attachment_deleted') WHERE id=?");
let n = 0;
D.tx(() => { for (const r of rows) { n += st.run(r.id).changes; } });
console.log('revoked=' + n);
