import {readdirSync,readFileSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

// Zero-install build check for an unbundled ESM application.
let bytes=0;
for (const dir of ['.','api','backend','public','scripts','test']) {
  for (const file of readdirSync(dir)) {
    const path=dir+'/'+file;
    if (!statSync(path).isFile()) continue;
    if (dir==='public') assert.ok(!/^\.env(?:\.|$)|\.(pem|p12|key)$/i.test(file),'Remove credentials from the build context');
    if (!/\.(js|cjs|css|html|svg|json|yaml|md)$/.test(file)) continue;
    const source=readFileSync(path,'utf8');
    bytes+=Buffer.byteLength(source);
    assert.ok(!/AIza[\w-]{35}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(source),'Possible credential in '+path);
    if (!/\.(js|cjs)$/.test(file)) continue;
    const check=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});
    assert.equal(check.status,0,path+' '+check.stderr);
    if (dir==='public') {
      assert.doesNotMatch(source,/\beval\s*\(|\bprocess\.env\b|document\.write\s*\(/);
      for (const [,dependency] of source.matchAll(/from ['"]\.\/([^'"]+)['"]/g)) {
        assert.ok(statSync('public/'+dependency).isFile());
      }
    }
  }
}
assert.ok(bytes<9000000,'Reduce the source footprint before submission');
console.log('Syntax, public imports and basic source checks passed ('+bytes+' bytes scanned).');
