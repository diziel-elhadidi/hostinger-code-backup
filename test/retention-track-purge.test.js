'use strict';
// test/retention-track-purge.test.js — حذف نقاط التتبع بعد ٩٠ يوم من إغلاق الرحلة، مع استثناء
// النزاعات والشكاوى المفتوحة (٢٢ ديسمبر ٢٠٢٦). اللي عليه نزاع مفتوح = دليله ما يتمسحش.
// التشغيل: node test/retention-track-purge.test.js
const H = require('./_evharness').boot('retentiontrack');
const D = H.D;
const R = require('../retention');

const DAY = 86400000;
const d = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

H.db.exec(`CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, severity TEXT, status TEXT, title TEXT, operation TEXT, party TEXT, details TEXT, claim REAL, reported_by TEXT, closed_by TEXT, closed_at TEXT, resolution TEXT)`);
H.db.exec(`CREATE TABLE IF NOT EXISTS claims (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, incident TEXT NOT NULL, date TEXT, party TEXT, amount REAL, policy_no TEXT, insurer TEXT, status TEXT NOT NULL DEFAULT 'مفتوحة')`);

H.ins('operations', { code: 'OP-OLD', delivery_date: d(100), status: 'تم التسليم' });
H.ins('operations', { code: 'OP-NEW', delivery_date: d(10), status: 'تم التسليم' });
H.ins('operations', { code: 'OP-DIS', delivery_date: d(100), status: 'تم التسليم' });
H.ins('operations', { code: 'OP-CLOSE', delivery_date: d(100), status: 'تم التسليم' });

// نزاع مفتوح على OP-DIS · حادث مقفول على OP-CLOSE (مايحجزش)
H.ins('incidents', { code: 'INC-1', operation: 'OP-DIS', type: 'شكوى عميل', status: 'مفتوح', title: 'بضاعة تالفة' });
H.ins('incidents', { code: 'INC-2', operation: 'OP-CLOSE', type: 'شكوى عميل', status: 'تم الحل', title: 'اتحلت' });

const pt = (op, n, ts) => { for (let i = 0; i < n; i++) H.ins('track_points', { operation: op, lat: 30 + i / 1000, lng: 31 + i / 1000, ts: ts + i * 60000 }); };
const oldTs = Date.now() - 120 * DAY;
pt('OP-OLD', 12, oldTs);
pt('OP-NEW', 3, Date.now() - 5 * DAY);
pt('OP-DIS', 5, oldTs);
pt('OP-CLOSE', 2, oldTs);

const cnt = (op) => D.db.prepare('SELECT COUNT(*) n FROM track_points WHERE operation=?').get(op).n;

const due = R.tracksDue().map((r) => r.operation);
H.ok('OP-OLD مؤهلة للحذف', due.includes('OP-OLD'), JSON.stringify(due));
H.ok('OP-CLOSE (حادث مقفول) مؤهلة للحذف', due.includes('OP-CLOSE'), JSON.stringify(due));
H.ok('OP-NEW مش مؤهلة (لسه في الـ٩٠ يوم)', !due.includes('OP-NEW'), JSON.stringify(due));
H.ok('OP-DIS عليها نزاع مفتوح → مش مؤهلة', !due.includes('OP-DIS'), JSON.stringify(due));

const held = R.tracksHeld().map((r) => r.operation);
H.ok('OP-DIS محجوزة بسبب النزاع', held.includes('OP-DIS'), JSON.stringify(held));

const res = R.purgeTracksDetailed({ batch: 5 });
H.ok('اتحذف ١٤ نقطة (١٢ + ٢) مش ١٩', Number(res.deleted) === 14, JSON.stringify(res));
H.ok('الحذف على دفعات (أكتر من دفعة واحدة)', Number(res.batches) > 1, JSON.stringify(res));
H.ok('نقاط OP-DIS لسه موجودة كلها', cnt('OP-DIS') === 5, cnt('OP-DIS'));
H.ok('نقاط OP-NEW ما اتلمستش', cnt('OP-NEW') === 3, cnt('OP-NEW'));
H.ok('نقاط OP-OLD اتمسحت', cnt('OP-OLD') === 0, cnt('OP-OLD'));
H.ok('نقاط OP-CLOSE اتمسحت', cnt('OP-CLOSE') === 0, cnt('OP-CLOSE'));

const au = D.db.prepare("SELECT detail FROM audit WHERE action='retention_track_purge' ORDER BY id DESC LIMIT 1").get();
const det = au ? JSON.parse(au.detail) : {};
H.ok('الحذف اتسجل في التدقيق بعدد صحيح', Number(det.deleted) === 14, JSON.stringify(det));
H.ok('التدقيق فيه أقدم تاريخ للنقاط', !!det.oldest_point, JSON.stringify(det));
H.ok('التدقيق فيه عدد النقلات المحجوزة', Number(det.held_open_dispute_ops) === 1, JSON.stringify(det));

H.done();
