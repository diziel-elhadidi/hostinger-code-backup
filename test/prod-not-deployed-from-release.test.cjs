'use strict';
// PROD-NOT-DEPLOYED-FROM-RELEASE: الـsha اللايف مش على أي فرع إطلاق
const N = require('./_named')('PROD-NOT-DEPLOYED-FROM-RELEASE');
const { execFileSync } = require('node:child_process');
const https = require('node:https');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const get = (url) => new Promise((res, rej) => { https.get(url, (r) => { let b = ''; r.on('data', (c) => b += c); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej); });
(async () => {
  const v = await get('https://dashboard.diziel.app/api/version');
  const sha = JSON.parse(v.body || '{}').v || '';
  N.ok(/^[0-9a-f]{40}$/.test(sha), 'sha برود مقروء', sha);
  let out = '';
  try { out = execFileSync('git', ['branch', '-r', '--contains', sha], { cwd: ROOT, encoding: 'utf8' }); } catch (e) { out = ''; }
  const all = out.split('\n').map((x) => x.replace(/^\*?\s+/, '').replace('origin/', '').trim()).filter(Boolean);
  const release = all.filter((b) => /release/i.test(b) && !/^archive\//.test(b));
  console.log('BRANCHES ' + JSON.stringify(all));
  console.log('RELEASE ' + JSON.stringify(release));
  N.ok(all.length > 0, 'الـsha موجود على فروع', all.length);
  N.ok(release.length === 0, 'مفيش فرع إطلاق شايل الـsha اللايف', release);
  N.done();
})();
