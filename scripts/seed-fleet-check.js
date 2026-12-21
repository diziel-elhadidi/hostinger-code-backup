'use strict';
// فحص الأسطول قبل/بعد أي زرع رحلات — يخرج 1 لو فيه عربية عليها أكتر من رحلة نشطة
//   DATA_DIR=... node scripts/seed-fleet-check.js [بادئة ملاحظات اختيارية]
const D = require('../db');
const { checkFleet } = require('../seedfleet');
const prefix = String(process.argv[2] || '').trim();
const trips = D.db.prepare('SELECT code, truck, status FROM operations WHERE 1=1' + (prefix ? ' AND notes LIKE ?' : '')).all(...(prefix ? [prefix + '%'] : []));
const trucks = D.db.prepare('SELECT code FROM trucks').all();
const r = checkFleet(trips, trucks);
console.log(JSON.stringify(r));
if (!r.ok) { console.log('FAIL — زرع مرفوض: ' + JSON.stringify({ shared: r.shared.slice(0, 5), unknown: r.unknown.slice(0, 5), active: r.active, trucks: r.trucks })); process.exit(1); }
console.log('OK — ' + r.active + ' رحلة نشطة على ' + r.trucks + ' عربية');
