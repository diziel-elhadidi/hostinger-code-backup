'use strict';
// MANAGER-SCREEN-404 — /private/manager/index.html كان بيرجّع ٤٠٤ مع إنها في القايمة الجانبية.
const DIR = require('./_drill').mk('p03manager-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const fs = require('node:fs'); const path = require('node:path');
const H = require('./_evharness').boot('p03manager');
const D = H.D;

H.ok(fs.existsSync(path.join(__dirname, '..', 'private', 'manager', 'index.html')), 'MANAGER-SCREEN-404: ملف شاشة المانجر موجود في private/manager/index.html');

(async () => {
  const uid = H.user('mgr_p03', 'ops_mgr');
  const r = await H.call('GET', '/manager/index.html', { cookie: H.sess(uid) });
  H.ok(r.status !== 404, 'MANAGER-SCREEN-404: المسار مابيرجّعش ٤٠٤', r.status);
  H.done();
})();
