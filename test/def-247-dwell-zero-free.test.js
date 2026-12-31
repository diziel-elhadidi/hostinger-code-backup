'use strict';
// DEF-247 (UJ-LOAD-06) — احتساب العطلة بالبلوكات، وصفر انتظار مجاني (قرار محمد ٣١ ديسمبر ٢٠٢٦).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };

const meta = fs.readFileSync(path.join(root, 'meta.js'), 'utf8');
const portal = fs.readFileSync(path.join(root, 'portal.js'), 'utf8');
const comp = fs.readFileSync(path.join(root, 'compute.js'), 'utf8');

// ١) الافتراضيات: صفر مجاني
t('meta: free_load_hours = 0', /free_load_hours:\s*0\b/.test(meta));
t('meta: free_unload_hours = 0', /free_unload_hours:\s*0\b/.test(meta));
t('meta: مفيش ٦ افتراضي في الساعات المجانية', !/free_(load|unload)_hours:\s*6\b/.test(meta));
t('portal: fallback صفر مش ٦', /free_load_hours == null \? 0 :/.test(portal) && /free_unload_hours == null \? 0 :/.test(portal));
t('portal: مفيش ٦ في الساعات المجانية', !/free_(load|unload)_hours == null \? 6 :/.test(portal));

// ٢) البلوكات: أي انتظار موجب يفتح بلوك (dayUp) والسماح الافتراضي صفر
t('compute: dayUp بيفتح بلوك على أي موجب', /const dayUp = \(n\) => n <= 0 \? 0 : Math\.ceil\(n - 1e-9\)/.test(comp));
t('compute: السماح بيقرا من الحقول وافتراضيه صفر', /const detFree = \(x, side\) =>/.test(comp) && /N\(x\.det_free_load\)/.test(comp));
t('compute: العطلة بتتجمّع على الجانبين', /detDays\(o, o\.det_load_days, o\.det_unload_days\)/.test(comp));

// ٣) سعر البلوك من الإعدادات مش من الكود
const num = (k) => { const m = new RegExp(k + ':\\s*(\\d+)').exec(meta); return m ? Number(m[1]) : null; };
t('الإعدادات فيها حجم البلوك وسعره', num('dwell_block_hours') != null && num('dwell_block_fee_egp') != null);
t('حجم البلوك ٦ ساعات وسعره ٥٠٠ (إعداد محمد)', num('dwell_block_hours') === 6 && num('dwell_block_fee_egp') === 500, String(num('dwell_block_hours')) + '/' + String(num('dwell_block_fee_egp')));

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
