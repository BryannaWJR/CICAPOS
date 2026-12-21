// Local synthetic transport only; all non-GET requests fail before network.
window.fixtureWrites=[];window.fixtureReads=[];
window.shell={getTokenDeferred:()=>({done(fn){fn('local-synthetic-token');return this;},fail(){return this;}})};
const registrationRows=[{cicapos_companyregistrationid:'registration-live',_cicapos_accountid_value:'account-registered',cicapos_legalname:'Synthetic Registration Limited',cicapos_brnumber:'SYNTHETIC'}];
window.fetch=async function(url,opts={}) {
  if ((opts.method || 'GET') !== 'GET') {window.fixtureWrites.push({url,method:opts.method});throw Error('Local preview blocks writes');}
  window.fixtureReads.push(String(url));
  const mode=new URLSearchParams(location.search).get('fixture');
  if (String(url).includes('cicapos_companyregistrations')) return {ok:mode!=='permission',json:async()=>({value:mode==='empty'?[]:registrationRows})};
  return {ok:true,json:async()=>({value:[]})};
};
window.addEventListener('load',()=>{
  const u=S.users.find(u=>u.email==='company.admin.preview@example.com');
  S.sessions.portal=u.id;S.sessions.companyPortalOfficer=u.id;
  S.companies['account-unregistered']={id:'account-unregistered',nameEn:'Synthetic Registration Limited',type:'Contractor',status:'Verified',_live:true,_applicantOnly:true,contact:{},docs:[],history:[],ai:{flags:[]}};
  CUR=location.hash || '#/p/hub/queue';render();
});
