'use strict';
const fs = require('fs');
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
const a = "  if (p[0] === 'health') return send(res, 200, { ok: true });";
const b = "  if (p[0] === 'health') return require('./health').serve({ req, res, send, url, D, PUB, appDir: __dirname, adminOf: () => { try { const u = getUser(req); return !!(u && u.role === 'admin'); } catch (e) { return false; } } });";
if (s.indexOf(a) < 0) { console.log('ANCHOR_MISSING'); process.exit(1); }
if (s.split(a).length - 1 !== 1) { console.log('ANCHOR_NOT_UNIQUE'); process.exit(1); }
const bak = f + '.bak-health-' + new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
fs.copyFileSync(f, bak);
fs.writeFileSync(f, s.replace(a, b));
console.log('PATCHED backup=' + bak);
