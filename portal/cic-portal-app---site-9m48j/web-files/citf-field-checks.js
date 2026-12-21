/* BEGIN ITEM89 FIELD CHECKS */
/* Item 89: field evidence is separate from help text and from business authorization. */
(function () {
  const liveSource = s => /^(nova-compatible|nova-ocr\+llm|bedrock-nova-micro|local-stub)$/i.test(String(s || ''));
  const labels = {pending:'Pending',checking:'Checking…',pass:'Passed',warning:'Warning',error:'Error',unavailable:'Temporarily unavailable',dedicated:'Separate verification'};
  const registrationSlots = {
    br:{key:'brFile',action:'regBR',fields:['br','branch','brExpiry','nameEn','nameTc','address']},
    nar1:{key:'nar1',action:'regNar',fields:['shareholdersJson','mgName','mgTitle']},
    bank:{key:'stmt',action:'regStmt',fields:['bankName','bankAcct','bankHolder','stmtDate']}
  };
  const required = new Set('br branch brExpiry nameEn type address cName cEmail cMobile appCat staff levyNo stcsNo consList statOrg statOrd mgName mgTitle bankName bankAcct bankHolder sizeDecl declTrue consent1 d1 d2 d3 objective project schemes uxQty uxUnit uxPlan p q u f no n'.split(' '));
  const businessText = new Set(['objective','uxPlan','plan','f','j','uxMismatch']);
  const fileTokens = new WeakMap();
  const reviewSeen = new WeakMap(), savedRuns = new WeakMap();
  let serial=0;
  function registrationRoute() {const r=route();return r.area==='p' && (r.parts[0]==='register' || inCompanyRegistration());}
  function fundingRoute() {const r=route();return r.area==='p' && r.parts[0]==='apply' ? app(r.parts[1]) : null;}
  function activeScope(field) {
    if(registrationRoute() && workflowConnected())return null;
    if (registrationRoute()) {const record=registrationDraft();return {record,id:'registration:'+(registrationOwner() || 'public')};}
    const a=fundingRoute(); if (!a || a.companyId!==myCo()?.id) return null;
    if (field?.closest('#modalRoot')) {
      const record=UI.itemEdit?.draft || UI.modal;
      return record ? {record,id:'funding:'+a.id+':modal:'+(UI.itemEdit?.itemId || UI.modal?.html?.match(/data-act="(\w+Save)"/)?.[1] || 'picker'),a,modal:UI.modal} : null;
    }
    return {record:a,id:'funding:'+a.id,a};
  }
  function controls(root=document) {return [...root.querySelectorAll('input,textarea,select')].filter(f => !f.disabled && !f.readOnly && f.type!=='hidden' && (f.name || f.id) && (registrationRoute() ? !!f.closest('form[data-form]') : !!f.closest('.funding-page,#modalRoot')));}
  function valueOf(f) {
    if (f.type==='checkbox' || f.type==='radio') {
      const root=f.closest('form,[data-form]') || document;
      const group=[...root.querySelectorAll('input')].filter(x=>x.name===f.name);
      return f.dataset.multi || f.type==='radio' ? group.filter(x=>x.checked).map(x=>x.value).sort() : f.checked;
    }
    if (f.type==='file') return [...(f.files || [])].map(x=>[x.name,x.size,x.lastModified]);
    return String(f.value || '').trim();
  }
  function fieldKey(f) {return f.name || f.id;}
  function fieldLabel(f) {return f.name==='appCat'?'Applicant category':(f.labels?.[0]?.textContent || f.getAttribute('aria-label') || f.closest('.f')?.querySelector('label')?.textContent || fieldKey(f)).replace(/\s*\*\s*$/,'').trim();}
  function checks(record) {return record._fieldChecks || (record._fieldChecks={});}
  function snapshot(f) {
    if (/^code[EM]$/.test(fieldKey(f))) return 'verification-only';
    const d=registrationRoute() ? registrationDraft() : null, a=fundingRoute();
    return JSON.stringify([valueOf(f),f.name==='cEmail' ? d?.otpE : f.name==='cMobile' ? d?.otpM : null, businessText.has(f.name) ? [a?.project,a?.schemes,UI.itemEdit?.draft?.qty,UI.itemEdit?.draft?.unit] : null]);
  }
  const itemKeys={uxQty:'qty',uxUnit:'unit',uxPlan:'plan',uxMismatch:'mismatchReason',p:'product',q:'qty',u:'unit',f:'functions',j:'just'};
  function remember(f,scope) {
    const key=fieldKey(f), map=checks(scope.record);
    if (/^code[EM]$/.test(key)) return {state:'dedicated',source:'dedicated',message:'Use the existing verification action. This value is not saved or sent to AI.',snapshot:'verification-only'};
    if(!map[key])map[key]={key,label:fieldLabel(f),state:'pending',source:'none',message:'Confirm this field.',snapshot:snapshot(f)};
    Object.assign(map[key],{type:f.type,tagName:f.tagName,options:f.options ? [...f.options].map(o=>({value:o.value,disabled:o.disabled})) : undefined,step:route().parts.at(-1),itemId:UI.itemEdit?.itemId || ''});
    return map[key];
  }
  function localResult(f) {
    const k=fieldKey(f), v=valueOf(f), empty=Array.isArray(v) ? !v.length : v===false || v==='';
    const d=registrationRoute() ? registrationDraft() : null;
    if (d && !registrationFieldApplicable(d,k)) return {state:'pass',source:'rules',message:'Not applicable to this applicant category.'};
    if (/^code[EM]$|otp|password/i.test(k) || f.type==='password') return {state:'dedicated',source:'dedicated',message:'Use the existing verification action. This value is not sent to AI.'};
    if (f.type==='file') return {state:'pass',source:'document',message:'Use the document result beside this upload. Selecting a file alone is not an AI pass.'};
    if (empty) return {state:required.has(k) ? 'error' : 'pass',source:'rules',message:required.has(k) ? 'Required.' : 'Optional.'};
    let message='';
    if ((f.type==='email' || /Email$/.test(k)) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) message='Enter a valid email address.';
    if ((f.type==='url' || /website|quotation-link/.test(k)) && !/^https?:\/\/[^\s]+$/i.test(v)) message='Enter an HTTP or HTTPS URL.';
    if (/^(br|sh\d_br)$/.test(k) && !/^\d{8}$/.test(v)) message='Enter an 8-digit BR number.';
    if (k==='branch' && !/^\d{3}$/.test(v)) message='Enter a 3-digit branch code.';
    if (/Mobile|Phone$/.test(k) && !/^(?:\+?852[ -]?)?[\d -]{8,}$/.test(v)) message='Enter a valid telephone number.';
    if (f.type==='number') {
      const n=Number(v); if (!Number.isFinite(n) || n<0 || (/^(q|u|uxQty|uxUnit|staff)$/.test(k) && n<=0)) message='Enter a valid positive number.';
      if (/sh\d_pct/.test(k) && (n<0 || n>100)) message='Shareholding must be between 0 and 100%.';
    }
    if (f.type==='date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0,10)!==v)) message='Enter a valid date.';
    if (k==='brExpiry' && String(v)<now().toISOString().slice(0,10)) message='BR certificate has expired.';
    if (f.tagName==='SELECT' && ![...f.options].some(o=>o.value===v && !o.disabled)) message='Select an available option.';
    if (message) return {state:'error',source:'rules',message};
    if (d && ['cEmail','cMobile'].includes(k) && !d[k==='cEmail'?'otpE':'otpM']) return {state:'warning',source:'dedicated',message:'Format checked. Complete the existing one-time-code verification.'};
    if (businessText.has(k)) return null;
    return {state:'pass',source:'rules',message:'Format / selection checked. Verify against your documents.'};
  }
  function statusNode(f) {
    const scope=activeScope(f);if(!scope)return null;
    const key=fieldKey(f), id='check-'+encodeURIComponent(scope.id+':'+key).replace(/%/g,'_');
    let node=document.getElementById(id);
    if (!node) {node=document.createElement('small');node.id=id;node.className='hint field-check';node.setAttribute('role','status');
      const anchor=(f.type==='radio' && f.closest('.grid')) || f.closest('label.chk') || f;anchor.insertAdjacentElement('afterend',node);}
    f.setAttribute('aria-describedby',[...(f.getAttribute('aria-describedby') || '').split(' ').filter(Boolean).filter(x=>!x.startsWith('check-')),id].join(' '));
    f.dataset.checkField=key;return node;
  }
  function paintField(f) {
    const scope=activeScope(f), node=statusNode(f);if(!scope || !node)return;
    let st=remember(f,scope);
    if (st.snapshot!==snapshot(f)) st=checks(scope.record)[fieldKey(f)]={...st,snapshot:snapshot(f),state:'pending',source:'none',message:'Confirm the value or leave this field to check it.'};
    node.dataset.state=st.state;node.textContent='AI Check · '+labels[st.state]+' · '+st.message+(st.source==='rules'?' (format / rules)':st.source==='local-stub'?' (local test)':'');
  }
  async function checkField(f,force=false,providedScope=null) {
    const scope=providedScope || activeScope(f);if(!scope)return;
    if(providedScope && (fundingRoute()!==scope.a || scope.a.companyId!==myCo()?.id))return;
    if (/^code[EM]$/.test(fieldKey(f))) {paintField(f);return localResult(f);}
    const key=fieldKey(f), snap=f._snapshot || snapshot(f), map=checks(scope.record), previous=map[key];
    if (!force && previous?.snapshot===snap && previous.state!=='unavailable' && previous.state!=='pending' && (previous.state!=='checking' || previous.promise)) return previous.promise;
    const entry={...previous,key,label:fieldLabel(f),snapshot:snap,token:++serial,...(localResult(f) || {state:'checking',source:'live-ai',message:'Checking business content…'})};
    map[key]=entry;if(!providedScope)paintField(f);paintSummary();
    if (entry.state!=='checking') {save();return entry;}
    const currentField=()=>controls().find(x=>fieldKey(x)===key && activeScope(x)?.record===scope.record);
    const still=()=>map[key]===entry && (!scope.modal || UI.modal===scope.modal) && (providedScope ? fundingRoute()===scope.a && scope.a.companyId===myCo()?.id && f._current()===f._expected : !!currentField() && snapshot(currentField())===snap);
    Object.defineProperty(entry,'promise',{writable:true,configurable:true,value:null});
    entry.promise=(async()=>{
      try {
        const res=await Promise.race([CitfAi.assist({action:'validate_form',schemaKey:'field_check',currentValues:{value:String(valueOf(f)),label:entry.label,context:JSON.stringify({project:scope.a?.project || '',schemes:scope.a?.schemes || []})}}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Check timed out. Retry this field.')),15000))]);
        if (!still()) return;
        if (!res || !liveSource(res.source) || typeof res.pass!=='boolean' || !Array.isArray(res.issues) || res.issues.some(i=>!i || !['warn','error'].includes(i.severity) || !String(i.message || '').trim()) || (!res.pass && !res.issues.length)) throw new Error('No completed live AI check was returned.');
        entry.state=res.issues.some(i=>i.severity==='error') ? 'error' : res.issues.length ? 'warning' : 'pass';entry.source=res.source;entry.message=res.issues.map(i=>i.message).filter(Boolean).join(' ') || 'Business content checked.';
      } catch(err) {if(!still())return;entry.state='unavailable';entry.source='live-ai';entry.message=String(err.message || 'Retry or complete this field manually.').slice(0,160);}
      if(!providedScope && currentField())paintField(currentField());paintSummary();save();return entry;
    })();
    try{return await entry.promise;}finally{delete entry.promise;if(map[key]===entry && entry.state==='checking'){entry.state='pending';entry.message='Value or page changed. Recheck this field.';}}
  }
  function allRecords() {
    if(registrationRoute())return [registrationDraft()];
    const a=fundingRoute();return a ? [a,...a.items] : [];
  }
  function paintSummary() {
    if (!registrationRoute() && !fundingRoute()) return;
    if(registrationRoute()){const d=registrationDraft();for(const key of new Set([...Object.keys(d._fieldChecks || {}),...Object.keys(UI.err || {})]))if(!registrationFieldApplicable(d,key)){delete (d._fieldChecks || {})[key];delete (UI.err || {})[key];}}
    const button=document.querySelector('[data-act="regSubmit"],.funding-page [data-act="wSubmit"],.funding-page [data-act="wEndorseReq"]');
    let box=document.getElementById('field-check-summary');
    if(!box && button) {box=document.createElement('div');box.id='field-check-summary';box.className='note info';button.parentElement.insertAdjacentElement('beforebegin',box);}
    if(!box)return;
    const entries=allRecords().flatMap(record=>Object.values(record._fieldChecks || {}).filter(x=>x && ['error','warning','unavailable','checking','pending'].includes(x.state)).map(x=>({...x,itemId:record===fundingRoute()?'':record.id || x.itemId})));
    const d=registrationRoute()?registrationDraft():null;
    if(d)for(const [slot,spec] of Object.entries(registrationSlots)){const doc=d._registrationUploads?.[slot];if(!d[spec.key] || doc && doc.state!=='pass')entries.push({key:spec.key,slot,label:slot.toUpperCase()+' document',state:doc?.state || 'pending',message:doc?.message || 'Upload this document.'});}
    box.innerHTML='<b>Current field checks</b>'+ (entries.length ? '<ul class="validation-issues">'+entries.map(e=>'<li><span>'+esc(e.label)+': '+esc(e.message)+'</span><button type="button" class="btn sm" data-act="fieldCheckFix" data-field="'+esc(e.key)+'" data-item="'+esc(e.itemId || '')+'" data-slot="'+esc(e.slot || '')+'" data-step="'+esc(e.step || '1')+'">Fix</button></li>').join('')+'</ul>' : '<p>Confirm all entries and review the document evidence before submitting.</p>');
    const rail=document.querySelector('.ai-rail');if(rail){let list=rail.querySelector('[data-field-check-list]');if(!list){list=document.createElement('div');list.dataset.fieldCheckList='';rail.append(list);}list.innerHTML=entries.slice(0,8).map(e=>'<p class="ai-line">'+esc(e.label)+': '+esc(labels[e.state])+'</p>').join('');}
  }
  function paintUploads() {
    const d=registrationRoute() ? registrationDraft() : null, a=fundingRoute();
    for (const button of document.querySelectorAll('[data-act="regBR"],[data-act="regNar"],[data-act="regStmt"],[data-act="regAll"],[data-act="docUp"]')) {
      if(button.dataset.act==='regAll')continue;
      if (!d && !a) continue;
      const slot=button.dataset.act==='regAll' ? 'auto' : Object.keys(registrationSlots).find(k=>registrationSlots[k].action===button.dataset.act);
      const doc=slot ? d?._registrationUploads?.[slot] : a?.docs.find(x=>x.type===button.dataset.t && (x.itemId || '')===(button.dataset.it || ''));
      let node=button.parentElement.querySelector('[data-upload-check]');if(!node){node=document.createElement('small');node.className='hint field-check';node.dataset.uploadCheck='';node.setAttribute('role','status');button.parentElement.append(node);}
      node.textContent='AI Check · '+(doc ? (labels[doc.state] || ({ok:'Passed',flag:'Error',warn:'Warning',busy:'Checking…',unavailable:'Temporarily unavailable'})[doc.ai] || 'Pending')+' · '+(doc.message || doc.note || '') : 'Pending · No document check completed.');
      if(slot && /sample/i.test(button.textContent)) button.textContent=button.textContent.replace(/samples?\b\s*/i,'');
      if(slot && slot!=='auto' && (d?.[registrationSlots[slot].key] || doc) && !button.parentElement.querySelector('[data-act="regFileClear"]')) {
        const clear=document.createElement('button');clear.type='button';clear.className='btn sm ghost';clear.dataset.act='regFileClear';clear.dataset.slot=slot;clear.textContent='Clear file';button.parentElement.append(clear);
      }
      if(slot && slot!=='auto' && doc?.suggestions && !button.parentElement.querySelector('[data-extracted]')) {
        const review=document.createElement('details');review.dataset.extracted='';review.innerHTML='<summary>Review document suggestions (existing answers kept)</summary>'+Object.entries(doc.suggestions).map(([k,v])=>'<p>'+esc(k)+': '+esc(Array.isArray(v)?JSON.stringify(v):v)+'</p>').join('')+'<button type="button" class="btn sm" data-act="regApplyExtracted" data-slot="'+slot+'" data-token="'+doc.token+'">Replace answers with these suggestions</button>';button.parentElement.append(review);
      }
    }
  }
  function reviewSignature(a){return JSON.stringify([a.project,a.schemes,a.objective,a.items.map(it=>[it.id,it.qty,it.unit,it.plan,it.functions,it.just,it.mismatchReason])]);}
  function paint() {
    if((!registrationRoute() && !fundingRoute()) || registrationRoute() && workflowConnected())return;
    controls().forEach(paintField);paintUploads();paintSummary();const old=document.getElementById('aiObjStatus');if(old)old.hidden=true;
    const a=fundingRoute();if(a && route().parts[2]==='4' && reviewSeen.get(a)!==reviewSignature(a)){reviewSeen.set(a,reviewSignature(a));recheckSaved().then(()=>{paintSummary();save();});}
  }
  function registrationBank(value) {
    const normal=s=>String(s).toLowerCase().replace(/[.,]/g,'').replace(/\s+/g,' ').trim();
    const aliases={
      '004':['HSBC'], '012':['BOCHK'], '024':[], '003':[],
      '009':['China Construction Bank (Asia) Corporation Limited'],
      '015':['Bank of East Asia'], '072':['ICBC (Asia)'], '018':[]
    };
    const prefix=value.match(/^(\d{3})(?:\s+(.+))?$/), name=normal(prefix ? prefix[2] || '' : value);
    const matches=HK_BANKS.filter(bank=>{
      const code=bank.slice(0,3), title=bank.slice(4);
      if(prefix && prefix[1]!==code)return false;
      if(prefix && !name)return true;
      return [title,title+' Limited',...(aliases[code] || [])].some(alias=>normal(alias)===name);
    });
    return matches.length===1 ? matches[0] : null;
  }
  function typedValue(k,v) {
    if (v===undefined || v===null || typeof v==='object')return null;
    const s=String(v).trim();if(!s || /^(unknown|null|n\/a|undefined)$/i.test(s))return null;
    if(k==='bankName')return registrationBank(s);
    if (k==='br' && !/^\d{8}$/.test(s))return null;
    if (k==='branch' && !/^\d{3}$/.test(s))return null;
    if (/Expiry$|Date$/.test(k) && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s))return null;
    if(k==='shareholdersJson') {
      try {const rows=JSON.parse(s);if(!Array.isArray(rows))return null;const good=rows.filter(x=>x && typeof x.name==='string' && x.name.trim() && ['Company','Individual'].includes(x.kind) && Number.isFinite(Number(x.pct)) && Number(x.pct)>=30 && Number(x.pct)<=100 && (x.kind!=='Company' || /^\d{8}$/.test(String(x.br || '')))).slice(0,3).map(x=>({name:x.name.trim(),kind:x.kind,pct:String(x.pct),br:x.kind==='Company'?String(x.br):''}));return good.length ? good : null;} catch(_){return null;}
    }
    return s;
  }
  async function uploadRegistration(el, expected) {
    if(workflowConnected())return workflowUnavailable('Open the invited-contact registration form to enter your particulars.');
    const draft=regKeep(el), owner=registrationOwner();let token;
    const tokens=fileTokens.get(draft) || {};fileTokens.set(draft,tokens);
    const initial=JSON.parse(JSON.stringify(draft)), current=()=>registrationRoute() && !workflowConnected() && registrationOwner()===owner && registrationDraft()===draft && (token===undefined || tokens[expected || 'auto']===token);
    const invalid=message=>Object.assign(new Error(message),{validation:true});
    try {
      const file=await CitfAi.pickFile('.pdf,.jpg,.jpeg,.png');if(!file || !current())return;
      token=++serial;tokens[expected || 'auto']=token;
      if(expected)delete draft[registrationSlots[expected].key];
      if(!/\.(pdf|jpe?g|png)$/i.test(file.fileName || '') || !file.fileBase64) throw invalid('Choose a readable PDF or image.');
      if(file.fileBase64.split(',').at(-1).length*0.75>rule('maxFile')*1024*1024)throw invalid('The file exceeds the '+rule('maxFile')+' MB limit.');
      const slot=expected || 'auto';draft._registrationUploads=draft._registrationUploads || {};
      const status={state:'checking',message:'Reading '+file.fileName+'…',file:file.fileName,token,source:'live-ai'};
      draft._registrationUploads[slot]=status;if(expected)delete draft[registrationSlots[expected].key];storeRegistrationDraft(draft);save();render();
      const res=await Promise.race([CitfAi.assist({action:'prefill',schemaKey:'company_registration',docType:expected || 'registration_document',fileName:file.fileName,fileBase64:file.fileBase64}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Document reading timed out. Retry or fill manually.')),120000))]);
      if(!current())return;
      if(!res || !liveSource(res.source) || !res.fields || !Array.isArray(res.issues))throw new Error('No live document extraction was returned.');
      const kind=String(res.fields.documentKind || '').toLowerCase();
      if(!registrationSlots[kind] || (expected && kind!==expected) || res.issues.some(i=>/wrong_type|unreadable|blurred/.test(i.code || '')))throw invalid('This file is not the requested registration document. Choose the correct file.');
      if(tokens[kind] && tokens[kind]>token)return;
      tokens[kind]=token;
      const spec=registrationSlots[kind], extracted={}, applied=[], kept=[];
      for(const k of spec.fields) {const value=typedValue(k,res.fields[k]);if(value!==null)extracted[k]=value;}
      if(!Object.keys(extracted).length)throw invalid('No valid fields were read from this document. Retry or fill manually.');
      for(const [k,value] of Object.entries(extracted)) {
        const key=k==='shareholdersJson'?'sh':k, before=initial[key], nowValue=draft[key];
        if(JSON.stringify(nowValue)!==JSON.stringify(before) || (key==='sh' ? (nowValue || []).some(x=>x.name) : String(nowValue || '').trim())) {kept.push(key);continue;}
        draft[key]=value;applied.push(key);
      }
      draft[spec.key]=file.fileName;
      const partial=spec.fields.filter(k=>k!=='nameTc').some(k=>!(k in extracted));
      const notes=res.issues.filter(i=>!i.field || i.field==='documentKind' || spec.fields.includes(i.field)).map(i=>i.message).filter(Boolean).join(' ').slice(0,300);
      draft._registrationUploads[kind]={...status,state:notes || kept.length || partial ? 'warning' : 'pass',source:res.source,message:applied.length+' field(s) filled; '+kept.length+' existing answer(s) kept. '+(partial?'Some fields were not read; complete them manually. ':'')+notes+' Review extracted suggestions.',suggestions:extracted,applied};
      if(slot==='auto')draft._registrationUploads.auto={...draft._registrationUploads[kind],message:file.fileName+': '+draft._registrationUploads[kind].message};
      if(kind==='br'){draft.aiDone=applied.length>0;draft.brExtracted=extracted;}
      if(kind==='nar1')draft.narAi=applied.length>0;
      if(kind==='bank')draft.stmtAi=applied.length>0;
      storeRegistrationDraft(draft);save();render();toast(draft._registrationUploads[kind].message);
    } catch(err) {if(!current())return;draft._registrationUploads=draft._registrationUploads || {};draft._registrationUploads[expected || 'auto']={state:err.validation?'error':'unavailable',source:'live-ai',message:String(err.message || 'Reading failed. Retry or fill manually.').slice(0,180)};storeRegistrationDraft(draft);save();render();toast(err.message,true);}
  }
  A.regBR=el=>uploadRegistration(el,'br');A.regNar=el=>uploadRegistration(el,'nar1');A.regStmt=el=>uploadRegistration(el,'bank');
  A.regAll=()=>{if(workflowConnected())return workflowUnavailable('Open the invited-contact registration form.');return modal('<h2>Fill from registration documents</h2><p>Choose and upload each document separately. Review the extracted answers before continuing.</p>'+Object.entries(registrationSlots).map(([slot,spec])=>'<div class="drop"><b>'+({br:'Business Registration certificate',nar1:'Annual Return (NAR1)',bank:'Bank statement'})[slot]+'</b><button type="button" class="btn" data-act="'+spec.action+'">Choose file</button></div>').join('')+'<button type="button" class="btn" data-act="close">Done</button>',true);};
  A.regFileClear=el=>{const d=regKeep(el),slot=el.dataset.slot,spec=registrationSlots[slot];if(!spec)return;const tokens=fileTokens.get(d) || {};tokens[slot]=++serial;tokens.auto=serial;fileTokens.set(d,tokens);delete d[spec.key];delete (d._registrationUploads || {})[slot];if(slot==='br')d.aiDone=false;if(slot==='nar1')d.narAi=false;if(slot==='bank')d.stmtAi=false;storeRegistrationDraft(d);save();render();};
  A.regApplyExtracted=el=>{const d=regKeep(el),doc=d._registrationUploads?.[el.dataset.slot];if(!doc || String(doc.token)!==el.dataset.token)return;for(const [k,v] of Object.entries(doc.suggestions)){const key=k==='shareholdersJson'?'sh':k;d[key]=v;delete checks(d)[key];}doc.applied=Object.keys(doc.suggestions).map(k=>k==='shareholdersJson'?'sh':k);storeRegistrationDraft(d);save();render();};
  for(const action of ['regFileClear','regApplyExtracted']){const original=A[action];A[action]=el=>{if(workflowConnected() || !registrationRoute())return workflowUnavailable('Open the appropriate registration form.');return original(el);};}
  const originalField=fld;fld=function(label,name,val,opt){if(registrationRoute()){const d=registrationDraft();opt={...opt,ai:Object.values(d._registrationUploads || {}).some(x=>x.applied?.includes(name))};}return originalField(label,name,val,opt);};
  A.fieldCheckFix=function(el) {
    const name=el.dataset.field, locate=()=>{const f=el.dataset.slot ? document.querySelector('[data-act="'+registrationSlots[el.dataset.slot].action+'"]') : controls().find(x=>fieldKey(x)===name);if(f){f.closest('details')?.setAttribute('open','');f.scrollIntoView({block:'center',behavior:'smooth'});f.focus();return true;}return false;};
    const a=fundingRoute();if(!a)return locate();
    const hit=a.items.find(it=>it.id===el.dataset.item);
    if(hit){A.uxItemEdit({dataset:{id:a.id,it:hit.id}});setTimeout(()=>{if(fundingRoute()===a && UI.itemEdit?.itemId===hit.id)locate();},50);return;}
    if(locate())return;
    go('#/p/apply/'+a.id+'/'+(el.dataset.step || (name==='schemes'?'schemes':1)));setTimeout(locate,50);
  };
  for(const name of ['render','paintModal']) {
    if(name==='render'){const original=render;render=function(...args){const out=original.apply(this,args);paint();return out;};}
    else {const original=paintModal;paintModal=function(...args){const out=original.apply(this,args);paint();return out;};}
  }
  document.addEventListener('input',e=>{
    if(!controls().includes(e.target))return;
    const scope=activeScope(e.target);if(!scope)return;
    const key=fieldKey(e.target);delete checks(scope.record)[key];
    if(registrationRoute()){const d=regKeep(e.target);for(const doc of Object.values(d._registrationUploads || {}))if(doc.applied)doc.applied=doc.applied.filter(k=>k!==key);}
    if(registrationRoute() && key==='cEmail')registrationDraft().otpE=false;
    if(registrationRoute() && key==='cMobile')registrationDraft().otpM=false;
    if(registrationRoute()){storeRegistrationDraft(registrationDraft());save();}
    paintField(e.target);paintSummary();
  });
  document.addEventListener('focusout',e=>{if(controls().includes(e.target))checkField(e.target);});
  document.addEventListener('change',e=>{if(controls().includes(e.target) && ['SELECT','INPUT'].includes(e.target.tagName) && !['text','email','tel','password','file'].includes(e.target.type))checkField(e.target);});
  for(const action of ['uxItemSave','npaSave','justSave']) {
    const original=A[action];A[action]=async function(el){
      if(el.dataset.fieldChecking)return;el.dataset.fieldChecking='true';
      const a=fundingRoute(), record=UI.itemEdit?.draft || UI.modal, opened=UI.modal, id=el.dataset.it, count=a?.items.length, list=controls().filter(f=>f.closest('#modalRoot')), snaps=list.map(snapshot);
      try{
        await Promise.all(list.map(f=>checkField(f)));
        if(UI.modal!==opened || el.isConnected===false || list.some((f,i)=>snapshot(f)!==snaps[i]))return;
        if(Object.values(record?._fieldChecks || {}).some(s=>['error','checking','pending'].includes(s.state))){toast('Correct the field errors before saving.',true);return;}
        const saved=JSON.parse(JSON.stringify(record?._fieldChecks || {})), result=original.call(A,el);
        if(a && !UI.modal){const it=id ? a.items.find(x=>x.id===id) : a.items.length>count ? a.items.at(-1) : null;if(it){it._fieldChecks=saved;save();}}
        return result;
      }finally{delete el.dataset.fieldChecking;}
    };
  }
  function recheckSaved(){
    const a=fundingRoute();if(!a)return Promise.resolve();
    const signature=reviewSignature(a), previous=savedRuns.get(a);if(previous?.signature===signature)return previous.promise;
    const run={signature,promise:recheckSavedNow(a)};savedRuns.set(a,run);
    return run.promise.finally(()=>{if(savedRuns.get(a)===run)savedRuns.delete(a);});
  }
  async function recheckSavedNow(a){
    for(const record of allRecords()){
      const isItem=record!==a;
      for(const [key,type,label] of (isItem?[['uxQty','number','Quantity'],['uxUnit','number','Unit price'],['uxPlan','textarea','Implementation plan']]:[['project','text','Project / site'],['objective','textarea','Project objective'],['schemes','text','Funding schemes']])){
        if(!checks(record)[key])checks(record)[key]={key,type,label,tagName:'INPUT',step:isItem?'2':key==='schemes'?'schemes':'1',state:'pending'};
      }
      for(const [key,e] of Object.entries(record._fieldChecks || {})){
        // Declarations belong to the current form, not to saved application data.
        if(e.type==='file' || /^quotation-link-/.test(key) || ['d1','d2','d3'].includes(key))continue;
        let value=record[isItem ? itemKeys[key] || key : key];
        if(value===undefined){if(required.has(key))value='';else continue;}
        const f={name:key,id:'',value:String(value),type:e.type || 'text',tagName:e.tagName || 'INPUT',options:e.options || [],checked:!!value,dataset:{},labels:[{textContent:e.label}],getAttribute:()=>null,closest:()=>null};
        if(Array.isArray(value)){f.type='text';f.value=value.join(',');}
        f._current=()=>JSON.stringify([record[isItem?itemKeys[key] || key:key],a.project,a.schemes,record.qty,record.unit]);f._expected=f._current();
        f._snapshot=JSON.stringify([value,null,businessText.has(key)?[a.project,a.schemes,isItem?record.qty:undefined,isItem?record.unit:undefined]:null]);
        await checkField(f,true,{record,a,id:'funding:'+a.id+(isItem?':item:'+record.id:'')});
      }
    }
  }
  for(const action of ['regSubmit','wSubmit','wEndorseReq']) {
    const original=A[action];if(!original)continue;
    A[action]=async function(el){
      if(action==='regSubmit' && workflowConnected())return original.call(A,el);
      if(el.dataset.fieldChecking==='true')return;
      el.dataset.fieldChecking='true';
      try {
        const list=controls().filter(f=>!f.closest('#modalRoot')), snaps=list.map(snapshot);
        await Promise.all(list.map(f=>checkField(f)));
        await recheckSaved();
        if(el.isConnected===false || list.some((f,i)=>snapshot(f)!==snaps[i]))return;
        const bad=allRecords().flatMap(r=>Object.values(r._fieldChecks || {})).find(s=>s.state==='error' || s.state==='checking' || s.state==='pending');
        if(bad){if(registrationRoute()){UI.err=Object.fromEntries(Object.values(registrationDraft()._fieldChecks || {}).filter(s=>s.state==='error').map(s=>[s.key,s.message]));render();}paintSummary();toast('Review the latest field checks before submitting.',true);return;}
        return original.call(A,el);
      } finally {delete el.dataset.fieldChecking;}
    };
  }
  window.CitfFieldChecks={checkField,paint,uploadRegistration,typedValue,localResult,activeScope};
  paint();
})();

/* END ITEM89 FIELD CHECKS */
