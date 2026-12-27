'use strict';
// ============================================================================
// SEC-FIXES (جزء sheet-key) — عمر مفتاح تصدير الشيت ظاهر في /api/sheet-key
//   مفتاح ثابت من سنة = وصول دائم لكل تصدير الشيت؛ الرد بقى فيه keyAge:
//   changed_at · age_days · stale (بعد ٩٠ يوم) · max_days.
//   الإصلاح: 62761c63 · الأب: 62761c63^
// ============================================================================
const H = require('./_evharness').boot('sheetkey');
let pass = 0, fail = 0;
const CODE = 'SEC-FIXES';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const body = (r) => { let b = (r && (r.body || r.json)) || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } return b; };
(async () => {
  try {
    const uid = H.user('qa-owner', 'admin');
    const ck = H.sess(uid);
    const D = require('../db');
    D.db.prepare("INSERT OR IGNORE INTO owner_accounts (username) VALUES ('qa-owner')").run();
    const old = new Date(Date.now() - 100 * 864e5).toISOString().replace('T', ' ').slice(0, 19);
    const acols = D.db.prepare('PRAGMA table_info(audit)').all().map((c) => c.name);
    const ucol = acols.includes('username') ? 'username' : (acols.includes('user') ? 'user' : acols[1]);
    D.db.prepare('INSERT INTO audit (' + ucol + ', action, entity, code, at) VALUES (?,?,?,?,?)').run('qa-owner', 'sheet_key_rotate', 'settings', '', old);
    const r = await H.call('GET', '/api/sheet-key', { cookie: ck });
    const b = body(r);
    ok('المسار بيرد ٢٠٠ للمالك', r && r.status === 200, { status: r && r.status, keys: Object.keys(b).slice(0, 6) });
    ok('الرد فيه عمر المفتاح (age_days)', typeof b.age_days === 'number', b.age_days);
    ok('مفتاح من ١٠٠ يوم = stale', b.stale === true, { stale: b.stale, age_days: b.age_days });
    ok('والحد الأقصى ٩٠ يوم', +b.max_days === 90, b.max_days);
    ok('وآخر تدوير ظاهر في الرد', !!b.changed_at, b.changed_at);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
