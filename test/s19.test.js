'use strict';
// S19: operatorOf() الحقيقية من bol.js على قاعدة مؤقتة في الذاكرة (وكيل نشط → اسمه، وإلا المالك، وإلا null)
const fs = require('fs'), path = require('path'); const { DatabaseSync } = require('node:sqlite'); const fail = [];
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
const fn = src.slice(src.indexOf('function operatorOf('), src.indexOf('function buildSnapshot('));
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE parties(code TEXT,name TEXT); CREATE TABLE agents(code TEXT,name TEXT); CREATE TABLE truck_agents(id INTEGER PRIMARY KEY,truck TEXT,agent TEXT,status TEXT); CREATE TABLE truck_agent_links(id INTEGER PRIMARY KEY,truck TEXT,agent_party TEXT,status TEXT);" +
  "INSERT INTO parties VALUES('P1','المالك'),('P2','وكيل بالربط'); INSERT INTO agents VALUES('AG1','وكيل مسجل'); INSERT INTO truck_agent_links VALUES(1,'T1','P2','نشط'); INSERT INTO truck_agents VALUES(1,'T1','AG1','active'),(2,'T2','AG1','active'),(3,'T3','AG1','ended');");
const operatorOf = new Function('db', fn + '; return operatorOf;')(db);
const t = (label, truck, want) => { const r = operatorOf(truck); const got = r ? r.kind + ':' + r.name : null; if (got !== want) fail.push(label + ' = ' + got); };
t('ربط نشط', { code: 'T1', owner1: 'P1' }, 'agent:وكيل بالربط');
t('truck_agents', { code: 'T2', owner1: 'P1' }, 'agent:وكيل مسجل');
t('وكيل منتهي → المالك', { code: 'T3', owner1: 'P1' }, 'owner:المالك');
t('owner_name', { code: 'T4', owner_name: 'حسن' }, 'owner:حسن');
t('من غير ربط', { code: 'T5' }, null);
if (!/\[\.\.\.\(snap\.warnings \|\| \[\]\), '⚠ سعر المورد/.test(src)) fail.push('تحذير الخسارة بيمسح التحذيرات التانية');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK s19 5 checks');
