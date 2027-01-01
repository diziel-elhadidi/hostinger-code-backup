'use strict';

/**
 * salesconfirmstore.js — مخزن تأكيدات العميل على SQLite
 *
 * الواجهة اللي salesconfirm.js بيطلبها: load(ref) و save(ref, state).
 * جدول واحد، صف واحد لكل طلب، والحالة كلها JSON (تأكيد البيانات + تأكيد السعر + السجل).
 *
 * الاستخدام عند التوصيل:
 *   const CSS = require('./salesconfirmstore');
 *   CSS.ensure(D.db);                                   // مرة واحدة في init
 *   const confirm = SC.createSalesConfirm({ store: CSS.store(D.db) });
 *
 * بيشتغل مع node:sqlite (DatabaseSync) اللي المشروع بيستخدمه.
 */

const TABLE = 'sales_confirm_state';

let _gate = null;

/** بوابة واحدة للمشروع كله — أي ملف بينادي CSS.gate(D.db) وياخد نفس الحالة */
function gate(db) {
  if (!_gate) {
    ensure(db);
    _gate = require('./salesconfirm').createSalesConfirm({ store: store(db) });
  }
  return _gate;
}

function ensure(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('salesconfirmstore: محتاج db');
  db.exec('CREATE TABLE IF NOT EXISTS ' + TABLE + ' (ref TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT)');
}

function store(db) {
  if (!db || typeof db.prepare !== 'function') throw new Error('salesconfirmstore: محتاج db');
  return {
    load(ref) {
      const row = db.prepare('SELECT state FROM ' + TABLE + ' WHERE ref=?').get(String(ref));
      if (!row || !row.state) return null;
      try {
        return JSON.parse(row.state);
      } catch (e) {
        return null;
      }
    },
    save(ref, state) {
      const key = String(ref);
      const at = new Date().toISOString();
      const json = JSON.stringify(state);
      const upd = db.prepare('UPDATE ' + TABLE + ' SET state=?, updated_at=? WHERE ref=?').run(json, at, key);
      if (!upd || !upd.changes) {
        db.prepare('INSERT INTO ' + TABLE + ' (ref, state, updated_at) VALUES(?,?,?)').run(key, json, at);
      }
      return true;
    }
  };
}

module.exports = { ensure, store, gate, TABLE };
