'use strict';
// تحميل nodejs/.env فوق متغيرات البيئة. على التيست القيمة في .env هي المرجع،
// عشان نقل الأسرار من .htaccess يحصل من غير ما القيمة القديمة تغلبه.
const fs = require('node:fs'); const path = require('node:path');
try {
  const p = path.join(__dirname, '.env');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) { if (e && e.code !== 'ENOENT') throw e; }
