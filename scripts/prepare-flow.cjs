// Format inline JavaScript compactly without compression, name mangling, or source edits.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const { minify } = require(path.join(root, '.local/deploy-tools/node_modules/terser'));

(async () => {
  const source = path.join(root, 'portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html');
  const html = fs.readFileSync(source, 'utf8');
  let output = '', offset = 0;
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    new vm.Script(match[1]);
    const result = await minify(match[1], {
      compress: false, mangle: false,
      format: { comments: false, inline_script: true }
    });
    new vm.Script(result.code);
    const opening = match[0].slice(0, match[0].indexOf('>') + 1);
    output += html.slice(offset, match.index) + opening + result.code + '</script>';
    offset = match.index + match[0].length;
  }
  output += html.slice(offset);
  // Leave room for existing page metadata and the runtime AI bootstrap injected by C#.
  const size = JSON.stringify({ copy: output }).length;
  if (size + 16384 > 1048576) throw new Error('Compact Flow page still exceeds the Dataverse content budget.');
  const target = path.join(root, '.local/deploy/Flow.html');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, output);
  console.log(`Prepared inline Flow page: ${size} JSON characters; source unchanged.`);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
