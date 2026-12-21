using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Xunit;

public class PortalWebFileDeploymentTests
{
    static string Html(byte[] bytes) => "<script src=\"/citf-field-checks.js?v=" + Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant() + "\"></script>";

    [Fact]
    public void SharedPublicationCarriesCapturedFlowAndResourceThenVerifiesBeforeFlowWrite()
    {
        var service = new OfflineService();
        var bytes = Encoding.UTF8.GetBytes("captured resource"); var html = Html(bytes); var expectedHtml = html; var reads = 0;
        var plan = PortalPagePublication.Prepare(service, html, () => { reads++; return bytes; });
        bytes[0] ^= 1; html = "different Flow after preflight";
        var writes = 0;
        PortalPagePublication.Apply(service, plan, captured =>
        {
            Assert.True(service.ReadBack); Assert.Equal(expectedHtml, captured); writes++;
        });
        Assert.Equal(1, reads); Assert.Equal(1, writes); Assert.Equal(1, service.UploadStarts);
    }

    [Fact]
    public void SharedPublicationDoesNotWriteFlowAfterFailedAssetReadback()
    {
        var service = new OfflineService { Failure = "hash" }; var bytes = new byte[] { 1, 2, 3 };
        var plan = PortalPagePublication.Prepare(service, Html(bytes), () => bytes);
        var writes = 0;
        Assert.Throws<InvalidOperationException>(() => PortalPagePublication.Apply(service, plan, _ => writes++));
        Assert.Equal(0, writes);
    }

