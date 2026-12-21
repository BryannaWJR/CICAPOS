// Compact the deployment copy only; preserve HTML/CSS, properties and cross-script APIs.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const { minify } = require(path.join(root, '.local/deploy-tools/node_modules/terser'));
const acorn = require(path.join(root, '.local/deploy-tools/node_modules/acorn'));

async function prepare(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  // Each script has its own minifier scope. Reserve every identifier used by another
  // block, and every window property: the fallback login and bootstrap call globals.
  const owners = new Map(), windowNames = new Set();
  function visit(node, names) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Identifier') names.add(node.name);
    if (node.type === 'MemberExpression' && node.object?.name === 'window') {
      if (!node.computed) windowNames.add(node.property.name);
      else if (typeof node.property.value === 'string') windowNames.add(node.property.value);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => visit(child, names));
      else if (value && typeof value === 'object') visit(value, names);
    }
  }
  scripts.forEach((match, index) => {
    const names = new Set();
    visit(acorn.parse(match[1], { ecmaVersion: 'latest' }), names);
    names.forEach(name => {
      if (!owners.has(name)) owners.set(name, new Set());
      owners.get(name).add(index);
    });
  });
  const reserved = [...windowNames, ...[...owners].filter(([, blocks]) => blocks.size > 1).map(([name]) => name)];
  // Shared cache prevents separately minified blocks declaring the same global name.
  const nameCache = {};
  let output = '', offset = 0;
  for (const match of scripts) {
    new vm.Script(match[1]);
    // Script declaration instantiation binds duplicate top-level functions to the
    // last declaration before any statement runs. Drop only shadowed declarations
    // within this block; retain cross-block and nested/block-scoped declarations.
    const body = acorn.parse(match[1], { ecmaVersion: 'latest' }).body;
    const last = new Map();
    body.forEach(node => { if (node.type === 'FunctionDeclaration') last.set(node.id.name, node); });
    let code = match[1];
    body.slice().reverse().forEach(node => {
      if (node.type === 'FunctionDeclaration' && last.get(node.id.name) !== node)
        code = code.slice(0, node.start) + code.slice(node.end);
    });
    const result = await minify(code, {
      compress: { passes: 3 }, mangle: { toplevel: true, reserved }, nameCache,
      // Single quotes avoid doubling JavaScript quotes in the Dataverse JSON field.
      format: { comments: false, inline_script: true, quote_style: 1 }
    });
    new vm.Script(result.code);
    const opening = match[0].slice(0, match[0].indexOf('>') + 1);
    output += html.slice(offset, match.index) + opening + result.code + '</script>';
    offset = match.index + match[0].length;
  }
  output += html.slice(offset);
  return output;
}

async function main() {
  const source = path.join(root, 'portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html');
  const html = fs.readFileSync(source, 'utf8');
  const output = await prepare(html);
  // Memo MaxLength is characters, not UTF-8 bytes. C# checks the exact serialized
  // content with real metadata/bootstrap before any cloud writes; this reserves 16 Ki.
  const size = JSON.stringify({ copy: output }).length;
  if (size + 16384 > 1048576) throw new Error(`Compact Flow page still exceeds the Dataverse content budget: ${size} UTF-16 units + 16384 reserve > 1048576.`);
  const target = path.join(root, '.local/deploy/Flow.html');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, output);
  console.log(`Prepared inline Flow page: ${size} JSON UTF-16 units, ${Buffer.byteLength(output)} HTML UTF-8 bytes; source unchanged.`);
}

module.exports = { prepare };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
