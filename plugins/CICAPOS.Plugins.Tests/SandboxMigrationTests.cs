using System.Text.Json.Nodes;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Xunit;

public class SandboxMigrationTests
{
    static byte[] Bytes()
    {
        var root = new DirectoryInfo(System.AppContext.BaseDirectory);
        while (root != null && !Directory.Exists(Path.Combine(root.FullName, "portal"))) root = root.Parent;
        // This recovery entry is intentionally pinned to the historical reviewed release.
        // Current portal edits must not change the bytes exercised by migration tests.
        var bytes = File.ReadAllBytes(Path.Combine(root!.FullName, "tests/fixtures/sandbox-migration-companion.js"));
        Assert.Equal(SandboxMigration.Companion, ScopedDeployment.Hash(bytes));
        return bytes;
    }
    static string Html => "<script src=\"/citf-field-checks.js?v=" + SandboxMigration.Companion + "\"></script>";

    [Fact]
    public void MissingDependencyPreparesReadOnlyThenCreatesOnceAndVerifiesBytesAndMetadata()
    {
        var service = new Service(); var bytes = Bytes();
        var plan = PortalWebFileDeployment.PrepareMigration(service, Html, bytes);
        Assert.False(plan.Existing); Assert.Equal(0, service.Creates); Assert.Equal(0, service.Uploads);
        PortalWebFileDeployment.ApplyMigration(service, plan);
        Assert.Equal(1, service.Creates); Assert.Equal(1, service.Uploads); Assert.Equal(0, service.Updates);
        Assert.Equal(bytes, service.Stored);
        var existing = PortalWebFileDeployment.PrepareMigration(service, Html, bytes);
        PortalWebFileDeployment.ApplyMigration(service, existing);
        Assert.Equal(1, service.Creates); Assert.Equal(1, service.Uploads); Assert.Equal(0, service.Updates);
    }

    [Theory]
    [InlineData("id")][InlineData("site")][InlineData("type")][InlineData("slug")]
    [InlineData("duplicate")][InlineData("missing-css")][InlineData("more")]
    [InlineData("metadata")][InlineData("bytes")]
    public void ConflictFailsBeforeAnyWrite(string failure)
    {
        var service = new Service { Failure = failure, Existing = true, Stored = Bytes() };
        Assert.ThrowsAny<Exception>(() => PortalWebFileDeployment.PrepareMigration(service, Html, Bytes()));
        Assert.Equal(0, service.Creates); Assert.Equal(0, service.Uploads); Assert.Equal(0, service.Updates);
    }

