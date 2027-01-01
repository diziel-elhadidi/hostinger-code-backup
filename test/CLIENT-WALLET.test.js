// CLIENT-WALLET — محفظة العميل: مسار وقاعدة وواجهة على بوابة العميل
// node test/CLIENT-WALLET.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.js'));
const walletFiles = files.filter(f => { try { return /wallet/i.test(f) || /party_wallet|wallet_entries/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; } });
ok(walletFiles.length > 0, '١) في كود محفظة في السيرفر', walletFiles.slice(0, 5).join(','));
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/المحفظة/.test(APP), '٢) شاشة «المحفظة» موجودة في الواجهة', '');
const portalWallet = /portal\/wallet/.test(APP) || /portal\/wallet/.test(files.map(f => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } }).join('\n'));
ok(portalWallet, '٣) مسار العميل portal/wallet موجود', '');
const tbl = files.some(f => { try { return /CREATE TABLE IF NOT EXISTS party_wallet|CREATE TABLE IF NOT EXISTS wallet_/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; } });
ok(tbl, '٤) جدول المحفظة موجود في السكيما', '');
console.log('\nCLIENT-WALLET: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
