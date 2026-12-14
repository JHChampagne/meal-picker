import { readdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const files = (await readdir('release')).filter(f=>/^MealPicker-.*-x64\.exe$/.test(f)).sort();
if(files.length !== 2) throw new Error('Expected installer and portable EXEs');
const lines = await Promise.all(files.map(async f=>`${createHash('sha256').update(await readFile(`release/${f}`)).digest('hex')}  ${f}`));
await writeFile('release/SHA256SUMS.txt',lines.join('\n')+'\n');
console.log(lines.join('\n'));
