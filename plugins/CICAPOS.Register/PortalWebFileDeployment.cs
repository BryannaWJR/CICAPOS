using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

static class PortalPagePublication
{
    internal sealed record Plan(string Html, PortalWebFileDeployment.Plan? Companion);
    internal static bool HasCompanion(string html) => System.Text.RegularExpressions.Regex.IsMatch(html,
        "<script\\b[^>]*\\bsrc\\s*=\\s*[\"']/citf-field-checks\\.js(?:[?\"'])", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    internal static Plan Prepare(IOrganizationService service, string html, Func<byte[]> readCompanion) =>
        new(html, HasCompanion(html) ? PortalWebFileDeployment.Prepare(service, html, readCompanion()) : null);
    internal static void Apply(IOrganizationService service, Plan plan, Action<string> writeFlow)
    {
        if (plan.Companion != null) PortalWebFileDeployment.Apply(service, plan.Companion);
        writeFlow(plan.Html);
    }
}

// Uses the same SDK service and file-block transport as the existing CSS/logo deployer.
static class PortalWebFileDeployment
{
    internal const string Name = "citf-field-checks.js";
    internal static readonly Guid SiteId = Guid.Parse("ea8078b2-2728-4878-9694-7992c3061c1b");
    internal static readonly Guid FileId = Guid.Parse("45ef89de-7b9c-46ab-b414-1c898d8900ee");
    internal static readonly Guid CssId = Guid.Parse("a5100001-e2e1-4111-8111-6045bd591090");

    internal sealed class Plan
    {
        readonly byte[] bytes;
        internal readonly string Hash, Metadata;
        internal readonly bool Existing;
        internal Plan(byte[] captured, string hash, string metadata, bool existing)
        { bytes = captured.ToArray(); Hash = hash; Metadata = metadata; Existing = existing; }
        internal byte[] CopyBytes() => bytes.ToArray();
    }

    internal static Plan Prepare(IOrganizationService service, string html, byte[] input)
    {
        var bytes = input.ToArray();
        var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        if (bytes.Length == 0 || bytes.Length > 65536 || !html.Contains("src=\"/" + Name + "?v=" + hash + "\"", StringComparison.Ordinal))
            throw new InvalidOperationException("Field-check asset size or Flow SHA-256 reference mismatch; stopped before writes.");
        var site = service.Retrieve("powerpagesite", SiteId, new ColumnSet("name", "primarydomainname"));
        if (site.LogicalName != "powerpagesite" || site.Id != SiteId ||
            site.GetAttributeValue<string>("name") != "CIC Portal App - site-9m48j" ||
            site.GetAttributeValue<string>("primarydomainname") != "site-9m48j.powerappsportals.com")
            throw new InvalidOperationException("Field-check target site identity mismatch; stopped before writes.");
        var query = new QueryExpression("powerpagecomponent")
        { ColumnSet = new ColumnSet("name", "content", "powerpagecomponenttype", "powerpagesiteid") };
        // Include the fixed IDs even if an existing record has drifted to another site/name.
        query.Criteria.FilterOperator = LogicalOperator.Or;
        query.Criteria.AddCondition("powerpagecomponentid", ConditionOperator.In, FileId, CssId);
        var named = query.Criteria.AddFilter(LogicalOperator.And);
        named.AddCondition("powerpagesiteid", ConditionOperator.Equal, SiteId);
        named.AddCondition("name", ConditionOperator.In, Name, "citf-portal.css");
        var result = service.RetrieveMultiple(query);
        if (result.MoreRecords) throw new InvalidOperationException("Ambiguous Web File inventory; stopped before writes.");
        foreach (var row in result.Entities)
        {
            var expectedName = row.Id == FileId ? Name : row.Id == CssId ? "citf-portal.css" : "";
            var owner = row.GetAttributeValue<EntityReference>("powerpagesiteid");
            if (expectedName == "" || row.LogicalName != "powerpagecomponent" || row.GetAttributeValue<string>("name") != expectedName ||
                row.GetAttributeValue<OptionSetValue>("powerpagecomponenttype")?.Value != 3 || owner?.LogicalName != "powerpagesite" || owner.Id != SiteId)
                throw new InvalidOperationException("Web File type, site or identity mismatch; stopped before writes.");
        }
        var existing = result.Entities.Where(r => r.Id == FileId).SingleOrDefault();
        var template = existing ?? result.Entities.Where(r => r.Id == CssId).SingleOrDefault()
            ?? throw new InvalidOperationException("Verified Web File template is missing; stopped before writes.");
        var node = JsonNode.Parse(template.GetAttributeValue<string>("content") ?? "")!.AsObject();
        var previousName = existing == null ? "citf-portal.css" : Name;
        if (node["partialurl"]?.ToString() != previousName ||
            node["filename"] != null && node["filename"]!.ToString() != previousName ||
            node["name"] != null && node["name"]!.ToString() != previousName)
            throw new InvalidOperationException("Web File metadata identity mismatch; stopped before writes.");
        // Update only the file's identity/MIME properties. Keep all unrelated metadata.
        node["partialurl"] = Name; node["filename"] = Name; node["name"] = Name; node["mimetype"] = "application/javascript";
        return new Plan(bytes, hash, node.ToJsonString(), existing != null);
    }

