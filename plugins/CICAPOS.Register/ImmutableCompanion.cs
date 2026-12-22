using System.Text.Json.Nodes;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

// Immutable file publication: never overwrite the dependency used by an older Flow.
internal static class ImmutableCompanion
{
    internal sealed record Plan(Guid Id,string Name,string Hash,string Bytes,string Metadata,bool Existing,string? Version);
    internal static string Name(string hash)=>"citf-field-checks-"+hash[..16]+".js";
    internal static Guid Id(string hash)=>new(Convert.FromHexString(hash[..32]));
    static void Need(bool ok,string code)=>ScopedDeployment.Need(ok,code);
    static Entity? Find(IOrganizationService service,string name,Guid id)
    {
        var query=new QueryExpression("powerpagecomponent")
        {ColumnSet=new ColumnSet("name","content","powerpagesiteid","powerpagecomponenttype","versionnumber")};
        query.Criteria.FilterOperator=LogicalOperator.Or;
        query.Criteria.AddCondition("powerpagecomponentid",ConditionOperator.Equal,id);
        var named=query.Criteria.AddFilter(LogicalOperator.And);
        named.AddCondition("powerpagesiteid",ConditionOperator.Equal,PortalWebFileDeployment.SiteId);
        var files=named.AddFilter(LogicalOperator.Or);
        files.AddCondition("name",ConditionOperator.Equal,name);
        files.AddCondition("powerpagecomponenttype",ConditionOperator.Equal,3);
        var rows=service.RetrieveMultiple(query);
        Need(!rows.MoreRecords,"IMMUTABLE_FILE_INVENTORY_INCOMPLETE");
        var relevant=rows.Entities.Where(r=>r.Id==id || r.GetAttributeValue<string>("name")==name
            || JsonNode.Parse(r.GetAttributeValue<string>("content") ?? "{}")?["partialurl"]?.ToString()==name).ToArray();
        Need(relevant.Length<=1,"IMMUTABLE_FILE_IDENTITY_COLLISION");
        var row=relevant.SingleOrDefault();
        if(row!=null)
        {
            Need(row.Id==id && row.LogicalName=="powerpagecomponent"
                && row.GetAttributeValue<string>("name")==name
                && row.GetAttributeValue<EntityReference>("powerpagesiteid") is {LogicalName:"powerpagesite"} site
                && site.Id==PortalWebFileDeployment.SiteId
                && row.GetAttributeValue<OptionSetValue>("powerpagecomponenttype")?.Value==3,"IMMUTABLE_FILE_IDENTITY_MISMATCH");
            var meta=JsonNode.Parse(ScopedDeployment.Text(row,"content"))!;
            Need(meta["partialurl"]?.ToString()==name && meta["filename"]?.ToString()==name
                && meta["name"]?.ToString()==name && meta["mimetype"]?.ToString()=="application/javascript"
                && meta["hiddenfromsitemap"]?.GetValue<bool>()==true
                && meta["excludefromsearch"]?.GetValue<bool>()==true
                && meta["enabletracking"]?.GetValue<bool>()==false,"IMMUTABLE_FILE_METADATA_MISMATCH");
            ScopedDeployment.Version(row);
        }
        return row;
    }
    internal static string Verify(IOrganizationService service,string name,string hash)
    {
        Need(hash.Length==64 && Name(hash)==name,"IMMUTABLE_FILE_REFERENCE_MISMATCH");
        var row=Find(service,name,Id(hash));Need(row!=null,"IMMUTABLE_FILE_MISSING");
        var bytes=PortalWebFileDeployment.Download(service,row!.ToEntityReference(),65536);
        Need(ScopedDeployment.Hash(bytes)==hash,"IMMUTABLE_FILE_BYTES_MISMATCH");return hash;
    }
    internal static Plan Prepare(IOrganizationService service,string html,byte[] bytes)
    {
        var reference=PortalWebFileDeployment.ReadReference(html);
        Need(reference!=null && reference.Value.Name==Name(reference.Value.Hash),"IMMUTABLE_FILE_REFERENCE_REQUIRED");
        var hash=reference!.Value.Hash;var name=Name(hash);var id=Id(hash);
        Need(bytes.Length>0 && bytes.Length<=65536 && ScopedDeployment.Hash(bytes)==hash,"IMMUTABLE_FILE_INPUT_MISMATCH");
        // Reuse the existing site's validated JS metadata; no settings or permissions change.
        var template=PortalWebFileDeployment.Prepare(service,"<script src=\"/citf-field-checks.js?v="+hash+"\"></script>",bytes,true);
        var row=Find(service,name,id);
        if(row!=null)
        {
            Verify(service,name,hash);
            return new(id,name,hash,Convert.ToBase64String(bytes),ScopedDeployment.Text(row,"content"),true,ScopedDeployment.Version(row));
        }
        var meta=JsonNode.Parse(template.Metadata)!;
        meta["partialurl"]=name;meta["filename"]=name;meta["name"]=name;
        return new(id,name,hash,Convert.ToBase64String(bytes),meta.ToJsonString(),false,null);
    }
    internal static void Preflight(IOrganizationService service,Plan plan)
    {
        Need(plan.Id==Id(plan.Hash) && plan.Name==Name(plan.Hash),"IMMUTABLE_PLAN_IDENTITY_MISMATCH");
        var current=Prepare(service,"<script src=\"/"+plan.Name+"?v="+plan.Hash+"\"></script>",Convert.FromBase64String(plan.Bytes));
        Need(current==plan,"IMMUTABLE_FILE_PREWRITE_DRIFT");
    }
    internal static void Apply(IOrganizationService service,Plan plan)
    {
        Preflight(service,plan);
        if(!plan.Existing)
        {
            var row=new Entity("powerpagecomponent",plan.Id)
            { ["name"]=plan.Name,["content"]=plan.Metadata,["powerpagecomponenttype"]=new OptionSetValue(3),
              ["powerpagesiteid"]=new EntityReference("powerpagesite",PortalWebFileDeployment.SiteId)};
            Need(service.Create(row)==plan.Id,"IMMUTABLE_FILE_CREATE_ID_MISMATCH");
            PortalWebFileDeployment.UploadAndVerify(service,row.ToEntityReference(),plan.Name,
                Convert.FromBase64String(plan.Bytes),"application/javascript",plan.Hash);
        }
        Verify(service,plan.Name,plan.Hash);
        var final=Find(service,plan.Name,plan.Id)!;
        Need(ScopedDeployment.Text(final,"content")==plan.Metadata,"IMMUTABLE_FILE_READBACK_METADATA_MISMATCH");
    }
}
