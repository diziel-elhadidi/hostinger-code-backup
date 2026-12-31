'use strict';
/* TENANT-META-CACHE — الشركة جزء من مفتاح كاش /api/meta
   node test/TENANT-META-CACHE.test.js
   اللي بيتأكد منه: نفس المستخدم/الدور في شركتين ⇒ مفتاحين مختلفين ⇒ مفيش رد بيتقدّم
   لشركة تانية · الدومين المجهول مابيتشاركش مع أي شركة · مسح كاش المستخدم لسه شغال. */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-mc-'));
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
fs.writeFileSync(path.join(TMP, 'acme.json'), JSON.stringify({ id: 'acme', brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {} }, licence: { type: 'subscription', expires_at: '2030-01-01' } }));
process.env.DZ_TENANTS_DIR = TMP;

const MC = require('../metacache');
const u = { id: 7, role: 'admin', totp_enabled: 1 };
const base = u.id + '|' + u.role + '|' + 1 + '|' + 'v42';

const kDz = MC.withTenant(base, 'diziel.app');
const kAc = MC.withTenant(base, 'acme.diziel.app');
const kX = MC.withTenant(base, 'nope.example.com');

ok(kDz !== kAc, 'نفس المستخدم في شركتين ⇒ مفتاحين مختلفين', kDz + ' / ' + kAc);
ok(MC.tenantOf('diziel.app') === 'diziel', 'دومين ديزل → diziel');
ok(MC.tenantOf('acme.diziel.app') === 'acme', 'دومين الشركة التانية → acme');
ok(MC.tenantOf('') === '-', 'دومين فاضي → - (نداء داخلي)');
ok(MC.tenantOf('nope.example.com') !== 'diziel', 'دومين مجهول مابيرجعش ديزل');
ok(kX.endsWith('|t=?host:nope.example.com'), 'دومين مجهول بياخد مفتاحه هو، ومابيتشاركش مع أي شركة', kX);
ok(kDz.startsWith(String(u.id) + '|'), 'المفتاح لسه بيبدأ بـu.id (مسح كاش المستخدم شغال)', kDz);

// محاكاة الكاش: ردّين مختلفين، كل واحد بياخد بتاعه
const CACHE = new Map();
CACHE.set(kDz, { str: 'META-DIZIEL' });
CACHE.set(kAc, { str: 'META-ACME' });
ok(CACHE.get(kDz).str === 'META-DIZIEL', 'شركة ديزل بتاخد ردّها');
ok(CACHE.get(kAc).str === 'META-ACME', 'الشركة التانية بتاخد ردّها');
ok(CACHE.get(MC.withTenant(base, 'acme.diziel.app')).str === 'META-ACME', 'طلب تاني لنفس الشركة بياخد نفس ردّها (الكاش شغال)');
ok(CACHE.get(kX) === undefined, 'دومين مجهول مابياخدش رد شركة تانية');

fs.rmSync(TMP, { recursive: true, force: true });
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