    internal static void Apply(IOrganizationService service, Plan plan)
    {
        var row = new Entity("powerpagecomponent", FileId)
        {
            ["name"] = Name, ["content"] = plan.Metadata,
            ["powerpagecomponenttype"] = new OptionSetValue(3),
            ["powerpagesiteid"] = new EntityReference("powerpagesite", SiteId)
        };
        if (plan.Existing) service.Update(row); else if (service.Create(row) != FileId)
            throw new InvalidOperationException("Web File create returned a different identity; deployment may be partial.");
        UploadAndVerify(service, row.ToEntityReference(), Name, plan.CopyBytes(), "application/javascript", plan.Hash);
    }

    internal static void UploadAndVerify(IOrganizationService service, EntityReference target, string name, byte[] bytes, string mime, string hash)
    {
        if (Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant() != hash)
            throw new InvalidOperationException("Captured Web File bytes changed before upload.");
        var upload = (InitializeFileBlocksUploadResponse)service.Execute(new InitializeFileBlocksUploadRequest
        { Target = target, FileAttributeName = "filecontent", FileName = name });
        var blocks = new List<string>();
        const int blockSize = 4 * 1024 * 1024;
        for (var offset = 0; offset < bytes.Length; offset += blockSize)
        {
            var id = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(Guid.NewGuid().ToString()));
            blocks.Add(id);
            service.Execute(new UploadBlockRequest { BlockId = id, BlockData = bytes.Skip(offset).Take(blockSize).ToArray(), FileContinuationToken = upload.FileContinuationToken });
        }
        service.Execute(new CommitFileBlocksUploadRequest { FileContinuationToken = upload.FileContinuationToken, FileName = name, MimeType = mime, BlockList = blocks.ToArray() });
        var download = (InitializeFileBlocksDownloadResponse)service.Execute(new InitializeFileBlocksDownloadRequest { Target = target, FileAttributeName = "filecontent" });
        if (download.FileSizeInBytes != bytes.Length) throw new InvalidOperationException(name + " upload verification failed: size mismatch.");
        using var stored = new MemoryStream();
        for (long offset = 0; offset < download.FileSizeInBytes; offset += blockSize)
        {
            var block = (DownloadBlockResponse)service.Execute(new DownloadBlockRequest { FileContinuationToken = download.FileContinuationToken, Offset = offset, BlockLength = Math.Min(blockSize, download.FileSizeInBytes - offset) });
            stored.Write(block.Data, 0, block.Data.Length);
        }
        if (Convert.ToHexString(SHA256.HashData(stored.ToArray())).ToLowerInvariant() != hash)
            throw new InvalidOperationException(name + " upload verification failed: hash mismatch.");
        Console.WriteLine("Uploaded and verified " + name + " (" + bytes.Length + " bytes, SHA-256 " + hash + ").");
    }
}
