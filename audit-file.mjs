import { readFile } from 'node:fs/promises';
import { audit } from './audit.mjs';
if(process.argv.length!==3)throw Error('Usage: node audit-file.mjs ledger.json');
console.log(JSON.stringify(audit(JSON.parse(await readFile(process.argv[2],'utf8'))),null,2));
