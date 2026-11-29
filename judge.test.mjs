import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('judge replay runs without install and prints the five expected outcomes',()=>{
  const p=spawnSync(process.execPath,['judge.mjs'],{cwd:fileURLToPath(new URL('./',import.meta.url)),encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  const outcome=label=>p.stdout.split('\n').find(l=>l.startsWith(label))?.slice(19,25).trim();
  assert.deepEqual(['BROKEN SIGN-IN','STABLE ID','SILENT ID SWAP','CLEAN DIFFERENCE','STALE RESULT'].map(outcome),['BLOCK','PASS','BLOCK','PASS','WAIT']);
  assert.match(p.stdout,/BROKEN SIGN-IN\s+BLOCK\s+25\/5\s+B: -80% lift, 0% to win\s+25\/25/);
  assert.match(p.stdout,/CLEAN DIFFERENCE\s+PASS\s+25\/5\s+B: -80% lift, 0% to win\s+25\/5/);
});
