using System.Text.Json.Nodes;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Query;
using Xunit;

public class ImmutableCompanionTests
{
    static readonly byte[] Bytes="new isolated companion"u8.ToArray();
    static string Html(byte[] bytes,bool legacy=false)=>"<script src=\"/"+(legacy?PortalWebFileDeployment.Name:ImmutableCompanion.Name(ScopedDeployment.Hash(bytes)))+"?v="+ScopedDeployment.Hash(bytes)+"\"></script>";
    sealed class Service : IOrganizationService
    {
        public readonly ScopedDeploymentTests.Fake Flow=new();
        public readonly Dictionary<Guid,Entity> Files=new();
        public readonly Dictionary<Guid,byte[]> Data=new();
        public readonly List<string> Events=new();
        public int Creates,Uploads;
        public bool CorruptReadback,FailCommit;
        Guid uploading;
        public Service()
        {
            var name=PortalWebFileDeployment.Name;
            Files[PortalWebFileDeployment.FileId]=new Entity("powerpagecomponent",PortalWebFileDeployment.FileId){RowVersion="5",
                ["name"]=name,["content"]=new JsonObject{["partialurl"]=name,["name"]=name,["filename"]=name,
                    ["mimetype"]="application/javascript",["hiddenfromsitemap"]=true,["excludefromsearch"]=true,
                    ["enabletracking"]=false,["custom"]="preserve"}.ToJsonString(),
                ["powerpagecomponenttype"]=new OptionSetValue(3),["powerpagesiteid"]=new EntityReference("powerpagesite",ScopedDeployment.Site)};
            Data[PortalWebFileDeployment.FileId]="old published asset"u8.ToArray();
            var content=new JsonObject{["copy"]=Html(Data[PortalWebFileDeployment.FileId],true),["powerpagesiteid"]=ScopedDeployment.Site.ToString("D"),
                ["rootwebpageid"]=ScopedDeployment.FlowRoot.ToString("D"),["partialurl"]="flow",["title"]="keep"};
            Flow.Rows["powerpagecomponent"]=new Entity("powerpagecomponent",ScopedDeployment.Flow){RowVersion="16",["name"]="Flow",["content"]=content.ToJsonString(),
                ["powerpagesiteid"]=new EntityReference("powerpagesite",ScopedDeployment.Site),["powerpagesitelanguageid"]=new EntityReference("powerpagesitelanguage",ScopedDeployment.Language),["powerpagecomponenttype"]=new OptionSetValue(2)};
        }
        static object? Scalar(object? v)=>v is EntityReference r?r.Id:v is OptionSetValue o?o.Value:v;
        static bool Matches(Entity row,FilterExpression filter)
        {
            var terms=filter.Conditions.Select(c=>c.Values.Any(v=>Equals(Scalar(row.GetAttributeValue<object>(c.AttributeName)),Scalar(v))))
                .Concat(filter.Filters.Select(f=>Matches(row,f)));
            return filter.FilterOperator==LogicalOperator.Or?terms.Any(v=>v):terms.All(v=>v);
        }
        public EntityCollection RetrieveMultiple(QueryBase query)
        {
            var q=(QueryExpression)query;
            if(q.EntityName=="powerpagecomponent" && q.Criteria.FilterOperator==LogicalOperator.Or)
                return new EntityCollection(Files.Values.Where(r=>Matches(r,q.Criteria)).Select(ScopedDeploymentTests.Fake.Copy).ToList());
            return Flow.RetrieveMultiple(query);
        }
        public Entity Retrieve(string name,Guid id,ColumnSet fields)=>name=="powerpagesite"?new Entity(name,id){["name"]="CIC Portal App - site-9m48j",["primarydomainname"]="site-9m48j.powerappsportals.com"}:Flow.Retrieve(name,id,fields);
        public Guid Create(Entity row){Creates++;Events.Add("create");Assert.False(Files.ContainsKey(row.Id));row.RowVersion="6";Files.Add(row.Id,ScopedDeploymentTests.Fake.Copy(row));return row.Id;}
        public OrganizationResponse Execute(OrganizationRequest request)
        {
            if(request is InitializeFileBlocksUploadRequest start){Uploads++;uploading=start.Target.Id;Assert.NotEqual(PortalWebFileDeployment.FileId,uploading);Data[uploading]=[];var r=new InitializeFileBlocksUploadResponse();r.Results["FileContinuationToken"]="upload";return r;}
            if(request is UploadBlockRequest block){Data[uploading]=Data[uploading].Concat(block.BlockData).ToArray();return new UploadBlockResponse();}
            if(request is CommitFileBlocksUploadRequest){Events.Add("commit");if(FailCommit)throw new IOException("Synthetic ambiguous commit");return new CommitFileBlocksUploadResponse();}
            if(request is InitializeFileBlocksDownloadRequest init){var r=new InitializeFileBlocksDownloadResponse();r.Results["FileContinuationToken"]=init.Target.Id.ToString();r.Results["FileSizeInBytes"]=(long)Data[init.Target.Id].Length;return r;}
            if(request is DownloadBlockRequest read){var id=Guid.Parse(read.FileContinuationToken);var data=Data[id].Skip((int)read.Offset).Take((int)read.BlockLength).ToArray();if(CorruptReadback && id!=PortalWebFileDeployment.FileId)data[0]^=1;var r=new DownloadBlockResponse();r.Results["Data"]=data;return r;}
            if(request is UpdateRequest){Events.Add("flow");Assert.True(Data.ContainsKey(ImmutableCompanion.Id(ScopedDeployment.Hash(Bytes))));}
            return Flow.Execute(request);
        }
        public void Update(Entity row)=>throw new Exception("Unconditional update forbidden");
        public void Delete(string n,Guid id)=>throw new Exception("Deletion forbidden");
        public void Associate(string n,Guid id,Relationship r,EntityReferenceCollection e)=>throw new Exception();
        public void Disassociate(string n,Guid id,Relationship r,EntityReferenceCollection e)=>throw new Exception();
    }
    sealed class Inputs : IDisposable
    {
        readonly string folder=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString());
        public readonly JsonObject Request;
        public Inputs(Service service)
        {
            Directory.CreateDirectory(folder);
            Request=new JsonObject{["domains"]=new JsonArray("companion","flow"),["baselineFlowRendered"]=true};
            var before=JsonNode.Parse(service.Flow.Rows["powerpagecomponent"].GetAttributeValue<string>("content"))!["copy"]!.GetValue<string>();
            foreach(var (key,bytes) in new[]{("baselineFlow",System.Text.Encoding.UTF8.GetBytes(before)),("candidateFlow",System.Text.Encoding.UTF8.GetBytes(Html(Bytes))), ("candidateCompanion",Bytes)})
            {var path=Path.Combine(folder,key);File.WriteAllBytes(path,bytes);Request[key]=path;Request[key+"Sha256"]=ScopedDeployment.Hash(bytes);}
        }
        public void Dispose()=>Directory.Delete(folder,true);
    }
    [Fact]
    public void PublishesImmutableAssetBeforeConditionalFlowAndPreservesOldAsset()
    {
        var service=new Service();var old=service.Data[PortalWebFileDeployment.FileId].ToArray();using var input=new Inputs(service);
        var plan=ScopedDeployment.Prepare(service,input.Request);Assert.Equal(0,service.Creates);
        ScopedDeployment.Apply(service,plan,(_,_)=>{});
        Assert.Equal(new[]{"create","commit","flow"},service.Events);Assert.Equal(old,service.Data[PortalWebFileDeployment.FileId]);
        Assert.Equal(Bytes,service.Data[plan.Companion!.Id]);Assert.Equal(1,service.Creates);Assert.Equal(1,service.Uploads);
        var meta=JsonNode.Parse(service.Files[plan.Companion.Id].GetAttributeValue<string>("content"))!;Assert.Equal("preserve",meta["custom"]!.GetValue<string>());
        var next=ImmutableCompanion.Prepare(service,Html(Bytes),Bytes);ImmutableCompanion.Apply(service,next);Assert.Equal(1,service.Creates);Assert.Equal(1,service.Uploads);
    }
    [Theory][InlineData(true)][InlineData(false)]
    public void FailedUploadOrReadbackNeverPublishesFlowOrRetries(bool commit)
    {
        var service=new Service{FailCommit=commit,CorruptReadback=!commit};using var input=new Inputs(service);
        var plan=ScopedDeployment.Prepare(service,input.Request);
        Assert.ThrowsAny<Exception>(()=>ScopedDeployment.Apply(service,plan,(_,_)=>{}));
        Assert.DoesNotContain("flow",service.Events);Assert.Equal(1,service.Creates);Assert.Equal(1,service.Uploads);
    }
    [Fact]
    public void FlowDriftOrWrongReferenceStopsBeforeCreatingFile()
    {
        var service=new Service();using var input=new Inputs(service);var plan=ScopedDeployment.Prepare(service,input.Request);
        Assert.ThrowsAny<Exception>(()=>ScopedDeployment.Apply(service,plan with{CompanionHash=new string('0',64)},(_,_)=>{}));
        service.Flow.Rows["powerpagecomponent"].RowVersion="99";
        Assert.ThrowsAny<Exception>(()=>ScopedDeployment.Apply(service,plan,(_,_)=>{}));Assert.Equal(0,service.Creates);
    }
    [Fact]
    public void AppearingAssetAndDuplicateSlugAreNotOverwritten()
    {
        var service=new Service();var plan=ImmutableCompanion.Prepare(service,Html(Bytes),Bytes);
        service.Create(new Entity("powerpagecomponent",plan.Id){["name"]=plan.Name,["content"]=plan.Metadata,
            ["powerpagecomponenttype"]=new OptionSetValue(3),["powerpagesiteid"]=new EntityReference("powerpagesite",ScopedDeployment.Site)});
        service.Data[plan.Id]="changed"u8.ToArray();
        Assert.ThrowsAny<Exception>(()=>ImmutableCompanion.Apply(service,plan));Assert.Equal(0,service.Uploads);
        var duplicate=ScopedDeploymentTests.Fake.Copy(service.Files[plan.Id]);duplicate.Id=Guid.NewGuid();service.Files.Add(duplicate.Id,duplicate);
        Assert.ThrowsAny<Exception>(()=>ImmutableCompanion.Prepare(service,Html(Bytes),Bytes));
    }
    [Fact]
    public void VersionedReferenceRequiresExactNameAndFullHash()
    {
        var html=Html(Bytes);Assert.Equal(ScopedDeployment.Hash(Bytes),PortalWebFileDeployment.ReferenceHash(html));
        Assert.ThrowsAny<Exception>(()=>PortalWebFileDeployment.ReferenceHash(html.Replace(ImmutableCompanion.Name(ScopedDeployment.Hash(Bytes)),"citf-field-checks-0000000000000000.js")));
        Assert.Null(PortalWebFileDeployment.ReferenceHash("<!--"+html+"-->"));
    }
}
