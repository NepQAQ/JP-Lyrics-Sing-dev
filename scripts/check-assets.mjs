import { readFileSync, readdirSync, statSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../public/',import.meta.url));
function source(name) { return readFileSync(resolve(root,name),'utf8'); }
const html = source('index.html');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'重复 DOM ID');
const missing = [];
function check(ref,folder=root) {
  if (/^(https?:|data:|#)/.test(ref)) return;
  if (!statSync(resolve(folder,ref.split('?')[0]),{throwIfNoEntry:false})?.isFile()) missing.push(ref);
}
for (const [,ref] of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) check(ref);
for (const file of readdirSync(resolve(root,'css'))) {
  const css = source('css/'+file);
  assert.equal(css.split('{').length,css.split('}').length,file);
  for (const [,ref] of css.matchAll(/url\(['"]?([^"')]+)['"]?\)/g)) check(ref,resolve(root,'css'));
}
for (const file of readdirSync(resolve(root,'js')).filter(s=>s.endsWith('.js'))) {
  for (const [,ref] of source('js/'+file).matchAll(/(?:from\s+|import\()['"](\.\.?\/[^'"]+)['"]/g)) {
    check(ref,dirname(resolve(root,'js',file)));
  }
}
assert.deepEqual(missing,[]);
console.log('静态资源与页面引用检查通过');
