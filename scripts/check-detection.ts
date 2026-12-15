// @ts-nocheck: plain Node script, not part of the app
// Run: node scripts/check-detection.ts
import assert from 'node:assert';
import { CLEAR, INITIAL, nextDetection, PHONE, type Detection } from '../src/lib/detection.ts';

const run = (from: Detection, samples: [number, number][]) =>
  samples.reduce((d, [index, score]) => nextDetection(d, index, score), from);

const phone = run(INITIAL, [[PHONE, 0.9], [PHONE, 0.9], [PHONE, 0.9]]);
assert.equal(phone.shown, PHONE);
assert.equal(run(INITIAL, [[PHONE, 0.9], [PHONE, 0.9]]).shown, null);
assert.equal(run(INITIAL, [[PHONE, 0.5], [PHONE, 0.5], [PHONE, 0.5]]).shown, CLEAR);
assert.equal(run(phone, [[CLEAR, 0.9], [PHONE, 0.9]]).shown, PHONE);
const clear = (n: number) => Array(n).fill([CLEAR, 0.9]) as [number, number][];
assert.equal(run(phone, clear(9)).shown, PHONE);
assert.equal(run(phone, clear(10)).shown, CLEAR);
assert.equal(run(phone, [...clear(9), [PHONE, 0.55], ...clear(9)]).shown, PHONE);
console.log('detection ok');
