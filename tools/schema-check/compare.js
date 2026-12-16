// node compare.js before.json after.json — الفرق بين تشغيلتين لنفس المسارات
const a = require(require('path').resolve(process.argv[2])), b = require(require('path').resolve(process.argv[3]));
const st = (o) => { const s = {}; for (const v of Object.values(o.routes)) s[v.status] = (s[v.status] || 0) + 1; return s; };
console.log('before', a.count, 'login', a.login.status, JSON.stringify(st(a)), 'schema errors', JSON.stringify([...new Set(a.schemaErrors.map((e) => e.at))]));
console.log('after ', b.count, 'login', b.login.status, JSON.stringify(st(b)), 'schema errors', JSON.stringify([...new Set(b.schemaErrors.map((e) => e.at))]));
const d = Object.keys(a.routes).filter((r) => !b.routes[r] || a.routes[r].status !== b.routes[r].status || (a.routes[r].status === 200 && a.routes[r].keys !== b.routes[r].keys));
console.log('changed', d.length); for (const r of d) console.log('  ' + r + ' ' + a.routes[r].status + ' -> ' + (b.routes[r] ? b.routes[r].status + (b.routes[r].error ? ' ' + b.routes[r].error : '') : 'missing'));
const worse = d.filter((r) => a.routes[r].status < 500 && b.routes[r] && b.routes[r].status >= 500);
console.log(worse.length ? 'REGRESSIONS ' + worse.join(', ') : 'NO REGRESSIONS'); process.exit(worse.length ? 1 : 0);
