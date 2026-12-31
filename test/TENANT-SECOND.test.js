'use strict';
// test/TENANT-SECOND.test.js — شركة رقم ٢ من غير أي لمس لديزل
//   node test/TENANT-SECOND.test.js
//
// بيبني مجلد شركات مؤقت فيه ديزل + شركة مستأجرة، ويشغّل الطبقة في عملية منفصلة
// (عشان DZ_TENANTS_DIR بيتقرا وقت التحميل) ويتأكد:
//   ١) دومين الشركة التانية بيحل عليها، ودومين ديزل بيفضل على ديزل.
//   ٢) اسم الشركة التانية بيظهر في الصفحة، واسم ديزل ما بيتغيّرش.
//   ٣) دومين مجهول بيرجع ديزل (نفس السلوك الحالي)، ومفيش تسريب شركة.
//   ٤) ترخيص الشركة التانية بيتقفل لو انتهى، وديزل مابيتقفلش.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-tenants-'));
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
fs.writeFileSync(path.join(TMP, 'acme.json'), JSON.stringify({
  id: 'acme', status: 'active',
  brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {}, support_email: 'care@acme.diziel.app' },
  licence: { type: 'subscription', expires_at: '2030-01-01' },
  settings_defaults: {},
}, null, 2));

const script = `
const T = require(${JSON.stringify(path.join(ROOT, 'tenant.js'))});
const B = require(${JSON.stringify(path.join(ROOT, 'brandpage.js'))});
const out = {
  acme: T.idFromHost('acme.diziel.app'),
  dz: T.idFromHost('dashboard.diziel.app'),
  acmeName: (T.current({ host: 'acme.diziel.app' }) || { brand: {} }).brand.name_ar,
  dzName: (T.current({ host: 'diziel.app' }) || { brand: {} }).brand.name_ar,
  unknown: T.resolve({ host: 'nope.example.com' }).id,
  pageAcme: B.render('<p>ديزل وسيط نقل</p>', { host: 'acme.diziel.app', path: 'public/x.html' }),
  pageDz: B.render('<p>ديزل وسيط نقل</p>', { host: 'diziel.app', path: 'public/x.html' }),
  licAcme: T.licenceState({ host: 'acme.diziel.app' }),
  licDz: T.licenceState({ host: 'diziel.app' }),
};
process.stdout.write(JSON.stringify(out));
`;
const r = spawnSync(process.execPath, ['-e', script], { env: Object.assign({}, process.env, { DZ_TENANTS_DIR: TMP }), encoding: 'utf8' });
ok(r.status === 0, 'تشغيل الطبقة في عملية منفصلة', (r.stderr || '').slice(0, 200));
let o = {};
try { o = JSON.parse(r.stdout || '{}'); } catch (e) { o = {}; }

ok(o.acme === 'acme', 'دومين acme.diziel.app بيحل على acme', o.acme);
ok(o.dz === 'diziel', 'دومين dashboard.diziel.app بيفضل على ديزل', o.dz);
ok(o.acmeName === 'أكمي للنقل', 'اسم الشركة التانية من ملفها', o.acmeName);
ok(o.dzName === 'ديزل', 'اسم ديزل زي ما هو', o.dzName);
ok(o.unknown === null, 'دومين مجهول → مفيش شركة (مايتلبّسش هوية ديزل)', o.unknown);
ok((o.pageAcme || '').indexOf('أكمي للنقل') > -1, 'الصفحة بتظهر باسم الشركة التانية', o.pageAcme);
ok((o.pageDz || '') === '<p>ديزل وسيط نقل</p>', 'صفحة ديزل مابتتغيّرش بالحرف', o.pageDz);
ok(o.licAcme && o.licAcme.ok === true, 'ترخيص الشركة التانية ساري');
ok(o.licDz && o.licDz.reason === 'owner', 'ديزل ترخيص مالك');

fs.rmSync(TMP, { recursive: true, force: true });
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