    [Fact]
    public void WrongInputBytesAreRejectedWithoutServiceReads()
    {
        var service = new Service(); var bytes = Bytes(); bytes[0] ^= 1;
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.PrepareMigration(service, Html, bytes));
        Assert.Equal(0, service.Reads); Assert.Equal(0, service.Creates);
    }

    [Fact]
    public void DependencyAppearingAfterPrepareIsNotOverwritten()
    {
        var service = new Service(); var plan = PortalWebFileDeployment.PrepareMigration(service, Html, Bytes());
        service.Existing = true; service.Stored = Bytes();
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.ApplyMigration(service, plan));
        Assert.Equal(0, service.Creates); Assert.Equal(0, service.Uploads); Assert.Equal(0, service.Updates);
    }

    [Fact]
    public void UploadReadbackFailureDoesNotRetryCreateOrUpload()
    {
        var service = new Service(); var plan = PortalWebFileDeployment.PrepareMigration(service, Html, Bytes());
        service.Failure = "upload-readback";
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.ApplyMigration(service, plan));
        Assert.Equal(1, service.Creates); Assert.Equal(1, service.Uploads); Assert.Equal(0, service.Updates);
    }

    [Fact]
    public void ExactEmptyFailedRecordIsFilledWithoutRecreatingOrChangingMetadata()
    {
        var service = new Service { Existing = true, EmptyRecovery = true };
        var plan = PortalWebFileDeployment.PrepareMigration(service, Html, Bytes(), recoverEmpty: true);
        Assert.True(plan.Empty); Assert.Equal(0, service.Uploads);
        PortalWebFileDeployment.ApplyMigration(service, plan);
        Assert.Equal(0, service.Creates); Assert.Equal(0, service.Updates); Assert.Equal(1, service.Uploads);
        Assert.Equal(Bytes(), service.Stored);
        Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.ApplyMigration(service, plan));
        Assert.Equal(1, service.Uploads);
    }

    [Fact]
    public void EmptyRecoveryRefusesUnrelatedVersionAndAnyExistingPayload()
    {
        foreach (var service in new[] { new Service { Existing = true },
                     new Service { Existing = true, EmptyRecovery = true, Stored = Bytes() } })
        {
            Assert.Throws<InvalidOperationException>(() => PortalWebFileDeployment.PrepareMigration(service, Html, Bytes(), recoverEmpty: true));
            Assert.Equal(0, service.Uploads); Assert.Equal(0, service.Creates); Assert.Equal(0, service.Updates);
        }
    }

    [Fact]
    public void UnreviewedSourceCannotEnterMigrationPrepare()
    {
        var service = new Service();
        Assert.Throws<InvalidOperationException>(() => SandboxMigration.Prepare(service,
            new JsonObject { ["baselineSourceSha256"] = SandboxMigration.Baseline, ["sourceSha256"] = "other" }));
        Assert.Equal(0, service.Reads); Assert.Equal(0, service.Creates);
    }

    sealed class Service : IOrganizationService
    {
        public bool Existing;
        public bool EmptyRecovery;
        public string Failure = "";
        public int Creates, Uploads, Updates, Reads;
        public byte[] Stored = [];
        string? createdMetadata;
        Entity Row(bool companion)
        {
            var name = companion ? PortalWebFileDeployment.Name : "citf-portal.css";
            var metadata = new JsonObject { ["name"] = name, ["filename"] = name, ["partialurl"] = name,
                ["mimetype"] = companion ? "application/javascript" : "text/css", ["parentpageid"] = "preserved",
                ["hiddenfromsitemap"] = companion, ["excludefromsearch"] = true, ["enabletracking"] = false };
            if (companion && Failure == "slug") metadata["partialurl"] = "wrong.js";
            if (companion && Failure == "metadata") metadata["hiddenfromsitemap"] = false;
            var row = new Entity("powerpagecomponent", companion ? PortalWebFileDeployment.FileId : PortalWebFileDeployment.CssId)
            {
                RowVersion = companion && EmptyRecovery ? "10459708" : "123", ["name"] = name, ["content"] = companion && createdMetadata != null ? createdMetadata : metadata.ToJsonString(),
                ["powerpagecomponenttype"] = new OptionSetValue(companion && Failure == "type" ? 2 : 3),
                ["powerpagesiteid"] = new EntityReference("powerpagesite", companion && Failure == "site" ? Guid.NewGuid() : PortalWebFileDeployment.SiteId)
            };
            if (companion && Stored.Length > 0) row["filecontent"] = Guid.NewGuid();
            return row;
        }
        public Entity Retrieve(string name, Guid id, ColumnSet columns)
        {
            Reads++;
            return new Entity("powerpagesite", id) { ["name"] = "CIC Portal App - site-9m48j", ["primarydomainname"] = "site-9m48j.powerappsportals.com" };
        }
        public EntityCollection RetrieveMultiple(QueryBase query)
        {
            Reads++; var result = new EntityCollection { MoreRecords = Failure == "more" };
            if (Failure != "missing-css") result.Entities.Add(Row(false));
            if (Existing) { var asset = Row(true); if (Failure == "id") asset.Id = Guid.NewGuid(); result.Entities.Add(asset); }
            if (Failure == "duplicate") { var asset = Row(true); asset.Id = Guid.NewGuid(); result.Entities.Add(asset); }
            return result;
        }
        public Guid Create(Entity row)
        {
            Creates++; Assert.Equal(PortalWebFileDeployment.FileId, row.Id); Existing = true;
            createdMetadata = row.GetAttributeValue<string>("content"); return row.Id;
        }
        public void Update(Entity row) { Updates++; throw new Exception("Migration must never update companion"); }
        public OrganizationResponse Execute(OrganizationRequest request)
        {
            if (request is InitializeFileBlocksUploadRequest) { Uploads++; Stored = []; var response = new InitializeFileBlocksUploadResponse(); response.Results["FileContinuationToken"] = "upload"; return response; }
            if (request is UploadBlockRequest block) { Stored = Stored.Concat(block.BlockData).ToArray(); return new UploadBlockResponse(); }
            if (request is CommitFileBlocksUploadRequest) return new CommitFileBlocksUploadResponse();
            if (request is InitializeFileBlocksDownloadRequest) { var response = new InitializeFileBlocksDownloadResponse(); response.Results["FileContinuationToken"] = "download"; response.Results["FileSizeInBytes"] = (long)Stored.Length; return response; }
            if (request is DownloadBlockRequest read) { var response = new DownloadBlockResponse(); var bytes = Stored.Skip((int)read.Offset).Take((int)read.BlockLength).ToArray();
                if (Failure is "bytes" or "upload-readback") bytes[0] ^= 1; response.Results["Data"] = bytes; return response; }
            throw new NotSupportedException();
        }
        public void Delete(string table, Guid id) => throw new NotSupportedException();
        public void Associate(string table, Guid id, Relationship relationship, EntityReferenceCollection entities) => throw new NotSupportedException();
        public void Disassociate(string table, Guid id, Relationship relationship, EntityReferenceCollection entities) => throw new NotSupportedException();
    }
}
