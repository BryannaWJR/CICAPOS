using System.Text.Json.Nodes;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;
using Xunit;

public class ScopedDeploymentTests
{
    internal sealed class Fake : IOrganizationService
    {
        public readonly Dictionary<string,Entity> Rows = new();
        public Entity? Draft;
        public readonly Dictionary<string,Entity> OtherDrafts = new();
        public int Writes;
        public readonly List<string> ReadTables = new();
        public bool Concurrency = true, FailPublish;
        public PortalWebFileDeploymentTests.OfflineService? Asset;
        public Action? OnFlowRead;
        public int TransactionSubmissions;
        public Exception? TransientFailure;
        public Fake()
        {
            Rows["webresource"] = new Entity("webresource",ScopedDeployment.Wrapper) { RowVersion="17",
                ["name"]="cicapos_d365ops.html",["content"]=Convert.ToBase64String("old"u8.ToArray()),
                ["displayname"]="Existing Apps",["description"]="keep",["webresourcetype"]=new OptionSetValue(1)};
            var unique=Guid.Parse("00000000-0000-4000-8000-000000000040");
            Rows["appmodule"] = new Entity("appmodule",ScopedDeployment.App) {RowVersion="20",["name"]="Existing app",["uniquename"]="cicapos_CICCRMAPP",["description"]="app",["appmoduleidunique"]=unique};
            Rows["sitemap"] = new Entity("sitemap",ScopedDeployment.Sitemap) {RowVersion="21",["sitemapname"]="CITF Operation Platform",["sitemapxml"]="<SiteMap />"};
            Rows["appmodulecomponent"]=new Entity("appmodulecomponent",Guid.Parse("00000000-0000-4000-8000-000000000041")){RowVersion="30",
                ["appmoduleidunique"]=new EntityReference("appmodule",unique),["componenttype"]=new OptionSetValue(62),
                ["objectid"]=ScopedDeployment.Sitemap};
        }
        public static Entity Copy(Entity row)
        {
            var copy = new Entity(row.LogicalName,row.Id){RowVersion=row.RowVersion};
            foreach(var pair in row.Attributes)copy[pair.Key]=pair.Value;return copy;
        }
        public EntityCollection RetrieveMultiple(QueryBase query)
        {
            var q=(QueryExpression)query;
            ReadTables.Add(q.EntityName);
            if(q.EntityName=="powerpagecomponent" && q.Criteria.FilterOperator==LogicalOperator.Or)return Asset!.RetrieveMultiple(query);
            if(q.EntityName=="powerpagecomponent")OnFlowRead?.Invoke();
            if(q.EntityName=="appmodulecomponent")Assert.Equal(Rows["appmodule"]["appmoduleidunique"],q.Criteria.Conditions.Single().Values.Single());
            return new EntityCollection([Copy(Rows[q.EntityName])]);
        }
        public OrganizationResponse Execute(OrganizationRequest request)
        {
            if(request is RetrieveEntityRequest metadata)
            {
                var response=new RetrieveEntityResponse();
                var fields=Rows[metadata.LogicalName].Attributes.Keys.Select(name=>
                {
                    var field=new StringAttributeMetadata{LogicalName=name};
                    // Read-only metadata properties are supplied by the same SDK bag used on wire.
                    typeof(AttributeMetadata).GetProperty("IsValidForRead")!.SetValue(field,true);
                    typeof(AttributeMetadata).GetProperty("IsValidForCreate")!.SetValue(field,true);
                    typeof(AttributeMetadata).GetProperty("IsValidForUpdate")!.SetValue(field,true);
                    return (AttributeMetadata)field;
                }).ToArray();
                var entity=new EntityMetadata{LogicalName=metadata.LogicalName};
                typeof(EntityMetadata).GetProperty("IsOptimisticConcurrencyEnabled")!.SetValue(entity,Concurrency);
                typeof(EntityMetadata).GetProperty("Attributes")!.SetValue(entity,fields);
                response.Results["EntityMetadata"]=entity;return response;
            }
            if(request is RetrieveUnpublishedMultipleRequest unpublished)
            {
                var q=(QueryExpression)unpublished.Query;
                var response=new RetrieveUnpublishedMultipleResponse();response.Results["EntityCollection"]=new EntityCollection([Copy(q.EntityName=="webresource"&&Draft!=null?Draft:OtherDrafts.GetValueOrDefault(q.EntityName)??Rows[q.EntityName])]);return response;
            }
            if(request is ExecuteTransactionRequest transaction)
            {
                TransactionSubmissions++;
                Assert.Contains(transaction.Requests.Count,new[]{2,3});
                Assert.IsType<UpdateRequest>(transaction.Requests[0]);
                var publish=Assert.IsType<PublishXmlRequest>(transaction.Requests.Last());
                Assert.Equal(transaction.Requests.Count==2?$"<importexportxml><webresources><webresource>{ScopedDeployment.Wrapper:D}</webresource></webresources></importexportxml>":
                    $"<importexportxml><appmodules><appmodule>{ScopedDeployment.App:D}</appmodule></appmodules></importexportxml>",publish.ParameterXml);
                if(TransientFailure!=null)throw TransientFailure;
                if(FailPublish)throw new InvalidOperationException("synthetic publish failure");
                var responses=new OrganizationResponseCollection();
                foreach(var item in transaction.Requests.Take(transaction.Requests.Count-1))responses.Add(Execute(item));
                responses.Add(new PublishXmlResponse());var response=new ExecuteTransactionResponse();
                response.Results["Responses"]=responses;return response;
            }
            if(request is UpdateRequest update)
            {
                Assert.Equal(ConcurrencyBehavior.IfRowVersionMatches,update.ConcurrencyBehavior);
                var row=Rows[update.Target.LogicalName];
                if(row.RowVersion!=update.Target.RowVersion)throw new InvalidOperationException("version mismatch");
                Writes++;foreach(var pair in update.Target.Attributes)row[pair.Key]=pair.Value;
                row.RowVersion=(long.Parse(row.RowVersion)+1).ToString();return new UpdateResponse();
            }
            if(Asset!=null)return Asset.Execute(request);
            throw new NotSupportedException(request.RequestName);
        }
        public Guid Create(Entity entity)=>throw new Exception("Create forbidden");
        public void Update(Entity entity)=>throw new Exception("Unconditional Update forbidden");
        public void Delete(string entityName,Guid id)=>throw new Exception("Delete forbidden");
        public Entity Retrieve(string name,Guid id,ColumnSet columns)=>Asset!=null&&name=="powerpagesite"?Asset.Retrieve(name,id,columns):Copy(Rows[name]);
        public void Associate(string name,Guid id,Relationship relation,EntityReferenceCollection entities)=>throw new Exception();
        public void Disassociate(string name,Guid id,Relationship relation,EntityReferenceCollection entities)=>throw new Exception();
    }
    static ScopedDeployment.Plan Apps(Fake fake, string file) => ScopedDeployment.Prepare(fake,new JsonObject
    {
        ["domains"]=new JsonArray("apps"),["baselineAppsSha256"]=ScopedDeployment.Hash("old"),["candidateApps"]=file,["candidateAppsSha256"]=ScopedDeployment.Hash(File.ReadAllBytes(file))
    });
    [Theory]
    [InlineData("success")][InlineData("missing")][InlineData("hash")][InlineData("site")][InlineData("type")][InlineData("preflight-drift")][InlineData("immediate-drift")][InlineData("single-quote")][InlineData("decoy-text")][InlineData("decoy-attribute")][InlineData("url-tab")][InlineData("url-cr")][InlineData("url-lf")][InlineData("url-entity-tab")][InlineData("url-entity-cr")][InlineData("url-entity-lf")][InlineData("url-encoded-letter")][InlineData("url-encoded-dot")][InlineData("url-encoded-slash")][InlineData("legacy")][InlineData("url-named-tab")][InlineData("url-named-newline")][InlineData("url-unknown-entity")][InlineData("url-unknown-query")][InlineData("url-entity-query")][InlineData("external")][InlineData("external-query")][InlineData("external-escaped-query")]
    public void FlowDependencyFailsClosedAtPlanAndEveryWriteBoundary(string failure)
    {
        var file=Path.GetTempFileName();try
        {
            var bytes="existing asset"u8.ToArray();
            var html="<script src=\"/citf-field-checks.js?v="+ScopedDeployment.Hash(bytes)+"\"></script>";
            if(failure=="single-quote")html=html.Replace('\"','\'');
            if(failure.StartsWith("url-"))
            {
                var spelling=failure switch
                {
                    "url-tab"=>"citf-fi\teld-checks.js", "url-cr"=>"citf-fi\reld-checks.js", "url-lf"=>"citf-fi\neld-checks.js",
                    "url-entity-tab"=>"citf-fi&#9;eld-checks.js", "url-entity-cr"=>"citf-fi&#13;eld-checks.js", "url-entity-lf"=>"citf-fi&#10;eld-checks.js",
                    "url-named-tab"=>"citf-fi&Tab;eld-checks.js", "url-named-newline"=>"citf-fi&NewLine;eld-checks.js",
                    "url-unknown-entity"=>"citf-fi&UnknownNamedReference;eld-checks.js",
                    "url-encoded-letter"=>"%63itf-field-checks.js", "url-encoded-dot"=>"citf-field-checks%2ejs",
                    _=>"%2fcitf-field-checks.js"
                };
                html=html.Replace("citf-field-checks.js",spelling);
            }
            if(failure=="url-unknown-query")html="<script src='/ordinary.js?a=1&UnknownNamedReference;=x'></script>";
            if(failure=="url-entity-query")html="<script src='/ordinary.js?a=1&Tab;hidden=x'></script>";
            if(failure.StartsWith("external"))html="<script src='https://example.invalid/ordinary.js"+(failure switch
            {
                "external-query"=>"?a=1&mode=two", "external-escaped-query"=>"?a=1&amp;mode=two", _=>""
            })+"'></script>";
            if(failure=="legacy")html="<p>Legacy Flow without a companion</p>";
            if(failure.StartsWith("decoy-"))
            {
                var old="<script src=\"/citf-field-checks.js?v="+ScopedDeployment.Hash("old asset")+"\"></script>";
                html=old+(failure=="decoy-text"?html[8..^10]:"<div data-example='"+html+"'></div>");
            }
            var candidate=html+"<p>new</p>";File.WriteAllText(file,candidate);
            var asset=new PortalWebFileDeploymentTests.OfflineService(failure!="missing"){Uploaded=bytes};
            if(failure=="hash")asset.Failure="hash";
            if(failure=="site")asset.Failure="component-site";
            if(failure=="type")asset.Failure="component-type";
            var fake=new Fake{Asset=asset};
            var content=new JsonObject{["copy"]=FlowContent.InjectNovaBootstrap(candidate),["powerpagesiteid"]=ScopedDeployment.Site.ToString("D"),["rootwebpageid"]=ScopedDeployment.FlowRoot.ToString("D"),["partialurl"]="flow",["title"]="keep"};
            fake.Rows["powerpagecomponent"]=new Entity("powerpagecomponent",ScopedDeployment.Flow){RowVersion="16",["name"]="Flow",["content"]=content.ToJsonString(),["powerpagesiteid"]=new EntityReference("powerpagesite",ScopedDeployment.Site),["powerpagesitelanguageid"]=new EntityReference("powerpagesitelanguage",ScopedDeployment.Language),["powerpagecomponenttype"]=new OptionSetValue(2)};
            var request=new JsonObject{["domains"]=new JsonArray("flow"),["baselineFlow"]=file,["baselineFlowSha256"]=ScopedDeployment.Hash(candidate),["candidateFlow"]=file,["candidateFlowSha256"]=ScopedDeployment.Hash(candidate)};
            if(failure.StartsWith("url-")||new[]{"missing","hash","site","type","decoy-text","decoy-attribute"}.Contains(failure))Assert.ThrowsAny<Exception>(()=>ScopedDeployment.Prepare(fake,request));
            else
            {
                var plan=ScopedDeployment.Prepare(fake,request);
                if(failure=="preflight-drift")asset.Uploaded="drift"u8.ToArray();
                if(failure=="immediate-drift")
                {
                    var reads=0;fake.OnFlowRead=()=>{if(++reads==2)asset.Uploaded="drift"u8.ToArray();};
                }
                if(failure.StartsWith("external")||failure is "success" or "single-quote" or "legacy"){ScopedDeployment.Preflight(fake,plan);ScopedDeployment.Apply(fake,plan,(_,_)=>{});Assert.Equal(!failure.StartsWith("external")&&failure!="legacy",asset.ReadBack);}
                else Assert.ThrowsAny<Exception>(()=>ScopedDeployment.Apply(fake,plan,(_,_)=>{}));
            }
            Assert.Equal((failure.StartsWith("external")||failure is "success" or "single-quote" or "legacy")?1:0,fake.Writes);Assert.Empty(asset.Writes);Assert.Equal(0,asset.UploadStarts);
        }finally{File.Delete(file);}
    }
    [Fact]
    public void TransientFailureIsSubmittedOnceAndSdkRetryOptionCanBeZeroWithoutConnecting()
    {
        using var client=new Microsoft.PowerPlatform.Dataverse.Client.ServiceClient(
            new Microsoft.PowerPlatform.Dataverse.Client.Model.ConnectionOptions(),true,
            new Microsoft.PowerPlatform.Dataverse.Client.Model.ConfigurationOptions{MaxRetryCount=0});
        client.MaxRetryCount=0;Assert.Equal(0,client.MaxRetryCount);Assert.False(client.IsReady);
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"candidate");var fake=new Fake{TransientFailure=new TimeoutException("synthetic transient")};var plan=Apps(fake,file);
            Assert.Throws<InvalidOperationException>(()=>ScopedDeployment.Apply(fake,plan,(_,_)=>{}));
            Assert.Equal(1,fake.TransactionSubmissions);Assert.Equal(0,fake.Writes);
        }finally{File.Delete(file);}
    }
    [Fact]
    public async Task InvalidSealedInputFailsBeforeAuthentication()
    {
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"synthetic input");
            Assert.Equal(1,await ScopedDeployment.Run(["--scoped","apply",file,file+".report",new string('0',64)]));
            Assert.False(File.Exists(file+".report"));
        }finally{File.Delete(file);}
    }
    [Fact]
    public void BackendOnlyUpdatesExistingAssemblyWithVerifiedHashAndStableApiBinding()
    {
        var original=Path.GetFullPath(Path.Combine(System.AppContext.BaseDirectory,"../../../../CICAPOS.Plugins/bin/Release/net462/CICAPOS.Plugins.dll"));
        var bytes=File.ReadAllBytes(original);var file=Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(file,bytes.Concat(new byte[]{0}).ToArray());
            var identity=System.Reflection.AssemblyName.GetAssemblyName(original);var fake=new Fake();
            var assembly=Guid.Parse("00000000-0000-4000-8000-000000000050");var type=Guid.Parse("00000000-0000-4000-8000-000000000051");
            fake.Rows["pluginassembly"]=new Entity("pluginassembly",assembly){RowVersion="50",["name"]="CICAPOS.Plugins",["content"]=Convert.ToBase64String(bytes),
                ["version"]=identity.Version!.ToString(),["publickeytoken"]=Convert.ToHexString(identity.GetPublicKeyToken()!).ToLowerInvariant(),["culture"]="neutral"};
            fake.Rows["plugintype"]=new Entity("plugintype",type){RowVersion="51",["typename"]="CICAPOS.Plugins.AiAssistPlugin",["pluginassemblyid"]=new EntityReference("pluginassembly",assembly)};
            fake.Rows["customapi"]=new Entity("customapi",Guid.Parse("00000000-0000-4000-8000-000000000052")){RowVersion="52",["uniquename"]="cicapos_AiAssist",["plugintypeid"]=new EntityReference("plugintype",type)};
            var input=new JsonObject{["domains"]=new JsonArray("backend"),["candidateAssembly"]=file,["candidateAssemblySha256"]=ScopedDeployment.Hash(File.ReadAllBytes(file)),["baselineAssemblySha256"]=ScopedDeployment.Hash(bytes)};
            var plan=ScopedDeployment.Prepare(fake,input);Assert.Equal(0,fake.Writes);
            ScopedDeployment.Apply(fake,plan,(_,_)=>{});Assert.Equal(1,fake.Writes);
            Assert.DoesNotContain("appmodule",fake.ReadTables);Assert.DoesNotContain("webresource",fake.ReadTables);
            fake.Rows["customapi"]["plugintypeid"]=new EntityReference("plugintype",Guid.NewGuid());
            Assert.Throws<InvalidOperationException>(()=>ScopedDeployment.Prepare(fake,input));Assert.Equal(1,fake.Writes);
        }finally{File.Delete(file);}
    }
    [Fact]
    public void AppsOnlyUsesConditionalUpdateAndTargetedPublishInOneTransaction()
    {
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"candidate");var fake=new Fake();var plan=Apps(fake,file);
            var states=new List<string>();Assert.Equal(0,fake.Writes);
            ScopedDeployment.Apply(fake,plan,(_,state)=>states.Add(state));
            Assert.Equal(1,fake.Writes);Assert.Equal(["verified"],states);
            Assert.Equal("<SiteMap />",fake.Rows["sitemap"]["sitemapxml"]);
            var repeated=Apps(fake,file);ScopedDeployment.Apply(fake,repeated,(_,_)=>{});Assert.Equal(1,fake.Writes);
        }finally{File.Delete(file);}
    }
    [Theory]
    [InlineData("displayname")][InlineData("description")][InlineData("content")]
    public void OtherPublishableFieldDraftStopsBeforeAnyWrite(string field)
    {
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"candidate");var fake=new Fake();fake.Draft=Fake.Copy(fake.Rows["webresource"]);fake.Draft[field]="unrelated draft";
            Assert.Throws<InvalidOperationException>(()=>Apps(fake,file));Assert.Equal(0,fake.Writes);
        }finally{File.Delete(file);}
    }
    [Fact]
    public void DriftAndMissingConcurrencyStopBeforeAnyWrite()
    {
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"candidate");var fake=new Fake();var plan=Apps(fake,file);
            fake.Rows["webresource"].RowVersion="18";
            Assert.Throws<InvalidOperationException>(()=>ScopedDeployment.Apply(fake,plan,(_,_)=>{}));Assert.Equal(0,fake.Writes);
            fake.Rows["webresource"].RowVersion="17";fake.Concurrency=false;
            Assert.Throws<InvalidOperationException>(()=>ScopedDeployment.Apply(fake,plan,(_,_)=>{}));Assert.Equal(0,fake.Writes);
        }finally{File.Delete(file);}
    }
    [Fact]
    public void PublishFailureReadsBackAndDoesNotMarkSuccessOrReplay()
    {
        var file=Path.GetTempFileName();try
        {
            File.WriteAllText(file,"candidate");var fake=new Fake{FailPublish=true};var plan=Apps(fake,file);var states=new List<string>();
            Assert.Throws<InvalidOperationException>(()=>ScopedDeployment.Apply(fake,plan,(_,state)=>states.Add(state)));
            Assert.Equal(0,fake.Writes);Assert.Equal(["failed-apps-original-observed"],states);
        }finally{File.Delete(file);}
    }
}
