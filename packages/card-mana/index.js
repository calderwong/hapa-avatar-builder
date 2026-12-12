/**
 * Hapa.ai / Calder Wong · Hapa Avatar Builder contributors · MIT
 * Extracted from Mana Lab v1.1, preserving the Hapa Versus swatches and
 * fixed-point recipe. No DOM, I/O, launch side effects or game state.
 */
export const schema = 'hapa.card-mana/v1';
export const recipe = 'hapa-versus/pixel-mana/1.1';
export const palette = [
  ['red',    '#EF6A5B', 'Love'],
  ['orange', '#E6A05D', 'Energy'],
  ['yellow', '#E7D26A', 'Fellowship'],
  ['green',  '#71BE83', 'Conviction'],
  ['blue',   '#58B8F0', 'Truth'],
  ['purple', '#AA8DE1', 'Sovereignty'],
  ['black',  '#40394B', 'Shadow / The Unseen'],
  ['white',  '#F3E9D2', 'Continuity']
].map(([id, hex, dao]) => Object.freeze({ id, hex, dao }));
Object.freeze(palette);
const keys = palette.map(p => p.id);
const asRecord = values => Object.fromEntries(keys.map((k,i) => [k, values[i]]));
const scale = 65536;
export const maxPixels = 64_000_000;
// OKLCH degree ranges for full membership, in the order of the six hues.
// These contain the Versus ink AND common pure sRGB examples. Blend across the gaps.
const start = [5, 53, 94, 137, 224, 292, 365];
const end = [33, 66, 110, 159, 266, 313];
const linear = Float64Array.from({length:256}, (_,i) => {
  const v = i/255;
  return v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055) ** 2.4;
});
function ramp(lo, hi, x) {
  const t = Math.min(1,Math.max(0,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

// OKLab coordinates of the two slightly tinted neutral inks.
// Measure distance to the neutral axis AND to these ink swatches.
function colorfulness(L,A,B,C) {
  const dK=(L-.359)**2 + (A-.017)**2 + (B+.027)**2;
  const dW=(L-.936)**2 + (A-.002)**2 + (B-.032)**2;
  const d = Math.min(C, Math.sqrt(Math.min(dK,dW)));
  return ramp(.010,.076,d)*ramp(.12,.36,L);
}

// Fixed-point votes. Each split carries the exact residual to the other recipient.
function vote(out, i, r8, g8, b8, alpha) {
  const r = linear[r8], g = linear[g8], b = linear[b8];
  const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
  const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
  const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  const L = .2104542553*l + .793617785*m - .0040720468*s;
  const A = 1.9779984951*l - 2.428592205*m + .4505937099*s;
  const B = .0259040371*l + .7827717662*m - .808675766*s;
  const C = Math.sqrt(A*A + B*B);
  const mass = alpha * scale;
  const hueMass = Math.round(mass * colorfulness(L,A,B,C));
  const white = Math.round((mass - hueMass) * ramp(.36, .84, L));
  out[i+6] += mass - hueMass - white;
  out[i+7] += white;
  if (!hueMass) return;
  let h = Math.atan2(B,A) * (180/Math.PI);
  if (h < 5) h += 360;
  let j = 0;
  while (j < 5 && h >= start[j+1]) j++;
  const next = Math.round(hueMass * ramp(end[j], start[j+1], h));
  out[i+j] += hueMass-next;
  out[i+(j+1)%6] += next;
}

// The same accumulator accepts whole images and bounded horizontal strips.
// Tiles support the optional overlay only. Scores sum *every* pixel.
export function meter(width, height, grid = 0) {
  if (![width,height,grid].every(Number.isSafeInteger) || width < 1 || height < 1 ||
      width*height > maxPixels || grid<0 || grid>96) throw RangeError('Unsupported dimensions. Use up to 64 megapixels.');
  const cols = Math.max(1, Math.min(grid, width)), rows = Math.max(1, Math.min(grid, height));
  const bins = new Float64Array(rows*cols*8);
  let count = 0, visible = 0, alphaSum = 0;
  function add(data) {
    if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || data.length%4 ||
        count + data.length/4 > width*height) throw TypeError('Expected straight RGBA8 pixels in row order.');
    for (let j=0; j<data.length; j+=4, count++) {
      const a = data[j+3];
      if (!a) continue;
      visible++;
      alphaSum += a;
      const k = grid ? Math.floor((count % width)*cols/width) + cols * Math.floor(Math.floor(count/width)*rows/height) : 0;
      vote(bins, k*8, data[j], data[j+1], data[j+2], a);
    }
  }
  function finish() {
    if (count !== width*height) throw Error('Incomplete pixel data.');
    if (!alphaSum) throw Error('No visible pixels. Choose an image with some opacity.');
    const total = Array(8).fill(0);
    const map = grid ? new Uint8Array(bins.length) : null;
    for (let i=0; i<bins.length; i+=8) {
      let sum=0;
      for(let j=0; j<8; j++) { total[j]+=bins[i+j]; sum+=bins[i+j]; }
      if (map && sum) for(let j=0; j<8; j++) map[i+j] = Math.round(255*bins[i+j]/sum);
    }
    if (total.reduce((a,b)=>a+b,0) !== alphaSum*scale) throw Error('Pixel conservation error.');
    return {recipe,width,height,pixels:count,visible,alphaSum,weights:asRecord(total),
            ...(map ? {lens:{cols,rows,map}} : {})};
  }
  return {add,finish};
}

/** Return the portable, JSON-safe profile. Only the integer weights are authoritative. */
export function profile(reading) {
  const { width, height, pixels, visible, alphaSum, weights } = reading ?? {};
  const denominator = alphaSum * scale;
  const values = keys.map(key => weights?.[key]);
  if (reading?.recipe !== recipe || (reading.schema !== undefined && reading.schema !== schema) ||
      ![width,height,pixels,visible,alphaSum].every(Number.isSafeInteger) ||
      width < 1 || height < 1 || pixels !== width * height || pixels > maxPixels ||
      visible < 1 || visible > pixels || alphaSum < visible || alphaSum > visible * 255 ||
      (reading.denominator !== undefined && reading.denominator !== denominator) ||
      !values.every(n => Number.isSafeInteger(n) && n >= 0 && n <= denominator) ||
      Object.keys(weights).length !== keys.length ||
      values.reduce((sum,n) => sum+n, 0) !== denominator) {
    throw TypeError('Incomplete, invalid or incompatible pixel mana reading.');
  }
  return {
    schema, recipe, width, height, pixels, visible, alphaSum,
    weights: asRecord(values), denominator,
    ratios: asRecord(values.map(n => n / denominator)),
  };
}

/** Format independent display percentages by exact half-up rounding, leaving weights intact. */
export function percentages(reading, places = 8) {
  if (!Number.isInteger(places) || places < 0 || places > 30) throw RangeError('Use 0–30 decimal places.');
  const p = profile(reading);
  const d = BigInt(p.denominator);
  const factor = 100n * 10n ** BigInt(places);
  return asRecord(keys.map(k => {
    const digits = ((BigInt(p.weights[k]) * factor + d / 2n) / d).toString().padStart(places+1,'0');
    return places ? digits.slice(0,-places) + '.' + digits.slice(-places) : digits;
  }));
}

/** Group without losing or double-counting a channel. Group selection lives with the consumer. */
export function group(reading, groups) {
  const {weights, denominator} = profile(reading);
  if (groups === undefined) return {weights, denominator};
  const remaining = new Set(keys);
  const entries = Object.entries(groups).map(([label, colors]) => {
    if (!label.trim() || !Array.isArray(colors) || !colors.length) throw TypeError('Each group needs a name and colors.');
    let sum = 0;
    for (const c of colors) {
      if (!remaining.delete(c)) throw RangeError('Colors must appear exactly once in the partition.');
      sum += weights[c];
    }
    return [label, sum];
  });
  if (remaining.size) throw RangeError('Partition omits colors.');
  return {weights: Object.fromEntries(entries), denominator};
}

/** Exact crafting quantities, serialized as decimal integer strings over a common denominator. */
export function split(reading, amount, groups) {
  if (Number.isSafeInteger(amount)) amount = String(amount);
  if (typeof amount !== 'string' || !/^\d{1,64}(?:\.\d{1,64})?$/.test(amount)) {
    throw TypeError('Supply a nonnegative safe integer or decimal string.');
  }
  const {weights, denominator} = group(reading, groups);
  const [units, fraction = ''] = amount.split('.');
  const value = BigInt(units+fraction);
  const divisor = BigInt(denominator) * 10n ** BigInt(fraction.length);
  return {
    numerators: Object.fromEntries(Object.entries(weights).map(([key,n]) => [key, String(BigInt(n)*value)])),
    denominator: String(divisor),
  };
}

/** Optional Hamilton whole-unit payout. Equal remainders use key order. */
export function whole(reading, budget, groups) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw RangeError('Use a nonnegative safe integer budget.');
  const {weights, denominator} = group(reading, groups);
  const d = BigInt(denominator);
  const rows = Object.entries(weights).map(([key,n], index) => {
    const v = BigInt(n) * BigInt(budget);
    return { key, index, floor: Number(v / d), remainder: v % d };
  });
  const order = rows.slice().sort((a,b) => a.remainder === b.remainder ?
    a.index-b.index : a.remainder > b.remainder ? -1 : 1);
  const extra = budget - rows.reduce((sum,r) => sum+r.floor, 0);
  for (let i=0; i<extra; i++) order[i].floor++;
  return {
    mana: Object.fromEntries(rows.map(r => [r.key, r.floor])),
    tie: extra > 0 && order[extra-1].remainder === order[extra].remainder,
  };
}
