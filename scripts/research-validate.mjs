import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateData } from './research-core.mjs';
const root = resolve(import.meta.dirname, '..');
const names=['papers','people','projects','records','stages'];
const data=Object.fromEntries(await Promise.all(names.map(async n=>[n,JSON.parse(await readFile(resolve(root,'src/data/research',n+'.json'),'utf8'))])));
const errors=validateData(data);
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
else console.log('Research data validation passed.');
