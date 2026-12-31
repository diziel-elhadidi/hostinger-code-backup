'use strict';
// DEF-273 (UJ-VENDOR-01): مزود الخدمة يسجّل من تطبيق الشريك — نوع عميل محتمل «مزود خدمة» + مصدر مخصص.
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const PJ = require(path.join(root, 'providerjoin.js'));
const meta = fs.readFileSync(path.join(root, 'meta.js'), 'utf8');
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

// ---- التحقق
const LIST = ['قطع غيار', 'سولار', 'زيوت', 'كروت', 'كاوتش', 'تأمين'];
t('اسم قصير مرفوض', PJ.validate({ name: 'أب', phone: '01000000000', specialty: 'سولار' }, LIST).ok === false);
t('تليفون ٦ أرقام مرفوض', PJ.validate({ name: 'ورشة النور', phone: '123456', specialty: 'سولار' }, LIST).ok === false);
t('تليفون ٧–١٥ مقبول', PJ.validate({ name: 'ورشة النور', phone: '0100000000', specialty: 'سولار' }, LIST).ok === true);
t('تخصص إجباري', PJ.validate({ name: 'ورشة النور', phone: '0100000000' }, LIST).ok === false);
t('تخصص بره القايمة مرفوض', PJ.validate({ name: 'ورشة النور', phone: '0100000000', specialty: 'طباخ' }, LIST).ok === false);
t('الرسالة بتسمّي التخصص الغلط', PJ.validate({ name: 'ورشة النور', phone: '0100000000', specialty: 'طباخ' }, LIST).errors.some((e) => e.includes('طباخ')));
t('المسافات في التليفون بتتشال', PJ.validate({ name: 'ورشة النور', phone: '0100 000 0000', specialty: 'سولار' }, LIST).clean.phone === '01000000000');

// ---- الحقول في الميتا
t('مصدر «تطبيق الشريك» في lead_sources', /'تطبيق الشريك'/.test(meta));
t('حقل نوع العميل المحتمل موجود', /F\('lead_kind','نوع العميل المحتمل','select',\{opts:\['عميل','مزود خدمة'\]/.test(meta));
t('المصدر والنوع معرّفين في الموديول', PJ.SOURCE === 'تطبيق الشريك' && PJ.LEAD_KIND === 'مزود خدمة');

// ---- المسار
t('المسار /api/partner/join مربوط', /require\('\.\/providerjoin'\)\.route\(/.test(srv));
t('المسار بيرفض البيانات الغلط', /if \(!r\.ok\) throw bad\(r\.errors\.join/.test(fs.readFileSync(path.join(root, 'providerjoin.js'), 'utf8')));

// ---- تسجيل حقيقي على قاعدة التيست
try {
  const r1 = PJ.submit({ name: 'ورشة النور', phone: '01000000001', specialty: 'قطع غيار', city: 'الإسكندرية' });
  t('التسجيل بيرجّع كود', r1.ok === true && !!r1.code, JSON.stringify(r1));
  const row = require(path.join(root, 'db')).getRow('leads', r1.code) || {};
  t('اتسجل كمزود خدمة', row.lead_kind === 'مزود خدمة', String(row.lead_kind));
  t('المصدر تطبيق الشريك', row.source === 'تطبيق الشريك', String(row.source));
  t('التخصص محفوظ في الملاحظات', String(row.notes || '').includes('قطع غيار'));
  t('المرحلة جديدة', row.stage === 'جديدة', String(row.stage));
  const r2 = PJ.submit({ name: 'ورشة النور تاني', phone: '01000000001', specialty: 'زيوت' });
  t('نفس الموبايل خلال ٢٤ ساعة = مكرر', r2.ok === true && r2.duplicate_of === r1.code, JSON.stringify(r2));
} catch (e) { t('تسجيل حقيقي على قاعدة التيست', false, e.message); }

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