    [Fact]
    public void LegacyPublicationNeedsNoCompanionReadOrWebFileOperation()
    {
        var service = new OfflineService(); const string html = "<script>window.legacy=true;</script><p>Original portal</p>";
        var plan = PortalPagePublication.Prepare(service, html, () => throw new Exception("No legacy resource read"));
        var writes = 0; PortalPagePublication.Apply(service, plan, captured => { Assert.Equal(html, captured); writes++; });
        Assert.Equal(1, writes); Assert.Equal(0, service.Reads); Assert.Empty(service.Writes); Assert.Equal(0, service.UploadStarts);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void UploadUsesVerifiedSnapshotAndPreservesUnrelatedMetadata(bool existing)
    {
        var service = new OfflineService(existing);
        var input = Encoding.UTF8.GetBytes("original verified script");
        var expected = input.ToArray();
        var temp = Path.GetTempFileName();
        PortalWebFileDeployment.Plan plan;
        try
        {
            File.WriteAllBytes(temp, input);
            var initiallyRead = File.ReadAllBytes(temp);
            plan = PortalWebFileDeployment.Prepare(service, Html(initiallyRead), initiallyRead);
            initiallyRead[0] ^= 1; // Neither caller mutation nor a new disk read may replace the verified bytes.
            File.WriteAllText(temp, "new disk contents after preflight");
            PortalWebFileDeployment.Apply(service, plan);
        }
        finally { File.Delete(temp); }
        Assert.Equal(expected, service.Uploaded);
        Assert.Equal(Convert.ToHexString(SHA256.HashData(expected)).ToLowerInvariant(), plan.Hash);
        var row = Assert.Single(service.Writes);
        Assert.Equal(PortalWebFileDeployment.FileId, row.Id);
        var metadata = JsonNode.Parse(row.GetAttributeValue<string>("content"))!;
        Assert.Equal(new string('z', 3000), metadata["custom"]!["longNote"]!.GetValue<string>());
        Assert.Equal("keep citf-portal.css in this unrelated note", metadata["note"]!.GetValue<string>());
        Assert.Equal("citf-field-checks.js", metadata["partialurl"]!.GetValue<string>());
        Assert.Equal("application/javascript", metadata["mimetype"]!.GetValue<string>());
        Assert.Equal("keep-parent", metadata["parentpageid"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("site-id")]
    [InlineData("site-name")]
    [InlineData("domain")]
    [InlineData("component-id")]
    [InlineData("component-site")]
    [InlineData("component-type")]
    [InlineData("component-name")]
    [InlineData("metadata-url")]
    [InlineData("duplicate")]
    [InlineData("more")]
    [InlineData("read")]
    public void TargetDriftStopsBeforeWrites(string failure)
    {
        var service = new OfflineService(true) { Failure = failure };
        var bytes = new byte[] { 1, 2, 3 };
        Assert.ThrowsAny<Exception>(() => PortalWebFileDeployment.Prepare(service, Html(bytes), bytes));
        Assert.Empty(service.Writes); Assert.Empty(service.Uploaded);
    }

    [Fact]
    public void HashMismatchStopsBeforeAnyServiceOperation()
    {
        var service = new OfflineService();
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.Prepare(service, Html(new byte[] { 1 }), new byte[] { 2 }));
        Assert.Equal(0, service.Reads); Assert.Empty(service.Writes);
    }

    [Theory]
    [InlineData("size")]
    [InlineData("hash")]
    public void ReadbackChecksTheOriginallyVerifiedHash(string failure)
    {
        var service = new OfflineService { Failure = failure };
        var bytes = Encoding.UTF8.GetBytes("verified payload");
        var plan = PortalWebFileDeployment.Prepare(service, Html(bytes), bytes);
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.Apply(service, plan));
        Assert.Equal(bytes, service.Uploaded);
    }

    sealed class OfflineService : IOrganizationService
    {
        readonly bool existing;
        public string Failure = "";
        public int Reads;
        public int UploadStarts;
        public bool ReadBack;
        public List<Entity> Writes = new();
        public byte[] Uploaded = Array.Empty<byte>();
        public OfflineService(bool exists = false) => existing = exists;
        public Entity Retrieve(string name, Guid id, ColumnSet columns)
        {
            Reads++; Assert.Equal("powerpagesite", name); Assert.Equal(PortalWebFileDeployment.SiteId, id);
            return new Entity(name, Failure == "site-id" ? Guid.NewGuid() : id)
            { ["name"] = Failure == "site-name" ? "wrong" : "CIC Portal App - site-9m48j", ["primarydomainname"] = Failure == "domain" ? "other.invalid" : "site-9m48j.powerappsportals.com" };
        }
        Entity Row(bool asset)
        {
            var name = asset ? PortalWebFileDeployment.Name : "citf-portal.css";
            return new Entity("powerpagecomponent", Failure == "component-id" ? Guid.NewGuid() : asset ? PortalWebFileDeployment.FileId : PortalWebFileDeployment.CssId)
            {
                ["name"] = Failure == "component-name" ? "wrong" : name,
                ["powerpagecomponenttype"] = new OptionSetValue(Failure == "component-type" ? 2 : 3),
                ["powerpagesiteid"] = new EntityReference("powerpagesite", Failure == "component-site" ? Guid.NewGuid() : PortalWebFileDeployment.SiteId),
                ["content"] = new JsonObject { ["partialurl"] = Failure == "metadata-url" ? "other.js" : name, ["parentpageid"] = "keep-parent", ["note"] = "keep citf-portal.css in this unrelated note", ["custom"] = new JsonObject { ["longNote"] = new string('z', 3000) } }.ToJsonString()
            };
        }
        public EntityCollection RetrieveMultiple(QueryBase query)
        {
            Reads++; if (Failure == "read") throw new IOException("Synthetic read failure");
            var q = Assert.IsType<QueryExpression>(query); Assert.Equal("powerpagecomponent", q.EntityName);
            Assert.Equal(LogicalOperator.Or, q.Criteria.FilterOperator);
            var idCondition = Assert.Single(q.Criteria.Conditions); Assert.Contains(PortalWebFileDeployment.FileId, idCondition.Values);
            var named = Assert.Single(q.Criteria.Filters); Assert.Contains(named.Conditions, x => x.AttributeName == "powerpagesiteid" && x.Values.Contains(PortalWebFileDeployment.SiteId));
            var rows = new EntityCollection { MoreRecords = Failure == "more" }; rows.Entities.Add(Row(false));
            if (existing) rows.Entities.Add(Row(true));
            if (Failure == "duplicate") rows.Entities.Add(Row(true));
            return rows;
        }
        public void Update(Entity row) => Writes.Add(row);
        public Guid Create(Entity row) { Writes.Add(row); return row.Id; }
        public OrganizationResponse Execute(OrganizationRequest request)
        {
            if (request is InitializeFileBlocksUploadRequest init)
            {
                UploadStarts++;
                Assert.Equal(PortalWebFileDeployment.FileId, init.Target.Id); Assert.Equal("filecontent", init.FileAttributeName);
                var response = new InitializeFileBlocksUploadResponse(); response.Results["FileContinuationToken"] = "upload"; return response;
            }
            if (request is UploadBlockRequest block) { Uploaded = Uploaded.Concat(block.BlockData).ToArray(); return new UploadBlockResponse(); }
            if (request is CommitFileBlocksUploadRequest commit) { Assert.Equal("application/javascript", commit.MimeType); return new CommitFileBlocksUploadResponse(); }
            if (request is InitializeFileBlocksDownloadRequest download)
            {
                Assert.Equal(PortalWebFileDeployment.FileId, download.Target.Id);
                var response = new InitializeFileBlocksDownloadResponse(); response.Results["FileContinuationToken"] = "download"; response.Results["FileSizeInBytes"] = (long)Uploaded.Length + (Failure == "size" ? 1 : 0); return response;
            }
            var read = Assert.IsType<DownloadBlockRequest>(request); var data = Uploaded.Skip((int)read.Offset).Take((int)read.BlockLength).ToArray();
            if (Failure == "hash") data[0] ^= 1;
            ReadBack = true;
            var result = new DownloadBlockResponse(); result.Results["Data"] = data; return result;
        }
        public void Delete(string name, Guid id) => throw new NotSupportedException();
        public void Associate(string name, Guid id, Relationship relationship, EntityReferenceCollection rows) => throw new NotSupportedException();
        public void Disassociate(string name, Guid id, Relationship relationship, EntityReferenceCollection rows) => throw new NotSupportedException();
    }
}
