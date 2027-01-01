'use strict';
// التيست: fin_audit + تريجراته موجودين في مسار البناء (كانوا على برود بس).
const test=require('node:test'); const assert=require('node:assert');
const fs=require('fs'), os=require('os'), path=require('path');
const {DatabaseSync}=require('node:sqlite');
const F=require('../fin-audit-schema');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finaudit-'));
const db=new DatabaseSync(path.join(dir,'t.db'));
test('التعريف فيه الجدول و٤٩ تريجر', () => {
  assert.ok(/CREATE TABLE IF NOT EXISTS fin_audit/.test(F.TABLE));
  assert.strictEqual(F.TRIGGERS.length, 49);
});
test('الجدول بيتعمل والتريجر بيشتغل لما جدوله موجود', () => {
  db.exec("CREATE TABLE custody(id INTEGER PRIMARY KEY, code TEXT, amount REAL, side TEXT, review TEXT, received_by TEXT)");
  F.ensure(db);
  assert.ok(db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='fin_audit'").get(), 'fin_audit missing');
  const trg=db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='trigger' AND sql LIKE '%fin_audit%'").get().c;
  assert.ok(trg>=1, 'no triggers created: '+trg);
  db.prepare("INSERT INTO custody(code,amount,side,review,received_by) VALUES('C-1',100,'client','ok','u1')").run();
  db.prepare("DELETE FROM custody WHERE code='C-1'").run();
  assert.ok(db.prepare("SELECT count(*) c FROM fin_audit").get().c>=1, 'trigger did not log');
});
