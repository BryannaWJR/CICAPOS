// Synthetic Dataverse payloads. No Sandbox record names, IDs, contact data or credentials.
const fmt = (key, text) => ({[key + '@OData.Community.Display.V1.FormattedValue']:text});
const fixtureOfficerOneId = '11111111-1111-4111-8111-111111111111';
const fixtureOfficerTwoId = '22222222-2222-4222-8222-222222222222';
const fixtures = {
  cicapos_companyregistration: [
    {cicapos_companyregistrationid:'registration-1',cicapos_name:'REG-SYNTHETIC-1',cicapos_legalname:'Synthetic Registration Limited',cicapos_brnumber:'SYNTHETIC',cicapos_status:542400002,...fmt('cicapos_status','Under review'),cicapos_companytype:542400000,...fmt('cicapos_companytype','Main Contractor'),cicapos_branchcode:'000',cicapos_submittedon:null,cicapos_brexpiry:null,_cicapos_accountid_value:'account-1'},
    {cicapos_companyregistrationid:'registration-2',cicapos_name:'REG-SYNTHETIC-2',cicapos_legalname:'Synthetic Approved Limited',cicapos_status:542400004,...fmt('cicapos_status','Approved'),cicapos_submittedon:'2026-12-18T00:00:00Z',_cicapos_accountid_value:'account-2'}
  ],
  cicapos_fundingscheme:[{cicapos_fundingschemeid:'scheme-1',cicapos_code:'ACT',cicapos_name:'Synthetic scheme'}],
  cicapos_fundingapplication:[{cicapos_fundingapplicationid:'funding-1',cicapos_name:'FUND-SYNTHETIC-1',cicapos_status:542400001,_cicapos_applicantid_value:'account-1',...fmt('_cicapos_applicantid_value','Synthetic Applicant Account'),createdon:'2026-12-18T00:00:00Z'}],
  cicapos_fundingitem:[{cicapos_fundingitemid:'funding-item-1',cicapos_name:'Synthetic equipment',_cicapos_preapprovedproductid_value:'product-1',_cicapos_fundingapplicationid_value:'funding-1',_cicapos_schemeid_value:'scheme-1',cicapos_unitprice:100,cicapos_quantity:1}],
  cicapos_preapprovedproduct:[
    {cicapos_preapprovedproductid:'product-1',cicapos_code:'SYN-PA-001',cicapos_name:'Synthetic Listed Equipment',cicapos_status:542400000,...fmt('cicapos_status','Listed'),cicapos_unitprice:100,cicapos_is4s:true,_cicapos_vendorid_value:'account-1',...fmt('_cicapos_vendorid_value','Synthetic Supplier Account'),_cicapos_schemeid_value:'scheme-1',cicapos_origin:null,cicapos_listedon:null},
    {cicapos_preapprovedproductid:'product-2',cicapos_code:'SYN-PA-002',cicapos_name:'Synthetic Archived Equipment',cicapos_status:542400099,...fmt('cicapos_status','Archived'),cicapos_unitprice:null,cicapos_is4s:false,_cicapos_schemeid_value:'scheme-1'}
  ],
  cicapos_palapplication:[
    {cicapos_palapplicationid:'request-1',cicapos_name:'PAL-SYNTHETIC-1',cicapos_productname:'Synthetic Equipment Revision',cicapos_kind:542400001,...fmt('cicapos_kind','Change request'),cicapos_status:542400003,...fmt('cicapos_status','Under review'),cicapos_proposedprice:125,cicapos_note:'Synthetic revision note',_cicapos_applicantid_value:'account-1',...fmt('_cicapos_applicantid_value','Synthetic Applicant Account'),_cicapos_casehandlerid_value:fixtureOfficerOneId,...fmt('_cicapos_casehandlerid_value','Synthetic Officer'),_cicapos_preapprovedproductid_value:'product-1',_cicapos_schemeid_value:'scheme-1',cicapos_submittedon:null,createdon:'2026-12-18T00:00:00Z'},
    {cicapos_palapplicationid:'request-2',cicapos_name:'PAL-SYNTHETIC-2',cicapos_productname:'Synthetic New Equipment',cicapos_kind:542400000,cicapos_status:542400000,cicapos_proposedprice:null,_cicapos_applicantid_value:'account-2',...fmt('_cicapos_applicantid_value','Synthetic Other Account'),_cicapos_schemeid_value:'scheme-1',createdon:'2026-12-18T00:00:00Z'}
  ],
  cicapos_disbursementrequest:[{cicapos_disbursementrequestid:'dr-1',cicapos_name:'DR-SYNTHETIC-1',_cicapos_fundingapplicationid_value:'funding-1',cicapos_status:542400001}],
  cicapos_casequery:[
    {cicapos_casequeryid:'query-1',cicapos_name:'QUERY-SYNTHETIC-1',cicapos_question:'Synthetic clarification',cicapos_status:542400000,_cicapos_palapplicationid_value:'request-1',cicapos_askedon:null,cicapos_duedate:null},
    {cicapos_casequeryid:'query-funding',cicapos_name:'QUERY-SYNTHETIC-FUNDING',cicapos_question:'Synthetic funding question',cicapos_status:542400000,_cicapos_fundingapplicationid_value:'funding-1'},
    {cicapos_casequeryid:'query-dr',cicapos_name:'QUERY-SYNTHETIC-DR',cicapos_question:'Synthetic disbursement question',cicapos_status:542400000,_cicapos_disbursementrequestid_value:'dr-1'},
    {cicapos_casequeryid:'query-missing',cicapos_name:'QUERY-SYNTHETIC-MISSING',cicapos_question:'Synthetic missing target',cicapos_status:542400000,_cicapos_palapplicationid_value:'missing-request'}
  ],
  systemuser:[{systemuserid:fixtureOfficerOneId,fullname:'Synthetic Officer'},{systemuserid:fixtureOfficerTwoId,fullname:'Synthetic Officer'}]
};
if (typeof module !== 'undefined') module.exports = fixtures;
if (typeof window !== 'undefined') {
  const mode = new URLSearchParams(location.search).get('fixture') || 'normal';
  window.fixtureWrites = [];
  window.Xrm = {
    Utility:{getGlobalContext:() => ({getClientUrl:() => location.origin,userSettings:{userName:'Synthetic acceptance session',roles:{forEach:() => {}}}})},
    WebApi:{
      async retrieveMultipleRecords(entity) {
        if (mode === 'loading') await new Promise(resolve => setTimeout(resolve,4000));
        if ((mode === 'error' || mode === 'permission') && ['cicapos_companyregistration','cicapos_preapprovedproduct','cicapos_palapplication'].includes(entity)) throw new Error(mode === 'permission' ? '403 synthetic access denied' : 'Synthetic read failure');
        if (mode === 'relations-error' && ['cicapos_fundingitem','cicapos_casequery'].includes(entity)) throw new Error('Synthetic related read failure');
        return {entities:mode === 'empty' ? [] : fixtures[entity] || []};
      },
      async retrieveRecord(){return {};},
      async updateRecord(...args){window.fixtureWrites.push(args);throw new Error('Synthetic preview blocks all writes');},
      async createRecord(...args){window.fixtureWrites.push(args);throw new Error('Synthetic preview blocks all writes');},
      async deleteRecord(...args){window.fixtureWrites.push(args);throw new Error('Synthetic preview blocks all writes');}
    }
  };
}
