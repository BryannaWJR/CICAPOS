// Compact the deployment copy only; preserve HTML/CSS, properties and cross-script APIs.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const { minify } = require(path.join(root, '.local/deploy-tools/node_modules/terser'));
const acorn = require(path.join(root, '.local/deploy-tools/node_modules/acorn'));
const lz = require(path.join(root, '.local/deploy-tools/node_modules/lz-string'));

// Lossless string pooling leaves HTML/CSS and runtime strings byte-identical.
// The decoder is local to the isolated SPA; no eval or external runtime is used.
function packStrings(code) {
  const ast=acorn.parse(code,{ecmaVersion:'latest'}), values=[], positions=[], seen=new Map();
  function visit(node,parent) {
    if(!node || typeof node!=='object')return;
    const value=node.type==='Literal' && typeof node.value==='string' ? node.value
      : node.type==='TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : null;
    if(value && value.length>=8 && parent?.type!=='TaggedTemplateExpression' && !(parent?.type==='Property' && parent.key===node && !parent.computed)) {
      if(!seen.has(value)){seen.set(value,values.length);values.push(value);}
      positions.push({start:node.start,end:node.end,index:seen.get(value)});return;
    }
    for(const v of Object.values(node))if(Array.isArray(v))v.forEach(n=>visit(n,node));else if(v && typeof v==='object')visit(v,node);
  }
  visit(ast);
  if(!values.length)return code;
  let name='__citfPackedStrings';while(code.includes(name))name+='_';
  for(const p of positions.sort((a,b)=>b.start-a.start))code=code.slice(0,p.start)+name+'['+p.index+']'+code.slice(p.end);
  const library=fs.readFileSync(path.join(root,'.local/deploy-tools/node_modules/lz-string/libs/lz-string.js'),'utf8').split("if (typeof define === 'function'")[0];
  // Each CJK code unit holds 13 bits and survives JSON and Liquid without escaping.
  const packed = lz._compress(JSON.stringify(values), 13, value => String.fromCharCode(0x4e00 + value));
  return `var ${name}=(function(){${library};const packed=${JSON.stringify(packed)};return JSON.parse(LZString._decompress(packed.length,4096,index=>packed.charCodeAt(index)-0x4e00));})();${code}`;
}

async function prepare(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  // Each script has its own minifier scope. Reserve every identifier used by another
  // block, and every window property: the fallback login and bootstrap call globals.
  const owners = new Map(), windowNames = new Set(), globals = new Set(), bindings = [];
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
  // The small same-origin field checker runs after the main script. Include its
  // references in the cross-script binding analysis without inlining its bytes.
  const external = fs.readFileSync(path.join(root, 'portal/cic-portal-app---site-9m48j/web-files/citf-field-checks.js'), 'utf8');
  const analysis = [...scripts, ...(html.includes('/citf-field-checks.js?') ? [[null, external]] : [])];
  analysis.forEach((match, index) => {
    const names = new Set();
    const declared = bindings[index] = new Set();
    const ast = acorn.parse(match[1], { ecmaVersion: 'latest' });
    // Only script bindings can be shared across blocks. Reserving every local
    // parameter/property spelling unnecessarily prevents safe local mangling.
    function binding(node) {
      if (!node) return;
      if (node.type === 'Identifier') { globals.add(node.name); declared.add(node.name); }
      else if (node.type === 'RestElement') binding(node.argument);
      else if (node.type === 'AssignmentPattern') binding(node.left);
      else if (node.type === 'ArrayPattern') node.elements.forEach(binding);
      else if (node.type === 'ObjectPattern') node.properties.forEach(p => binding(p.value || p.argument));
    }
    ast.body.forEach(node => {
      if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') binding(node.id);
      if (node.type === 'VariableDeclaration') node.declarations.forEach(d => binding(d.id));
    });
    function hoisted(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'FunctionDeclaration') { binding(node.id); return; }
      if (['FunctionExpression','ArrowFunctionExpression','ClassDeclaration','ClassExpression'].includes(node.type)) return;
      if (node.type === 'VariableDeclaration' && node.kind === 'var') node.declarations.forEach(d => binding(d.id));
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(hoisted);
        else if (value && typeof value === 'object') hoisted(value);
      }
    }
    hoisted(ast);
    visit(ast, names);
    names.forEach(name => {
      if (!owners.has(name)) owners.set(name, new Set());
      owners.get(name).add(index);
    });
  });
  const reserved = [...windowNames, ...[...owners].filter(([name, blocks]) => globals.has(name) && blocks.size > 1).map(([name]) => name)];
  // Shared cache prevents separately minified blocks declaring the same global name.
  const nameCache = {};
  let output = '', offset = 0;
  for (const [index, match] of scripts.entries()) {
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
    const isolated = /window\.__citfMark\s*=\s*['"]start['"]/.test(match[1]);
    if (isolated) {
      code=packStrings(code);
      // Power Pages loads its own classic scripts into the same global scope.
      // Keep minified private bindings local and expose only the existing shared
      // names, with live setters so companion decorators retain their behavior.
      const shared = [...bindings[index]].filter(name => reserved.includes(name));
      let parameter = '__citfValue';
      while (bindings[index].has(parameter)) parameter += '_';
      const exports = shared.map(name =>
        `Object.defineProperty(window,${JSON.stringify(name)},{configurable:true,get:()=>${name},set:${parameter}=>{${name}=${parameter}}});`
      ).join('');
      code = '(function(){' + code + exports + '})();';
    }
    const result = await minify(code, {
      compress: { passes: 3, toplevel: true, top_retain: reserved },
      // Shared names now have explicit window accessors, so their implementation
      // bindings can be compacted safely inside the isolated main script.
      mangle: { toplevel: true, reserved: isolated ? [] : reserved }, nameCache,
      format: { comments: false, inline_script: true, quote_style: 1 }
    });
    new vm.Script(result.code);
    const opening = match[0].slice(0, match[0].indexOf('>') + 1).replace(/src="\/citf-field-checks\.js\?v=([0-9a-f]{64})"/,(_m,hash)=>'src="/citf-field-checks-'+hash.slice(0,16)+'.js?v='+hash+'"');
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
