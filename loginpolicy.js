'use strict';
// سياسة أول دخول (قرار المالك — عبر Main، 2026-12-06): إيميل واحد بس مسموح له ياخد حساب مدير النظام/المالك من أول دخول.
// أي إيميل آخر لا يأخذ أدمن من أول دخول، ولا يُضاف إيميل آخر إلى القائمة إلا بتعديل صريح لهذا الملف.
// الملف: <DATA_DIR>/login-policy.json — سطر لكل إيميل مسموح في bootstrap_emails.
const fs = require('node:fs'), path = require('node:path');
const D = require('./db');
const FILE = path.join(D.DATA_DIR, 'login-policy.json');
const DEFAULT = { bootstrap_emails: ['diziel.eg@gmail.com'], note: 'تعديل هذا الملف = الموافقة الصريحة الوحيدة لإضافة إيميل. سطر واحد لكل إيميل في bootstrap_emails.', updated_at: null };
function read() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const list = (Array.isArray(j.bootstrap_emails) ? j.bootstrap_emails : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
    if (list.length) return Object.assign({}, DEFAULT, j, { bootstrap_emails: list });
  } catch (e) { }
  return DEFAULT;
}
function ensure() { try { if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, JSON.stringify(Object.assign({}, DEFAULT, { created_at: new Date().toISOString() }), null, 2)); } catch (e) { } }
ensure();
const list = () => read().bootstrap_emails;
const ok = (email) => { const e = String(email || '').trim().toLowerCase(); return !!e && list().includes(e); };
module.exports = { FILE, read, ensure, list, ok, bootstrapOk: ok };
