'use strict';
// HARDCODED-IS-TEST-FILTER-IN-9-PLACES: مفيش فلتر is_test=0 مكتوب بالإيد (من غير تبرير) في الملفات المسجّلة في البند.
const N = require('./_named')('HARDCODED-IS-TEST-FILTER-IN-9-PLACES');
const RAW = /is_test\s*=\s*0|COALESCE\(\s*is_test\s*,\s*0\s*\)\s*=\s*0/;
const ALLOW = /TEST-FILTER|قرار المالك|قرار محمد/;
let seen = 0;
for (const f of ['datagaps.js', 'licinput.js', 'linking.js', 'portal.js', 'server.js', 'site.js', 'truckfile.js']) {
  if (!N.fs.existsSync(N.path.join(N.ROOT, f))) continue;
  seen++;
  const L = N.read(f).split('\n');
  const bad = L.map((l, i) => (RAW.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && !ALLOW.test(l) && !ALLOW.test(L[i - 1] || '')) ? i + 1 : 0).filter(Boolean);
  N.ok(!bad.length, f + ' من غير فلتر إيد', 'سطور ' + bad.join(','));
}
N.ok(seen > 0, 'الملفات موجودة', seen);
N.done();
