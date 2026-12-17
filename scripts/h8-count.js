'use strict';
// H8 (أ): عدّ بالقراءة فقط — مفيش كتابة. الاستعمال: node scripts/h8-count.js <مسار app.db>
// بيطبع: رقم username بحروف كبيرة، رقم email، عدّ التصادم، والقايمة بالاسم مع علامة (تيست؟) لحد ما يتصنّف يدوي.
const { DatabaseSync } = require('node:sqlite');
const p = process.argv[2]; if (!p) { console.error('usage: node scripts/h8-count.js <app.db>'); process.exit(2); }
const db = new DatabaseSync(p, { readOnly: true });
const one = (q) => Object.values(db.prepare(q).get())[0];
const upU = db.prepare("SELECT id,username,role,active FROM users WHERE username <> lower(username) ORDER BY username").all();
const upE = db.prepare("SELECT id,username,email FROM users WHERE email IS NOT NULL AND email <> lower(email) ORDER BY username").all();
console.log('users_total=' + one('SELECT count(*) FROM users'));
console.log('username_with_upper=' + upU.length + '  email_with_upper=' + upE.length);
console.log('collision_username=' + one('SELECT count(*) - count(DISTINCT lower(username)) FROM users'));
console.log('collision_email=' + one("SELECT count(email) - count(DISTINCT lower(email)) FROM users WHERE email IS NOT NULL AND email <> ''"));
const isTest = (n) => /^(hidden-|test[._-])/i.test(n) ? 'TEST?' : 'REAL?';
console.log('--- username بحروف كبيرة (التصنيف الآلي تقريبي: لازم مراجعة يدوية) ---');
for (const r of upU) console.log([isTest(r.username), r.id, r.username, r.role, 'active=' + r.active].join(' | '));
console.log('--- email بحروف كبيرة ---');
for (const r of upE) console.log([isTest(r.username), r.id, r.username, r.email].join(' | '));
