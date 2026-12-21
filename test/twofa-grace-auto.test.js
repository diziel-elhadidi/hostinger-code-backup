'use strict';
// التيست: تريجر المهلة التلقائية لـ2FA — على قاعدة مصغّرة (users + settings) بدون db.js.
const test=require('node:test'); const assert=require('node:assert');
const fs=require('fs'), os=require('os'), path=require('path');
const {DatabaseSync}=require('node:sqlite');
const SF=require('../schemafix');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grace-'));
const db=new DatabaseSync(path.join(dir,'t.db'));
db.exec("CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT)");
db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, role TEXT, twofa_grace TEXT)");
db.exec("INSERT INTO settings(k,v) VALUES('twofa_grace_days','\"3\"')");
test('التريجر بيتعمل', () => { assert.ok(SF.twofaGraceTrigger(db)); });
test('حساب جديد بياخد مهلة تلقائي', () => {
  db.prepare("INSERT INTO users(username,role) VALUES('t-grace','admin')").run();
  const r=db.prepare("SELECT twofa_grace g FROM users WHERE username='t-grace'").get();
  assert.ok(r && r.g, 'grace not set');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(r.g), 'bad format '+r.g);
});
test('مهلة موجودة ماتتغيّرش', () => {
  db.prepare("INSERT INTO users(username,role,twofa_grace) VALUES('t-keep','admin','2027-01-15')").run();
  const r=db.prepare("SELECT twofa_grace g FROM users WHERE username='t-keep'").get();
  assert.strictEqual(r.g,'2027-01-15');
});
