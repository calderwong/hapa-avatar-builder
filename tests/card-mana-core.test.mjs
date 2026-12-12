import test from 'node:test';
import assert from 'node:assert/strict';
import { recipe, schema, palette, meter, profile, percentages, group, split, whole } from '../packages/card-mana/index.js';

const swatches = palette.map(({hex}) => [...hex.slice(1).match(/../g).map(x => parseInt(x,16)),255]);
function scan(pixels) {
  const m = meter(pixels.length,1);
  m.add(Uint8Array.from(pixels.flat()));
  return profile(m.finish());
}
const [red, , ,green,blue] = swatches;
const groups = {ember:['red','orange','yellow'],root:['green','blue'],other:['purple','black','white']};

test('all eight game inks retain pure identity, independent of projections', () => {
  assert.deepEqual(palette.map(p=>p.id),['red','orange','yellow','green','blue','purple','black','white']);
  for (const [i,pixel] of swatches.entries()) {
    const p = scan([pixel]);
    assert.equal(p.recipe,recipe);
    assert.equal(p.schema,schema);
    assert.equal(p.ratios[palette[i].id],1);
    assert.equal(p.denominator,255*65536);
    assert.ok(!('budget' in p) && !('mana' in p));
  }
});

test('matches the Mana Lab 1.1 mixed-pixel fixture across arbitrary strips and grids', () => {
  const input = new Uint8ClampedArray([
    59,100,112,255, 198,71,38,128, 255,0,255,255,
    185,170,120,25, 43,12,89,255, 100,100,100,0,
  ]);
  const expected = {red:11587366,orange:317931,yellow:1587632,green:217318,blue:10680472,purple:23812059,black:11035637,white:923633};
  const strips = meter(3,2,4);
  strips.add(input.subarray(0,8));
  strips.add(input.subarray(8));
  const full = meter(3,2);
  full.add(input);
  const p = profile(strips.finish());
  assert.deepEqual(p.weights,expected);
  assert.equal(p.visible,5);
  assert.equal(p.denominator,918*65536);
  assert.deepEqual(p,profile(full.finish()));
  assert.deepEqual(p,profile(JSON.parse(JSON.stringify(p))));
  assert.equal(Object.values(p.weights).reduce((a,b)=>a+b),p.denominator);
  for(const budget of [0,1,4,10,100,10000,Number.MAX_SAFE_INTEGER]) {
    assert.equal(Object.values(whole(p,budget).mana).reduce((a,b)=>a+b),budget);
  }
});

test('a trace channel survives even when common percentage labels round down to zero', () => {
  const m = meter(1000,100);
  const pixels = new Uint8Array(400000).fill(255);
  pixels.set([255,0,0,1]);
  m.add(pixels);
  const p = profile(m.finish());
  assert.equal(p.weights.red,65536);
  assert.equal(p.ratios.red,1/(255*99999+1));
  assert.equal(percentages(p,2).red,'0.00');
  assert.equal(percentages(p).red,'0.00000392');
  assert.equal(whole(p,4).mana.red,0);
  const dust = split(p,'0.000000000000001');
  assert.equal(dust.numerators.red,'65536');
  assert.equal(BigInt(dust.denominator),BigInt(p.denominator)*10n**15n);
});

test('crafting scales exact fractions while a game can allocate the same art to whole groups', () => {
  const p = scan([red,red,red,green]);
  assert.deepEqual(scan([[255,0,0,255],[0,255,0,85],[0,0,255,0]]).ratios,p.ratios);
  assert.deepEqual(scan([red,red,red,green,red,red,red,green]).ratios,p.ratios);
  assert.equal(percentages(p).red,'75.00000000');
  const craft = split(p,'2.5',groups);
  assert.equal(8n*BigInt(craft.numerators.ember),15n*BigInt(craft.denominator));
  assert.equal(8n*BigInt(craft.numerators.root),5n*BigInt(craft.denominator));
  assert.equal(craft.numerators.other,'0');
  assert.deepEqual(whole(p,4,groups),{mana:{ember:3,root:1,other:0},tie:false});
  assert.deepEqual(whole(scan(swatches),4),{mana:{red:1,orange:1,yellow:1,green:1,blue:0,purple:0,black:0,white:0},tie:true});
  assert.deepEqual(profile({...p,ratios:{red:1}}),p);
});

test('unknown and inconsistent input cannot turn into valid mana', () => {
  assert.throws(()=>meter(8001,8000),/dimensions/);
  assert.throws(()=>meter(1,1).finish(),/Incomplete/);
  assert.throws(()=>meter(1,1).add(new Uint8Array(5)),/RGBA/);
  assert.throws(()=>scan([[1,2,3,0]]),/visible/);
  const p = scan([blue]);
  for(const invalid of [{recipe:'private'}, {denominator:0}, {alphaSum:0}, {width:2}, {weights:{}}, {weights:{...p.weights,pink:0}}]){
    assert.throws(()=>profile({...p,...invalid}),/incompatible/);
  }
  assert.throws(()=>group(p,{foo:['green']}),/omits/);
  assert.throws(()=>group(p,{...groups,more:['red']}),/exactly once/);
  assert.throws(()=>split(p,0.1),/decimal string/);
  assert.throws(()=>whole(p,1.25),/budget/);
});
