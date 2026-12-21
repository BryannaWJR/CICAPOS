// Manual-only browser proof, excluded from deployment's portal-*.cjs glob.
// Includes actual forced-colors emulation.
// Requires pinned Playwright 1.57.0 under .local/header-browser-tools and its Chromium.
// Start tools/preview-header.py, then: node tests/header-fallback-browser.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('../.local/header-browser-tools/node_modules/playwright');
const output = path.resolve('.local/header-fallback-evidence');
const base = process.env.HEADER_PREVIEW_URL || 'http://127.0.0.1:4396';
const css = fs.readFileSync(path.resolve('portal/cic-portal-app---site-9m48j/web-files/citf-portal.css'),'utf8');
const svg = decodeURIComponent(css.match(/background-image: url\("data:image\/svg\+xml,([^"]+)"\)/)[1]);
const embedded = Buffer.from(svg.match(/href="data:image\/png;base64,([^"]+)"/)[1],'base64');
assert.ok(embedded.equals(fs.readFileSync(path.resolve('portal/cic-portal-app---site-9m48j/web-files/citf-logo.png'))),'overlay must embed the exact existing PNG');
assert.match(svg,/<rect width="254" height="81" fill="white"\/>/);
const modes = [
  {name:'normal'}, {name:'no-images', query:'&no-images'},
  {name:'static', query:'&nojs', static:true},
  {name:'static-no-images', query:'&nojs&no-images', static:true},
  {name:'forced-colors', forced:true},
  {name:'static-forced-colors', query:'&nojs', static:true, forced:true}
];
fs.mkdirSync(output, {recursive:true});
(async()=>{
  const browser = await chromium.launch({headless:true});
  const results=[];
  try {
    for (const width of [1440,390]) for (const mode of modes) {
      const context = await browser.newContext({viewport:{width,height:width===390?844:900}, forcedColors:mode.forced?'active':'none'});
      // All verification remains on loopback; reject cloud requests and writes.
      await context.route('**/*', route=>{
        const req=route.request();
        return new URL(req.url()).origin===new URL(base).origin && req.method()==='GET' ? route.continue() : route.abort();
      });
      const page=await context.newPage();
      await page.addInitScript(()=>{
        window.headerImageViolations=[];
        document.addEventListener('securitypolicyviolation',e=>{
          if(e.violatedDirective==='img-src') window.headerImageViolations.push(e.blockedURI);
        });
      });
      const response=await page.goto(base+'/flow/?ai=demo'+(mode.query||'')+'#/p/home');
      await page.locator('#app > header .citf-word b').waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const brand=page.locator('#app > header .citf-brand');
      if(mode.static) {
        assert.match(response.headers()['content-security-policy'],/script-src 'none'/);
        assert.equal(await page.evaluate(()=>typeof me),'undefined','SPA scripts must not have taken over');
        await assert.doesNotReject(()=>page.getByRole('link',{name:'CITF Construction Innovation and Technology Fund',exact:true}).waitFor());
      } else assert.equal(await brand.getAttribute('aria-label'),'CITF home');
      const state=await brand.evaluate(el=>{
        const b=el.querySelector('b'), small=el.querySelector('small'), r=el.getBoundingClientRect();
        return {text:el.innerText,rect:r.toJSON(),b:b.getBoundingClientRect().toJSON(),small:small.getBoundingClientRect().toJSON(),
          display:getComputedStyle(el.querySelector('.citf-word')).display,color:getComputedStyle(b).color,
          overlay:getComputedStyle(el,'::after').display,forced:matchMedia('(forced-colors: active)').matches,
          width:innerWidth,scrollWidth:document.documentElement.scrollWidth,imageViolations:window.headerImageViolations};
      });
      assert.match(state.text,/Construction Innovation and Technology Fund/);
      assert.notEqual(state.display,'none');
      assert.ok(state.small.bottom<=state.rect.bottom && state.b.top>=state.rect.top,'fallback text must fit inside brand box');
      assert.equal(state.width,state.scrollWidth);
      if(mode.name.includes('no-images')) {
        assert.match(response.headers()['content-security-policy'],/img-src 'none'/);
        assert.ok(state.imageViolations.length,'the browser must actually block the image');
      }
      if(mode.forced) {assert.equal(state.forced,true);assert.equal(state.overlay,'none');}
      else {assert.equal(state.rect.height,width===390?46:54);}
      await page.screenshot({path:path.join(output,`${mode.name}-${width}.png`)});
      // Tab/Enter is native in both the final SPA and the static boot banner.
      await brand.focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'#/p/home');
      await page.keyboard.press('Tab');
      const focus=await page.evaluate(()=>({href:document.activeElement.getAttribute('href'),visible:document.activeElement.matches(':focus-visible'),outline:getComputedStyle(document.activeElement).outlineStyle}));
      assert.equal(focus.href,'#/p/register');assert.equal(focus.visible,true);assert.equal(focus.outline,'solid');
      await page.keyboard.press('Enter');
      assert.equal(new URL(page.url()).hash,'#/p/register');
      results.push({mode:mode.name,width,...state,focus});
      await context.close();
    }
    fs.writeFileSync(path.join(output,'browser-matrix.json'),JSON.stringify(results,null,2)+'\n');
    console.log('PASS: 12 Header states; images blocked by CSP, untouched static boot accessible name, fallback fit, native keyboard, and real forced-colors emulation');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
