'use strict';
// ============================================================================
// dwell-reefer-750.test.js — عطلة البراد ٧٥٠ لكل ٦ ساعات (قرار محمد ٢١ ديسمبر،
//   مُعاد تأكيده ٣١ ديسمبر: «٥٠٠ لكل ٦ ساعات للفرش و٧٥٠ للبراد»).
//
//   العيب اللي التيست ده بيقفله: الجدول اللي بيطبع شرط العطلة للعميل (`pricing.js`)
//   كان فيه ٧٥٠ للبراد، لكن حساب العطلة الفعلي (`dwell.js`) كان بياخد ٥٠٠ لكل
//   العربيات — فالعميل يتقاله ٧٥٠ ويتحسب عليه ٥٠٠.
//
//   بيفشل قبل الإصلاح: dwell.placeBlockCfg({truck_type:'مبردة'}).block_fee = ٥٠٠،
//   و meta.detBlockCharge(18, {}, 'مبردة') = ١٥٠٠.
//   بيعدي بعده: ٧٥٠ و ٢٬٢٥٠.
//
//   node test/dwell-reefer-750.test.js
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-dwell-reefer-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const M = require('../meta');
const dwell = require('../dwell');

test('حساب البلوك: براد ١٨ ساعة = ٣ بلوكات × ٧٥٠ = ٢٬٢٥٠', () => {
  const r = M.detBlockCharge(18, {}, 'مبردة');
  assert.strictEqual(r.block, 6, 'البلوك ٦ ساعات');
  assert.strictEqual(r.blocks, 3, '١٨ ساعة = ٣ بلوكات');
  assert.strictEqual(r.rate, 750, 'سعر بلوك البراد ٧٥٠');
  assert.strictEqual(r.amount, 2250, 'الإجمالي ٢٬٢٥٠');
});

test('نفس المدة على فرش = ١٬٥٠٠ (ما اتغيرتش)', () => {
  const r = M.detBlockCharge(18, {}, 'ستائر');
  assert.strictEqual(r.rate, 500, 'سعر بلوك الفرش ٥٠٠');
  assert.strictEqual(r.amount, 1500, 'الإجمالي ١٬٥٠٠');
});

test('dwell بيختار سعر البلوك من نوع العربية', () => {
  assert.strictEqual(dwell.placeBlockCfg({ truck_type: 'مبردة' }).block_fee, 750, 'مبردة ← ٧٥٠');
  assert.strictEqual(dwell.placeBlockCfg({ truck_type: 'براد' }).block_fee, 750, 'براد ← ٧٥٠');
  assert.strictEqual(dwell.placeBlockCfg({ truck_type: 'ستائر' }).block_fee, 500, 'ستائر ← ٥٠٠');
  assert.strictEqual(dwell.placeBlockCfg({ truck_type: 'جامبو' }).block_fee, 500, 'جامبو ← ٥٠٠');
  assert.strictEqual(dwell.placeBlockCfg({}).block_fee, 500, 'نوع مش معروف ← ٥٠٠');
});

test('الافتراضي بييجي من الإعدادات مش من رقم مكتوب', () => {
  const d = M.DEFAULT_SETTINGS;
  assert.strictEqual(d.det_rate_amount, 500, 'افتراضي الفرش ٥٠٠');
  assert.strictEqual(d.det_rate_amount_reefer, 750, 'افتراضي البراد ٧٥٠');
  assert.strictEqual(d.det_block_hours, 6, 'طول البلوك ٦ ساعات');
});

console.log('OK — عطلة البراد ٧٥٠ لكل ٦ ساعات · ١٨ ساعة = ٢٬٢٥٠');
