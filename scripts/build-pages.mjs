import { buildCases, serialize } from './build-review.mjs';
// Run at the repository root. Only the browser assets and public examples are copied.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const out = 'site';
if (existsSync(out)) throw new Error('Use a fresh checkout or move the existing site directory first.');
const read = file => readFileSync(file, 'utf8');
function emit(path, content) {
  const dest = join(out, path);
  mkdirSync(dirname(dest), {recursive:true});
  writeFileSync(dest, content, {flag:'wx'});
}
function forWeb(file) {
  return read('replay/' + file).replaceAll('../review/', './review/').replaceAll('../report/', './report/').replaceAll('../evidence/', './evidence/');
}
emit('.nojekyll', '');
emit('index.html', forWeb('index.html'));
for (const asset of ['demo.js', 'style.css', 'replay.js']) emit(asset, forWeb(asset));
for (const name of ['sdk-local', 'quote-standard', 'quote-basic']) {
  const path = 'evidence/' + name + '.json';
  const json = read(path);
  JSON.parse(json);
  emit(path, json);
}

/* The reviewed film and chapter data travel with the source. */
if (existsSync('video/demo.mp4')) {
  for (const name of ['index.html', 'player.js', 'style.css', 'poster.png', 'demo.mp4', 'captions.en.srt']) {
    const path = 'video/' + name;
    const data = name === 'index.html'
      ? read(path).replaceAll('../replay/index.html', '../index.html')
      : readFileSync(path);
    emit(path, data);
  }
}

// Emit only the public snapshots selected by the review, without a browser fetch.
const groups = buildCases();
if (read('review/cases.js') !== serialize(groups))
  throw Error('Refresh the review with node scripts/build-review.mjs');
for (const file of ['index.html','review.css','review.js','cases.js']) {
  const path = 'review/' + file;
  emit(path, read(path).replaceAll('../replay/index.html', '../index.html'));
}
for (const name of new Set(groups.flatMap(group => group.files.map(([,path]) => path)))) {
  const path = 'evidence/' + name + '.json';
  emit(path, read(path));
}
