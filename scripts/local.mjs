import { readFile } from 'node:fs/promises';
import { localCheck } from './sdk.mjs';

const snapshot = JSON.parse(await readFile(new URL('../evidence/quote-standard.json',import.meta.url),'utf8'));
console.log(JSON.stringify(await localCheck(snapshot),null,2));
