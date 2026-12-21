// Item 78 extension: synthetic data only. The original Company/PAL fixture is preserved.
const opsFixtures = typeof module !== 'undefined' ? structuredClone(require('./d365-company-pal.cjs')) : fixtures;
opsFixtures.cicapos_fundingapplication[0]['cicapos_status@OData.Community.Display.V1.FormattedValue'] = 'Submitted';
Object.assign(opsFixtures, {
  cicapos_disbursementrequest:[
    {cicapos_disbursementrequestid:'dr-1',cicapos_name:'DR-SYNTHETIC-1',_cicapos_fundingapplicationid_value:'funding-1',cicapos_status:542400001,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Assigned',cicapos_claimedamount:1250,cicapos_instalmenttype:542400000,cicapos_reviewrequired:false,cicapos_spotcheckselected:true,_cicapos_casehandlerid_value:'11111111-1111-4111-8111-111111111111','_cicapos_casehandlerid_value@OData.Community.Display.V1.FormattedValue':'Synthetic Officer'},
    {cicapos_disbursementrequestid:'dr-2',cicapos_name:'DR-SYNTHETIC-2',_cicapos_fundingapplicationid_value:'missing-funding',cicapos_status:542400006,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Approved',cicapos_claimedamount:null,cicapos_instalmenttype:542400002},
    {cicapos_disbursementrequestid:'dr-3',cicapos_name:'DR-SYNTHETIC-3',cicapos_status:542400001,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Submitted',cicapos_claimedamount:0}
  ],
  cicapos_disbursementline:[{cicapos_disbursementlineid:'line-1',_cicapos_disbursementrequestid_value:'dr-1',_cicapos_fundingitemid_value:'funding-item-1',cicapos_claimamount:500,cicapos_spentamount:600},{cicapos_disbursementlineid:'line-other',_cicapos_disbursementrequestid_value:'dr-2',_cicapos_fundingitemid_value:'missing-item',cicapos_claimamount:null}],
  cicapos_payment:[{cicapos_paymentid:'pay-1',cicapos_name:'PAY-SYNTHETIC-1',_cicapos_disbursementrequestid_value:'dr-1',cicapos_amount:300,cicapos_status:542400000,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Compiled',cicapos_paidon:null},{cicapos_paymentid:'pay-2',cicapos_name:'PAY-SYNTHETIC-2',_cicapos_disbursementrequestid_value:'dr-1',cicapos_amount:200,cicapos_status:542400003,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Paid',cicapos_paidon:'2026-12-20T00:00:00Z'}],
  cicapos_inspection:[{cicapos_inspectionid:'inspection-1',cicapos_name:'INSP-SYNTHETIC-1',_cicapos_fundingapplicationid_value:'funding-1',cicapos_status:542400000,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Scheduled',cicapos_method:542400000,'cicapos_method@OData.Community.Display.V1.FormattedValue':'Random',cicapos_result:542400000,'cicapos_result@OData.Community.Display.V1.FormattedValue':'Pending',cicapos_notes:'Synthetic inspection note',cicapos_scheduledon:null,_cicapos_schemeid_value:'scheme-1'},
    {cicapos_inspectionid:'inspection-missing',cicapos_name:'INSP-SYNTHETIC-MISSING',_cicapos_fundingapplicationid_value:'missing-funding',cicapos_status:542400002,'cicapos_status@OData.Community.Display.V1.FormattedValue':'Completed'}],
  cicapos_inspectionsamplingrate:[{cicapos_inspectionsamplingrateid:'rate-1',_cicapos_schemeid_value:'scheme-1',cicapos_samplepercent:null,cicapos_isactive:true},{cicapos_inspectionsamplingrateid:'rate-2',cicapos_samplepercent:25,cicapos_isactive:true}]
});
opsFixtures.cicapos_casequery.push(
  {cicapos_casequeryid:'query-none',cicapos_name:'QUERY-SYNTHETIC-NO-PARENT',cicapos_question:'Synthetic unlinked question',cicapos_status:542400000},
  {cicapos_casequeryid:'query-multiple',cicapos_name:'QUERY-SYNTHETIC-MULTIPLE',cicapos_question:'Synthetic multiple typed lookups',cicapos_status:542400001,_cicapos_palapplicationid_value:'request-1',_cicapos_disbursementrequestid_value:'dr-1',_cicapos_fundingapplicationid_value:'funding-1'},
  {cicapos_casequeryid:'query-answer',cicapos_name:'QUERY-SYNTHETIC-ANSWER',cicapos_question:'Synthetic dated question',cicapos_answer:'Synthetic undated reply',cicapos_status:542400002,_cicapos_fundingapplicationid_value:'funding-1',cicapos_askedon:'2026-12-19T00:00:00Z'}
);
if (typeof module !== 'undefined') module.exports = opsFixtures;
if (typeof window !== 'undefined') {
  const opsMode = new URLSearchParams(location.search).get('fixture') || 'normal';
  const opsOriginalRead = window.Xrm.WebApi.retrieveMultipleRecords;
  window.opsFixtureRead = opsOriginalRead;
  window.fixtureReads = [];
  window.Xrm.WebApi.retrieveMultipleRecords = async function(entity,query) {
    window.fixtureReads.push({entity,query});
    const target = ['cicapos_casequery','cicapos_disbursementrequest','cicapos_inspection'].includes(entity);
    if (target && ['ops-error','ops-permission'].includes(opsMode)) throw Error(opsMode === 'ops-permission' ? '403 synthetic access denied' : 'Synthetic primary read failure');
    if (['cicapos_disbursementline','cicapos_payment','cicapos_inspectionsamplingrate'].includes(entity) && opsMode === 'ops-related-error') throw Error('Synthetic related read failure');
    if (entity === 'cicapos_fundingapplication' && opsMode === 'ops-parent-error') throw Error('403 synthetic funding read denied');
    if (opsMode === 'ops-zero-lines' && entity === 'cicapos_disbursementline') return {entities:[]};
    return opsOriginalRead.call(this,entity,query);
  };
}
