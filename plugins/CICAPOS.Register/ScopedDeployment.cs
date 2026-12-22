using System.Reflection;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

// Every plan is local and private. All objects are read before the first write.
// No Ensure/Create, PublishAll, sitemap cache revision, or write retry is allowed here.
internal static class ScopedDeployment
{
    internal const string Host = "org1f690222.crm5.dynamics.com";
    internal static readonly Guid Site = new("ea8078b2-2728-4878-9694-7992c3061c1b");
    internal static readonly Guid Flow = new("a5100001-e2e1-4111-8111-6045bd5910f2");
    internal static readonly Guid FlowRoot = new("a5100001-e2e1-4111-8111-6045bd5910f1");
    internal static readonly Guid Language = new("54124646-8ab8-40d3-bb55-bcdf19b50545");
    internal static readonly Guid Wrapper = new("a5100001-e2e1-4111-8111-6045bd5910d5");
    internal static readonly Guid App = new("d66dfdcd-a2e1-f111-84ea-7ced8dff73d3");
    internal static readonly Guid Sitemap = new("73536cc7-a2e1-f111-84ea-6045bd5918b8");
    internal sealed record Patch(string Domain, string Table, Guid Id, string NameColumn, string Name,
        string[] Columns, string Original, string Version, string Candidate, string Field, bool Publish);
    internal sealed record Plan(string Environment, DateTimeOffset Captured, List<Patch> Patches, string Guard, AppSitemapDeployment.Plan? Navigation = null, string? CompanionHash = null, ImmutableCompanion.Plan? Companion = null);
    internal static void Need(bool value, string code) { if (!value) throw new InvalidOperationException(code); }
    internal static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    internal static string Hash(string value) => Hash(Encoding.UTF8.GetBytes(value));
    static byte[] Input(JsonObject request,string key)
    {
        var bytes=File.ReadAllBytes(request[key]!.GetValue<string>());
        Need(Hash(bytes)==request[key+"Sha256"]?.GetValue<string>(),"LOCAL_CANDIDATE_HASH_MISMATCH");return bytes;
    }
    static string InputText(JsonObject request,string key)=>new UTF8Encoding(false,true).GetString(Input(request,key));
    static void PrivateWrite(string path,string value)
    {
        var temporary=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try
        {
            var options=new FileStreamOptions{Mode=FileMode.CreateNew,Access=FileAccess.Write};
            if(!OperatingSystem.IsWindows())options.UnixCreateMode=UnixFileMode.UserRead|UnixFileMode.UserWrite;
            using(var stream=new FileStream(temporary,options))stream.Write(Encoding.UTF8.GetBytes(value));
            File.Move(temporary,path,true);
        }
        finally{if(File.Exists(temporary))File.Delete(temporary);}
    }
    internal static string Text(Entity row, string key) => row.GetAttributeValue<string>(key)
        ?? throw new InvalidOperationException("REQUIRED_FIELD_MISSING_" + key);
    internal static string Version(Entity row)
    {
        Need(long.TryParse(row.RowVersion, out var value) && value > 0, "ROW_VERSION_REQUIRED");
        return row.RowVersion!;
    }
    internal static string Normalize(object? value) => value switch
    {
        null => "null", string s => "s:" + s, bool b => "b:" + b,
        Guid id => "g:" + id.ToString("D"),
        int n => "i:" + n.ToString(System.Globalization.CultureInfo.InvariantCulture),
        long n => "l:" + n.ToString(System.Globalization.CultureInfo.InvariantCulture),
        OptionSetValue o => "o:" + o.Value,
        EntityReference r => "r:" + r.LogicalName + ":" + r.Id.ToString("D"),
        BooleanManagedProperty m => "m:" + m.Value + ":" + m.CanBeChanged,
        DateTime t => "t:" + t.ToUniversalTime().ToString("O"),
        byte[] bytes => "bytes:" + Hash(bytes),
        _ => throw new InvalidOperationException("UNSUPPORTED_FIELD_FORMAT")
    };
    internal static string Fingerprint(Entity row, IEnumerable<string> fields) => Hash(JsonSerializer.Serialize(
        fields.OrderBy(x => x, StringComparer.Ordinal).Select(f => new[] { f, Normalize(row.GetAttributeValue<object>(f)) })));
    static readonly HashSet<string> SystemFields = new(StringComparer.Ordinal)
    {
        "organizationid", "solutionid", "supportingsolutionid", "componentstate", "overwritetime", "versionnumber",
        "createdon", "createdby", "createdonbehalfby", "modifiedon", "modifiedby", "modifiedonbehalfby",
        "importsequencenumber", "overriddencreatedon"
    };
    internal static string[] BusinessFields(IOrganizationService service, string table)
    {
        var response = (RetrieveEntityResponse)service.Execute(new RetrieveEntityRequest
            { LogicalName = table, EntityFilters = EntityFilters.Attributes });
        var result = response.EntityMetadata.Attributes.Where(a => a.LogicalName != null
            && a.IsValidForRead == true && (a.IsValidForCreate == true || a.IsValidForUpdate == true)
            && a.IsLogical != true && a.AttributeOf == null && a.LogicalName != table + "id"
            && !SystemFields.Contains(a.LogicalName)).Select(a => a.LogicalName!).OrderBy(x => x, StringComparer.Ordinal).ToArray();
        Need(result.Length > 0, "BUSINESS_METADATA_REQUIRED");
        return result;
    }
    internal static Entity Read(IOrganizationService service, string table, Guid id, string nameColumn,
        string name, string[] fields, bool draft = false)
    {
        var q = new QueryExpression(table) { ColumnSet = new ColumnSet(fields.Append(nameColumn).Append("versionnumber").Distinct().ToArray()) };
        q.Criteria.AddCondition(table + "id", ConditionOperator.Equal, id);
        var rows = draft ? ((RetrieveUnpublishedMultipleResponse)service.Execute(
            new RetrieveUnpublishedMultipleRequest { Query = q })).EntityCollection : service.RetrieveMultiple(q);
        Need(!rows.MoreRecords && rows.Entities.Count == 1, "OBJECT_NOT_UNIQUE");
        var row = rows.Entities[0];
        Need(row.LogicalName == table && row.Id == id && Text(row, nameColumn) == name, "OBJECT_IDENTITY_MISMATCH");
        return row;
    }
    internal static Entity NoDraft(IOrganizationService service, string table, Guid id, string nameColumn,
        string name, string[] fields)
    {
        var live = Read(service, table, id, nameColumn, name, fields);
        var draft = Read(service, table, id, nameColumn, name, fields, true);
        Need(Fingerprint(live, fields) == Fingerprint(draft, fields), "UNPUBLISHED_BUSINESS_FIELDS_" + table);
        Version(draft);
        return draft;
    }
    static void Concurrency(IOrganizationService service, string table)
    {
        var response = (RetrieveEntityResponse)service.Execute(new RetrieveEntityRequest
            { LogicalName = table, EntityFilters = EntityFilters.Entity });
        Need(response.EntityMetadata.IsOptimisticConcurrencyEnabled == true, "CONCURRENCY_UNAVAILABLE_" + table);
    }
    internal static Entity ReadFlow(IOrganizationService service)
    {
        var row = Read(service, "powerpagecomponent", Flow, "name", "Flow",
            ["name", "content", "powerpagesiteid", "powerpagesitelanguageid", "powerpagecomponenttype"]);
        Need(row.GetAttributeValue<EntityReference>("powerpagesiteid")?.Id == Site
            && row.GetAttributeValue<EntityReference>("powerpagesitelanguageid")?.Id == Language
            && row.GetAttributeValue<OptionSetValue>("powerpagecomponenttype")?.Value == 2, "FLOW_IDENTITY_MISMATCH");
        var content = JsonNode.Parse(Text(row, "content"))!.AsObject();
        Need(content["powerpagesiteid"]?.GetValue<string>() == Site.ToString("D")
            && content["rootwebpageid"]?.GetValue<string>() == FlowRoot.ToString("D")
            && content["partialurl"]?.GetValue<string>() == "flow" && content["title"] != null
            && content["copy"] is JsonValue, "FLOW_CONTENT_IDENTITY_MISMATCH");
        Version(row); return row;
    }
    internal static string AppGuard(IOrganizationService service)
    {
        var app = NoDraft(service, "appmodule", App, "uniquename", "cicapos_CICCRMAPP", BusinessFields(service, "appmodule"));
        var fields = BusinessFields(service, "sitemap");
        Need(fields.Contains("sitemapxml"), "SITEMAP_METADATA_INCOMPLETE");
        var map = NoDraft(service, "sitemap", Sitemap, "sitemapname", "CITF Operation Platform", fields);
        return Fingerprint(app, BusinessFields(service, "appmodule")) + ":" + Version(app)
            + ":" + Fingerprint(map, fields) + ":" + Version(map);
    }
    static Entity Assembly(IOrganizationService service)
    {
        var q = new QueryExpression("pluginassembly") { ColumnSet = new ColumnSet("name", "content", "publickeytoken", "version", "culture", "versionnumber") };
        q.Criteria.AddCondition("name", ConditionOperator.Equal, "CICAPOS.Plugins");
        var rows = service.RetrieveMultiple(q);
        Need(!rows.MoreRecords && rows.Entities.Count == 1, "EXISTING_ASSEMBLY_REQUIRED");
        Version(rows.Entities[0]); return rows.Entities[0];
    }
    static string BackendGuard(IOrganizationService service, Entity assembly, IEnumerable<string>? candidateTypes = null)
    {
        var q = new QueryExpression("plugintype") { ColumnSet = new ColumnSet("typename", "pluginassemblyid", "versionnumber") };
        q.Criteria.AddCondition("pluginassemblyid", ConditionOperator.Equal, assembly.Id);
        var rows = service.RetrieveMultiple(q);Need(!rows.MoreRecords && rows.Entities.Count > 0, "PLUGIN_TYPES_REQUIRED");
        if(candidateTypes!=null)Need(rows.Entities.All(t=>candidateTypes.Contains(Text(t,"typename"))),"PLUGIN_TYPE_SCHEMA_CHANGED");
        var apiQ = new QueryExpression("customapi") { ColumnSet = new ColumnSet("uniquename", "plugintypeid", "bindingtype", "isfunction", "isprivate", "versionnumber") };
        apiQ.Criteria.AddCondition("uniquename", ConditionOperator.Equal, "cicapos_AiAssist");
        var apis = service.RetrieveMultiple(apiQ);Need(!apis.MoreRecords && apis.Entities.Count == 1, "EXISTING_AI_API_REQUIRED");
        var api=apis.Entities[0];
        Need(rows.Entities.Any(t => t.Id == api.GetAttributeValue<EntityReference>("plugintypeid")?.Id
            && Text(t,"typename") == "CICAPOS.Plugins.AiAssistPlugin"), "AI_PLUGIN_BINDING_MISMATCH");
        var result = rows.Entities.Select(t => t.Id + ":" + Text(t, "typename") + ":" + Version(t)).OrderBy(x => x).ToList();
        result.Add(api.Id + ":" + Fingerprint(api, apiQ.ColumnSet.Columns) + ":" + Version(api));
        return Hash(string.Join("|",result));
    }
    internal static string[] PluginTypes(byte[] bytes)
    {
        using var stream=new MemoryStream(bytes);using var pe=new PEReader(stream);var reader=pe.GetMetadataReader();
        return reader.TypeDefinitions.Select(handle=>reader.GetTypeDefinition(handle)).Where(t=>t.GetInterfaceImplementations().Any(h=>
        {
            var contract=reader.GetInterfaceImplementation(h).Interface;
            if(contract.Kind!=HandleKind.TypeReference)return false;
            var reference=reader.GetTypeReference((TypeReferenceHandle)contract);
            return reader.GetString(reference.Namespace)=="Microsoft.Xrm.Sdk"&&reader.GetString(reference.Name)=="IPlugin";
        })).Select(t=>reader.GetString(t.Namespace)+"."+reader.GetString(t.Name)).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
    }
    static AssemblyName AssemblyIdentity(byte[] bytes)
    {
        using var stream=new MemoryStream(bytes);using var pe=new PEReader(stream);var reader=pe.GetMetadataReader();var definition=reader.GetAssemblyDefinition();
        var name=new AssemblyName{Name=reader.GetString(definition.Name),Version=definition.Version};name.SetPublicKey(reader.GetBlobBytes(definition.PublicKey));return name;
    }
    internal static Plan Prepare(IOrganizationService service, JsonObject request)
    {
        var domains = request["domains"]!.AsArray().Select(v => v!.GetValue<string>()).ToHashSet();
        Need(domains.All(d => new[] {"native","companion","flow","apps","backend","app"}.Contains(d)), "UNKNOWN_SDK_SCOPE");
        Need(!domains.Contains("companion") || domains.Contains("flow"),"COMPANION_REQUIRES_FLOW");
        ImmutableCompanion.Plan? companion=null;
        var patches = new List<Patch>();string guard=""; string? companionHash=null;
        void Add(string domain, Entity row, string nameKey, string name, string[] columns, string candidate, string field, bool publish)
        {
            Concurrency(service,row.LogicalName);
            patches.Add(new(domain,row.LogicalName,row.Id,nameKey,name,columns,Fingerprint(row,columns),Version(row),candidate,field,publish));
        }
        if(domains.Contains("flow"))
        {
            var row=ReadFlow(service);var raw=Text(row,"content");
            var before=InputText(request,"baselineFlow");
            if(request["baselineFlowRendered"]?.GetValue<bool>()!=true) before=FlowContent.InjectNovaBootstrap(before);
            var after=FlowContent.InjectNovaBootstrap(InputText(request,"candidateFlow"));
            var copy=JsonNode.Parse(raw)!["copy"]!.GetValue<string>();
            Need(copy==before||copy==after,"FLOW_DIFFERS_FROM_BASE_AND_CANDIDATE");
            if(domains.Contains("companion"))
            {
                PortalWebFileDeployment.VerifyExisting(service,before);
                companion=ImmutableCompanion.Prepare(service,after,Input(request,"candidateCompanion"));
                companionHash=companion.Hash;
            }
            else companionHash=PortalWebFileDeployment.VerifyExisting(service,after);
            var serialized=FlowContent.Serialize(raw,after);
            var left=JsonNode.Parse(raw)!.AsObject();var right=JsonNode.Parse(serialized)!.AsObject();
            left.Remove("copy");right.Remove("copy");Need(JsonNode.DeepEquals(left,right),"FLOW_METADATA_MUTATION");
            Add("flow",row,"name","Flow",["name","content","powerpagesiteid","powerpagesitelanguageid","powerpagecomponenttype"],serialized,"content",false);
        }
        if(domains.Contains("apps"))
        {
            guard=AppGuard(service);
            var fields=BusinessFields(service,"webresource");
            Need(new[]{"name","content","displayname","description","webresourcetype"}.All(fields.Contains),"WR_METADATA_INCOMPLETE");
            var row=NoDraft(service,"webresource",Wrapper,"name","cicapos_d365ops.html",fields);
            var before=request["baselineAppsSha256"]!.GetValue<string>();
            var bytes=Input(request,"candidateApps");
            Need(Hash(Convert.FromBase64String(Text(row,"content")))==before||Text(row,"content")==Convert.ToBase64String(bytes),"WR_DIFFERS_FROM_BASE_AND_CANDIDATE");
            Add("apps",row,"name","cicapos_d365ops.html",fields,Convert.ToBase64String(bytes),"content",true);
        }
        if(domains.Contains("backend"))
        {
            var bytes=Input(request,"candidateAssembly");var name=AssemblyIdentity(bytes);
            var row=Assembly(service);var token=Convert.ToHexString(name.GetPublicKeyToken()??[]).ToLowerInvariant();
            Need(name.Name=="CICAPOS.Plugins"&&token.Length>0&&Text(row,"publickeytoken")==token
                &&Text(row,"version")==name.Version!.ToString(),"ASSEMBLY_IDENTITY_OR_VERSION_CHANGED");
            var known=request["baselineAssemblySha256"]?.GetValue<string>();
            Need(known!=null,"EXPLICIT_DEPLOYED_ASSEMBLY_HASH_REQUIRED");
            Need(Hash(Convert.FromBase64String(Text(row,"content")))==known||Text(row,"content")==Convert.ToBase64String(bytes),"ASSEMBLY_DIFFERS_FROM_VERIFIED_BASELINE");
            var types=PluginTypes(bytes);Need(types.Length>0&&types.SequenceEqual(PluginTypes(Convert.FromBase64String(Text(row,"content")))),"PLUGIN_TYPE_SCHEMA_CHANGED");
            guard+="|"+BackendGuard(service,row,types);
            Add("backend",row,"name","CICAPOS.Plugins",["name","content","publickeytoken","version","culture"],
                Convert.ToBase64String(bytes),"content",false);
        }
        var navigation=domains.Contains("app")?AppSitemapDeployment.Prepare(service,
            InputText(request,"baselineSitemap"),InputText(request,"candidateSitemap")):null;
        return new("https://"+Host,DateTimeOffset.UtcNow,patches,guard,navigation,companionHash,companion);
    }
    static Entity Current(IOrganizationService service, Patch patch) => patch.Domain=="flow"?ReadFlow(service)
        :patch.Publish?NoDraft(service,patch.Table,patch.Id,patch.NameColumn,patch.Name,patch.Columns)
        :Read(service,patch.Table,patch.Id,patch.NameColumn,patch.Name,patch.Columns);
    internal static void Preflight(IOrganizationService service, Plan plan)
    {
        Need(plan.Environment=="https://"+Host&&DateTimeOffset.UtcNow-plan.Captured<TimeSpan.FromMinutes(15)
            &&plan.Captured<=DateTimeOffset.UtcNow.AddMinutes(1),"STALE_OR_FOREIGN_SDK_PLAN");
        if(plan.Companion!=null){Need(plan.Patches.Any(p=>p.Domain=="flow"),"COMPANION_REQUIRES_FLOW");ImmutableCompanion.Preflight(service,plan.Companion);}
        string guard="";
        if(plan.Patches.Any(p=>p.Domain=="apps"))guard=AppGuard(service);
        foreach(var patch in plan.Patches)
        {
            Need(patch.NameColumn=="name"&&patch.Field=="content"&&patch.Publish==(patch.Domain=="apps"),"INVALID_SCOPED_PATCH");
            Need(patch.Domain switch
            {
                "flow"=>patch.Table=="powerpagecomponent"&&patch.Id==Flow&&patch.Name=="Flow",
                "apps"=>patch.Table=="webresource"&&patch.Id==Wrapper&&patch.Name=="cicapos_d365ops.html",
                "backend"=>patch.Table=="pluginassembly"&&patch.Name=="CICAPOS.Plugins"&&Assembly(service).Id==patch.Id,
                _=>false
            },"SCOPED_TARGET_IDENTITY_MISMATCH");
            if(patch.Domain=="flow")
            {
                if(plan.Companion==null)VerifyCompanion(service,plan,patch);
                else
                {
                    var reference=PortalWebFileDeployment.ReadReference(JsonNode.Parse(patch.Candidate)!["copy"]!.GetValue<string>());
                    Need(reference?.Name==plan.Companion.Name && reference?.Hash==plan.Companion.Hash
                        && plan.CompanionHash==plan.Companion.Hash,"COMPANION_PLAN_BINDING_MISMATCH");
                }
            }
            Concurrency(service,patch.Table);var row=Current(service,patch);
            Need(Version(row)==patch.Version&&Fingerprint(row,patch.Columns)==patch.Original,"PREWRITE_OBJECT_DRIFT_"+patch.Domain);
            if(patch.Domain=="backend")guard+="|"+BackendGuard(service,row);
        }
        Need(guard==plan.Guard,"PREWRITE_GUARD_DRIFT");
        if(plan.Navigation!=null)AppSitemapDeployment.Preflight(service,plan.Navigation);
    }
    static void VerifyCompanion(IOrganizationService service, Plan plan, Patch patch)
    {
        var html=JsonNode.Parse(patch.Candidate)!["copy"]!.GetValue<string>();
        Need(PortalWebFileDeployment.VerifyExisting(service,html)==plan.CompanionHash,"PREWRITE_COMPANION_DRIFT");
    }
    internal static UpdateRequest Conditional(Patch patch) => new()
    {
        Target=new Entity(patch.Table,patch.Id){RowVersion=patch.Version,[patch.Field]=patch.Candidate},
        ConcurrencyBehavior=ConcurrencyBehavior.IfRowVersionMatches
    };
    internal static ExecuteTransactionRequest Transaction(Patch patch) => new()
    {
        Requests=new OrganizationRequestCollection {Conditional(patch),new PublishXmlRequest{ParameterXml=
            $"<importexportxml><webresources><webresource>{patch.Id:D}</webresource></webresources></importexportxml>"}},ReturnResponses=true
    };
    internal static List<string> Apply(IOrganizationService service, Plan plan, Action<List<string>,string> journal)
    {
        Preflight(service,plan);var completed=new List<string>();
        if(plan.Companion!=null)
        {
            try{ImmutableCompanion.Apply(service,plan.Companion);completed.Add("companion");journal(completed,"verified");}
            catch{journal(completed,"failed-companion-unconfirmed");throw new InvalidOperationException("SCOPED_STAGE_FAILED_companion; reconcile immutable file before a fresh run");}
        }
        foreach(var patch in plan.Patches)
        {
            try
            {
                var row=Current(service,patch);
                Need(Version(row)==patch.Version&&Fingerprint(row,patch.Columns)==patch.Original,"IMMEDIATE_PREWRITE_DRIFT");
                if(patch.Domain=="apps")Need(AppGuard(service)==plan.Guard.Split('|')[0],"IMMEDIATE_APP_OR_SITEMAP_DRIFT");
                if(patch.Domain=="backend")Need(BackendGuard(service,row)==plan.Guard[(plan.Guard.IndexOf('|')+1)..],"IMMEDIATE_BACKEND_CONTRACT_DRIFT");
                if(patch.Domain=="flow")VerifyCompanion(service,plan,patch);
                if(Text(row,patch.Field)!=patch.Candidate)
                {
                    if(patch.Publish){var reply=(ExecuteTransactionResponse)service.Execute(Transaction(patch));Need(reply.Responses.Count==2,"TRANSACTION_RESPONSE_INVALID");}
                    else service.Execute(Conditional(patch));
                }
                var final=Current(service,patch);
                Need(Text(final,patch.Field)==patch.Candidate,"SDK_READBACK_MISMATCH");
                Need(Fingerprint(row,patch.Columns.Where(f=>f!=patch.Field))==Fingerprint(final,patch.Columns.Where(f=>f!=patch.Field)),"SDK_UNRELATED_FIELD_CHANGED");
                if(patch.Domain=="apps")Need(AppGuard(service)==plan.Guard.Split('|')[0],"APP_OR_SITEMAP_READBACK_DRIFT");
                if(patch.Domain=="backend")Need(BackendGuard(service,final)==plan.Guard[(plan.Guard.IndexOf('|')+1)..],"BACKEND_CONTRACT_READBACK_DRIFT");
                completed.Add(patch.Domain);journal(completed,"verified");
            }
            catch
            {
                // A failure can be ambiguous. Read only, record it, and never retry writes.
                var state="unconfirmed";
                try{var final=Current(service,patch);state=Text(final,patch.Field)==patch.Candidate?"candidate-observed":Fingerprint(final,patch.Columns)==patch.Original?"original-observed":"drift-observed";}catch{}
                journal(completed,"failed-"+patch.Domain+"-"+state);
                throw new InvalidOperationException("SCOPED_STAGE_FAILED_"+patch.Domain+"; readback="+state+"; reconcile report before a fresh run");
            }
        }
        if(plan.Navigation!=null)
        {
            try{AppSitemapDeployment.Apply(service,plan.Navigation);completed.Add("app");journal(completed,"verified");}
            catch
            {
                var state="unconfirmed";try{AppSitemapDeployment.Verify(service,plan.Navigation);state="candidate-observed";}
                catch{try{AppSitemapDeployment.Preflight(service,plan.Navigation);state="original-observed";}catch{}}
                journal(completed,"failed-app-"+state);
                throw new InvalidOperationException("SCOPED_STAGE_FAILED_app; readback="+state+"; reconcile report before a fresh run");
            }
        }
        return completed;
    }
    internal static async Task<int> Run(string[] args)
    {
        try
        {
            Need(args.Length==5,"SCOPED_USAGE_MODE_INPUT_OUTPUT_HASH");
            var inputBytes=File.ReadAllBytes(args[2]);Need(Hash(inputBytes)==args[4],"SDK_INPUT_HASH_MISMATCH");
            using var service=await DeployAuthentication.ConnectAsync(new Uri("https://"+Host));
            Need(service.MaxRetryCount==0,"SDK_RETRY_DISABLE_FAILED");
            Need(service.IsReady&&service.ConnectedOrgUriActual?.Host==Host,"TARGET_ORGANIZATION_MISMATCH");
            if(args[1]=="prepare")
            {
                var request=JsonNode.Parse(inputBytes)!.AsObject();
                PrivateWrite(args[3],JsonSerializer.Serialize(Prepare(service,request)));
            }
            else
            {
                var plan=JsonSerializer.Deserialize<Plan>(inputBytes)!;
                if(args[1]=="preflight")Preflight(service,plan);
                else if(args[1]=="apply")Apply(service,plan,(done,state)=>PrivateWrite(args[3],JsonSerializer.Serialize(new{completed=done,state,
                    backendSha256=plan.Patches.Where(p=>p.Domain=="backend").Select(p=>Hash(Convert.FromBase64String(p.Candidate))).FirstOrDefault()})));
                else throw new InvalidOperationException("UNKNOWN_SCOPED_MODE");
            }
            Console.WriteLine("Scoped SDK "+args[1]+" completed.");return 0;
        }
        catch(Exception e)
        {
            // SDK faults can contain payloads. Only our fixed diagnostic codes are emitted.
            Console.Error.WriteLine(e is InvalidOperationException&&e.Message.All(c=>char.IsAsciiLetterUpper(c)||c=='_'||char.IsAsciiDigit(c))?e.Message:
                e is InvalidOperationException&&e.Message.StartsWith("SCOPED_STAGE_FAILED_")?e.Message:"Scoped SDK stopped; no automatic retry. Inspect the private stage report.");return 1;
        }
    }
}
