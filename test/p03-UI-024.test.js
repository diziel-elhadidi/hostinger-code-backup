'use strict';
// UI-024 — تتبع بالمشاركة: /w/<token> و/track/<code> بيخدموا من private/trackpub.html.
const DIR = require('./_drill').mk('p03ui024-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const fs = require('node:fs'); const path = require('node:path');
const H = require('./_evharness').boot('p03ui024');
const D = H.D;

H.ok(fs.existsSync(path.join(__dirname, '..', 'private', 'trackpub.html')), 'UI-024: private/trackpub.html موجود في الشجرة (كان مش موجود في git)');

(async () => {
  const r2 = await H.call('GET', '/track/CODE1', {});
  H.ok(r2.status !== 404, 'UI-024: /track/<code> مابيرجّعش ٤٠٤', r2.status);
  H.done();
})();
