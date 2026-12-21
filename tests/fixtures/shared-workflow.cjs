const id = n => `${String(n).padStart(8,'0')}-1111-4111-8111-111111111111`;
const A=id(1),B=id(2),contact=id(3),F=id(4),G=id(5),U=id(6),N=id(7),R=id(8),R2=id(9),PAL=id(10);
module.exports={id,A,B,contact,F,G,U,N,R,R2,PAL, tables:{
  contact:[{contactid:contact,_parentcustomerid_value:A,'_parentcustomerid_value@Microsoft.Dynamics.CRM.lookuplogicalname':'account'}],
  account:[{accountid:A,name:'Same company name',accountnumber:'ACCOUNT-A'},{accountid:B,name:'Same company name',accountnumber:'ACCOUNT-B'}],
  cicapos_companyregistration:[
    {cicapos_companyregistrationid:R,cicapos_legalname:'Registration one',cicapos_brnumber:'REG-BR-ONE',_cicapos_accountid_value:A},
    {cicapos_companyregistrationid:R2,cicapos_legalname:'Registration two',cicapos_brnumber:'REG-BR-TWO',_cicapos_accountid_value:A}],
  cicapos_fundingapplication:[
    {cicapos_fundingapplicationid:F,cicapos_name:'FUND-A',cicapos_projectname:'Project A',cicapos_status:542400001,_cicapos_applicantid_value:A},
    {cicapos_fundingapplicationid:G,cicapos_name:'FUND-B',cicapos_status:542400001,_cicapos_applicantid_value:B},
    {cicapos_fundingapplicationid:U,cicapos_name:'UNKNOWN',cicapos_status:542400001},
    {cicapos_fundingapplicationid:N,cicapos_name:'NULL',cicapos_status:542400001,_cicapos_applicantid_value:null}],
  cicapos_palapplication:[{cicapos_palapplicationid:PAL,cicapos_productname:'Application A',_cicapos_applicantid_value:A},{cicapos_palapplicationid:id(11),cicapos_productname:'Unknown applicant'}]
}};
