// Exercise the shared production Toast renderer, including the Power Pages Bootstrap collision.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const file of ['portal/cic-portal-app---site-9m48j/web-pages/flow/content-pages/Flow.en-US.webpage.copy.html','solution/CICAPOS/src/WebResources/cicapos_d365ops.html']){
 const html=fs.readFileSync(file,'utf8'),root={innerHTML:''},timers=new Map();let serial=0;
 const c={UI:{},document:{getElementById:id=>{assert.equal(id,'toastRoot');return root}},esc:x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),setTimeout:(fn,ms)=>{assert.equal(ms,file.startsWith("portal/")?8000:3400);timers.set(++serial,fn);return serial},clearTimeout:id=>timers.delete(id)};
 vm.createContext(c);for(const name of ['toast','paintToast'])vm.runInContext(html.split('\n').find(l=>l.startsWith('function '+name+'(')),c);
 for(const [message,error] of [['Code emailed – see Demo mailbox (246810)',false],['SMS sent (demo code 135790)',false],['Saved successfully',false],['Upload failed',true],['Enter a valid email first',true],['<script>invalid</script>',true]]){
  c.toast(message,error);assert.match(root.innerHTML,/class="citf-toast /);assert.doesNotMatch(root.innerHTML,/class="toast(?: |")/);assert.equal(root.innerHTML.includes('citf-toast err'),error);assert.doesNotMatch(root.innerHTML,/<script>/);assert.equal(timers.size,1,'new message replaces old expiry');
 }
 [...timers.values()][0]();assert.equal(root.innerHTML,'','message expires normally');
 assert.match(html,/\.citf-toast\{/);assert.match(html,/\.citf-toast\.err\{/);assert.doesNotMatch(html,/\.toast\{/);
}
const harness=fs.readFileSync('tests/portal-company.cjs','utf8').split('// Account scope follows')[0],holder={require,console,URLSearchParams};
vm.runInNewContext(harness+';globalThis.h={context,form,at,owner};',holder);
const {context,form,at,owner}=holder.h,c=context();at(c,'admin-a');
for(const publicEntry of [false,true]){
 c.run('CUR='+JSON.stringify(publicEntry?'#/p/register':'#/p/hub/register'));
 for(const k of ['E','M']){
  c.run('registrationDraft().otp'+k+'=false;registrationDraft().sent'+k+'=true');
  c.A.otpCheck(Object.assign(form(c,{['code'+k]:'000000'},owner(c)),{dataset:{k}}));
  assert.match(c.run(publicEntry?'vRegister()':'companyPortalRegistration()'),/<span class="er">Code is not correct<\/span>/,'incorrect OTP is visible in both registration entries');
 }
}
const bootstrap=fs.readFileSync('portal/cic-portal-app---site-9m48j/web-files/bootstrap.min.css','utf8');assert.match(bootstrap,/\.toast:not\(\.show\)\{display:none\}/);
console.log('PASS shared portal/back-office Toast: isolated host CSS class, email/SMS/success/error/upload messages, escaped content, replacement and expiry.');
