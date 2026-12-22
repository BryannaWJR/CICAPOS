using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

static class PortalPagePublication
{
    internal sealed record Plan(string Html, PortalWebFileDeployment.Plan? Companion);
    internal static bool HasCompanion(string html) => PortalWebFileDeployment.ReferenceHash(html) != null;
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

    internal static Plan Prepare(IOrganizationService service, string html, byte[] input, bool requireExisting = false)
    {
        var reference=ReadReference(html) ?? throw new InvalidOperationException("Field-check reference required; stopped before writes.");
        ScopedDeployment.Need(reference.Name==Name,"IMMUTABLE_REFERENCE_REQUIRES_SCOPED_PUBLISH");
        return PrepareAsset(service,reference.Hash,input,requireExisting);
    }

    // Exclusive one-time migration contract: creation or byte-identical no-op, never overwrite.
    internal sealed record MigrationPlan(Plan Asset, string Metadata, bool Existing, string Version, bool Empty = false);
    internal static MigrationPlan PrepareMigration(IOrganizationService service, string html, byte[] bytes, bool recoverEmpty = false)
    {
        ScopedDeployment.Need(ScopedDeployment.Hash(bytes) == SandboxMigration.Companion
            && ReferenceHash(html) == SandboxMigration.Companion, "MIGRATION_COMPANION_NOT_REVIEWED");
        var query = new QueryExpression("powerpagecomponent")
        { ColumnSet = new ColumnSet("name", "content", "powerpagecomponenttype", "powerpagesiteid", "versionnumber", "filecontent") };
        query.Criteria.FilterOperator = LogicalOperator.Or;
        query.Criteria.AddCondition("powerpagecomponentid", ConditionOperator.In, FileId, CssId);
        var allFiles = query.Criteria.AddFilter(LogicalOperator.And);
        allFiles.AddCondition("powerpagesiteid", ConditionOperator.Equal, SiteId);
        allFiles.AddCondition("powerpagecomponenttype", ConditionOperator.Equal, 3);
        var inventory = service.RetrieveMultiple(query);
        ScopedDeployment.Need(!inventory.MoreRecords, "MIGRATION_WEBFILE_INVENTORY_INCOMPLETE");
        bool Reserved(string? name) => name != null && new[] { Name, "citf-portal.css" }
            .Contains(Uri.UnescapeDataString(name).Trim('/'), StringComparer.OrdinalIgnoreCase);
        var relevant = inventory.Entities.Where(row => row.Id == FileId || row.Id == CssId
            || Reserved(row.GetAttributeValue<string>("name"))
            || Reserved(JsonNode.Parse(row.GetAttributeValue<string>("content") ?? "{}")?["partialurl"]?.ToString())).ToArray();
        ScopedDeployment.Need(relevant.Count(row => row.Id == CssId) == 1
            && relevant.Select(row => row.Id).Distinct().Count() == relevant.Length, "MIGRATION_WEBFILE_TEMPLATE_AMBIGUOUS");
        foreach (var row in relevant)
        {
            var name = row.Id == FileId ? Name : row.Id == CssId ? "citf-portal.css" : "";
            var owner = row.GetAttributeValue<EntityReference>("powerpagesiteid");
            var node = JsonNode.Parse(row.GetAttributeValue<string>("content") ?? "{}")!;
            ScopedDeployment.Need(name != "" && row.LogicalName == "powerpagecomponent" && row.GetAttributeValue<string>("name") == name
                && owner?.LogicalName == "powerpagesite" && owner.Id == SiteId
                && row.GetAttributeValue<OptionSetValue>("powerpagecomponenttype")?.Value == 3
                && node["partialurl"]?.ToString() == name
                && (node["filename"] == null || node["filename"]?.ToString() == name)
                && (node["name"] == null || node["name"]?.ToString() == name), "MIGRATION_WEBFILE_IDENTITY_CONFLICT");
            ScopedDeployment.Version(row);
        }
        var existing = relevant.SingleOrDefault(row => row.Id == FileId);
        ScopedDeployment.Need(!recoverEmpty || existing != null, "MIGRATION_EMPTY_DEPENDENCY_MISSING");
        var asset = Prepare(service, html, bytes, existing != null);
        if (existing != null)
        {
            var existingMetadata = JsonNode.Parse(existing.GetAttributeValue<string>("content")!)!;
            ScopedDeployment.Need(existingMetadata["filename"]?.ToString() == Name && existingMetadata["name"]?.ToString() == Name
                && existingMetadata["hiddenfromsitemap"]?.GetValue<bool>() == true
                && existingMetadata["excludefromsearch"]?.GetValue<bool>() == true
                && existingMetadata["enabletracking"]?.GetValue<bool>() == false, "MIGRATION_EXISTING_COMPANION_METADATA_CONFLICT");
            if (recoverEmpty)
            {
                // Only the exact empty record left by the recorded failed upload may be filled.
                ScopedDeployment.Need(!existing.Contains("filecontent") && ScopedDeployment.Version(existing) == "10459708",
                    "MIGRATION_EMPTY_DEPENDENCY_CHANGED");
                return new MigrationPlan(asset, asset.Metadata, true, ScopedDeployment.Version(existing), true);
            }
            ScopedDeployment.Need(Download(service, existing.ToEntityReference(), 65536).SequenceEqual(bytes),
                "MIGRATION_EXISTING_COMPANION_CONFLICT");
            return new MigrationPlan(asset, asset.Metadata, true, ScopedDeployment.Version(existing));
        }
        var metadata = JsonNode.Parse(asset.Metadata)!.AsObject();
        metadata["hiddenfromsitemap"] = true; metadata["excludefromsearch"] = true; metadata["enabletracking"] = false;
        asset = new Plan(bytes, asset.Hash, metadata.ToJsonString(), false);
        return new MigrationPlan(asset, asset.Metadata, false, "missing");
    }

    internal static void ApplyMigration(IOrganizationService service, MigrationPlan captured)
    {
        var html = "<script src=\"/" + Name + "?v=" + captured.Asset.Hash + "\"></script>";
        var current = PrepareMigration(service, html, captured.Asset.CopyBytes(), captured.Empty);
        ScopedDeployment.Need(current.Metadata == captured.Metadata && current.Existing == captured.Existing
            && current.Version == captured.Version, "MIGRATION_DEPENDENCY_DRIFT");
        if (current.Empty)
            UploadAndVerify(service, new EntityReference("powerpagecomponent", FileId), Name,
                current.Asset.CopyBytes(), "application/javascript", current.Asset.Hash);
        else if (current.Existing) return; // Never overwrite an existing payload.
        else Apply(service, current.Asset); // Fixed-GUID Create once; upload once and read back.
        ScopedDeployment.Need(VerifyExisting(service, html) == captured.Asset.Hash, "MIGRATION_DEPENDENCY_READBACK_MISMATCH");
        var final = PrepareMigration(service, html, captured.Asset.CopyBytes());
        ScopedDeployment.Need(final.Existing && final.Metadata == captured.Metadata, "MIGRATION_DEPENDENCY_METADATA_READBACK_MISMATCH");
    }

    static Plan PrepareAsset(IOrganizationService service, string expectedHash, byte[] input, bool requireExisting)
    {
        var bytes = input.ToArray();
        var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        if (bytes.Length == 0 || bytes.Length > 65536 || hash != expectedHash)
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
        if (requireExisting && existing == null) throw new InvalidOperationException("Required field-check Web File is missing; stopped before writes.");
        var template = existing ?? result.Entities.Where(r => r.Id == CssId).SingleOrDefault()
            ?? throw new InvalidOperationException("Verified Web File template is missing; stopped before writes.");
        var node = JsonNode.Parse(template.GetAttributeValue<string>("content") ?? "")!.AsObject();
        var previousName = existing == null ? "citf-portal.css" : Name;
        if (node["partialurl"]?.ToString() != previousName ||
            node["filename"] != null && node["filename"]!.ToString() != previousName ||
            node["name"] != null && node["name"]!.ToString() != previousName)
            throw new InvalidOperationException("Web File metadata identity mismatch; stopped before writes.");
        if (requireExisting && node["mimetype"]?.ToString() != "application/javascript")
            throw new InvalidOperationException("Field-check MIME type mismatch; stopped before writes.");
        // Update only the file's identity/MIME properties. Keep all unrelated metadata.
        node["partialurl"] = Name; node["filename"] = Name; node["name"] = Name; node["mimetype"] = "application/javascript";
        return new Plan(bytes, hash, node.ToJsonString(), existing != null);
    }

    // Read-only contract for scoped Flow publication; never repair/upload dependencies here.
    internal static string? VerifyExisting(IOrganizationService service, string html)
    {
        var reference=ReadReference(html);
        if(reference==null)return null;
        var expectedHash=reference.Value.Hash;
        if(reference.Value.Name!=Name)return ImmutableCompanion.Verify(service,reference.Value.Name,expectedHash);
        var bytes = Download(service, new EntityReference("powerpagecomponent", FileId), 65536);
        return PrepareAsset(service, expectedHash, bytes, requireExisting: true).Hash;
    }

    // Tokenize HTML tags/attributes, not substrings of the document. Raw-text bodies,
    // comments and inert templates cannot supply an executable script src.
    // Malformed/ambiguous script attributes fail closed rather than guessing a URL.
    internal static string? ReferenceHash(string html) => ReadReference(html)?.Hash;
    internal static (string Name,string Hash)? ReadReference(string html)
    {
        bool Space(char c) => c is ' ' or '\t' or '\n' or '\r' or '\f';
        bool Letter(char c) => c is >= 'a' and <= 'z' or >= 'A' and <= 'Z';
        var offset = 0; var templates = 0; string? expected = null, fileName=null;
        while (offset < html.Length)
        {
            var start = html.IndexOf('<', offset);
            if (start < 0) break;
            offset = start + 1;
            if (html.AsSpan(start).StartsWith("<!--", StringComparison.Ordinal))
            {
                var end = html.IndexOf("-->", start + 4, StringComparison.Ordinal);
                NeedReference(end >= 0); offset = end + 3; continue;
            }
            if (offset < html.Length && html[offset] is '!' or '?')
            {
                // Only the ordinary doctype is accepted outside comments.
                NeedReference(html.AsSpan(start).StartsWith("<!doctype", StringComparison.OrdinalIgnoreCase));
                var end = html.IndexOf('>', offset); NeedReference(end >= 0); offset = end + 1; continue;
            }
            var closing = offset < html.Length && html[offset] == '/';
            if (closing) offset++;
            if (offset >= html.Length || !Letter(html[offset])) continue;
            var nameStart = offset;
            while (offset < html.Length && !Space(html[offset]) && html[offset] is not '/' and not '>') offset++;
            var tag = html[nameStart..offset].ToLowerInvariant();
            var sources = new List<string>(); var ended = false;
            while (offset < html.Length)
            {
                while (offset < html.Length && Space(html[offset])) offset++;
                if (offset >= html.Length) break;
                if (html[offset] == '>') { offset++; ended = true; break; }
                if (html[offset] == '/') { offset++; continue; }
                var attributeStart = offset;
                while (offset < html.Length && !Space(html[offset]) && html[offset] is not '=' and not '>' and not '/') offset++;
                NeedReference(offset > attributeStart);
                var attribute = html[attributeStart..offset];
                while (offset < html.Length && Space(html[offset])) offset++;
                var value = "";
                if (offset < html.Length && html[offset] == '=')
                {
                    offset++; while (offset < html.Length && Space(html[offset])) offset++;
                    NeedReference(offset < html.Length);
                    if (html[offset] is '\"' or '\'')
                    {
                        var quote = html[offset++]; var valueStart = offset;
                        var end = html.IndexOf(quote, offset); NeedReference(end >= 0);
                        value = html[valueStart..end]; offset = end + 1;
                    }
                    else
                    {
                        var valueStart = offset;
                        while (offset < html.Length && !Space(html[offset]) && html[offset] != '>') offset++;
                        value = html[valueStart..offset];
                        NeedReference(value.Length > 0 && !value.Contains('<') && !value.Contains('\"') && !value.Contains('\'') && !value.Contains('`'));
                    }
                }
                if (attribute.Equals("src", StringComparison.OrdinalIgnoreCase)) sources.Add(System.Net.WebUtility.HtmlDecode(value).Trim(' ', '\t', '\n', '\r', '\f'));
            }
            NeedReference(ended);
            if (tag == "template") { templates += closing ? -1 : 1; NeedReference(templates >= 0); }
            if (closing) continue;
            if (tag == "script" && templates == 0)
            {
                NeedReference(sources.Count <= 1);
                if (sources.Count == 1)
                {
                    // Browsers remove internal TAB/CR/LF during URL parsing. Never
                    // classify such a spelling as a legacy page without a dependency.
                    var reference = sources[0];
                    // HtmlDecode is not a complete HTML5 named-reference parser.
                    // Residual ampersands are accepted only as unambiguous query
                    // separators with ASCII key=value segments, never as entities.
                    if (reference.Contains('&'))
                    {
                        var query = reference.IndexOf('?');
                        var fragment = reference.IndexOf('#');
                        var end = fragment < 0 ? reference.Length : fragment;
                        NeedReference(query >= 0 && query < end && reference.IndexOf('&') > query
                            && reference.LastIndexOf('&') < end);
                        NeedReference(reference[(query + 1)..end].Split('&').All(parameter =>
                            System.Text.RegularExpressions.Regex.IsMatch(parameter, "\\A[A-Za-z0-9_.~-]+=[^&]*\\z")));
                    }
                    NeedReference(reference.IndexOfAny(new[] { '\t', '\r', '\n' }) < 0);
                    var decoded = Uri.UnescapeDataString(reference);
                    if (decoded.Contains("citf-field-checks", StringComparison.OrdinalIgnoreCase))
                    {
                        // Encoded aliases may address the same file, but only the original
                        // canonical URL with its exact SHA is supported by this contract.
                        NeedReference(reference == decoded);
                        var match = System.Text.RegularExpressions.Regex.Match(reference, "^/(citf-field-checks(?:-[0-9a-f]{16})?\\.js)\\?v=([0-9a-f]{64})$");
                        NeedReference(match.Success && expected == null);
                        fileName=match.Groups[1].Value;expected=match.Groups[2].Value;
                        NeedReference(fileName==Name || fileName==ImmutableCompanion.Name(expected));
                    }
                }
            }
            if (tag == "plaintext") break;
            if (new[] { "script", "style", "title", "textarea", "xmp", "iframe", "noembed", "noframes", "noscript" }.Contains(tag))
            {
                var end = System.Text.RegularExpressions.Regex.Match(html[offset..], "</" + tag + "(?=[\\t\\n\\f\\r />])", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                NeedReference(end.Success); offset += end.Index;
            }
        }
        NeedReference(templates == 0);
        return expected==null?null:(fileName!,expected);
    }
    static void NeedReference(bool valid)
    {
        if (!valid) throw new InvalidOperationException("Field-check versioned SHA-256 reference required; stopped before writes.");
    }
    internal static byte[] Download(IOrganizationService service, EntityReference target, int maximum)
    {
        var download = (InitializeFileBlocksDownloadResponse)service.Execute(new InitializeFileBlocksDownloadRequest { Target = target, FileAttributeName = "filecontent" });
        if (download.FileSizeInBytes <= 0 || download.FileSizeInBytes > maximum)
            throw new InvalidOperationException("Web File download size invalid; stopped before writes.");
        using var stored = new MemoryStream();
        for (long offset = 0; offset < download.FileSizeInBytes;)
        {
            var length = Math.Min(4 * 1024 * 1024, download.FileSizeInBytes - offset);
            var block = (DownloadBlockResponse)service.Execute(new DownloadBlockRequest { FileContinuationToken = download.FileContinuationToken, Offset = offset, BlockLength = length });
            if (block.Data == null || block.Data.Length != length)
                throw new InvalidOperationException("Web File download truncated; stopped before writes.");
            stored.Write(block.Data, 0, block.Data.Length); offset += block.Data.Length;
        }
        return stored.ToArray();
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
        var stored = Download(service, target, bytes.Length);
        if (stored.Length != bytes.Length || Convert.ToHexString(SHA256.HashData(stored)).ToLowerInvariant() != hash)
            throw new InvalidOperationException(name + " upload verification failed: size/hash mismatch.");
        Console.WriteLine("Uploaded and verified " + name + " (" + bytes.Length + " bytes, SHA-256 " + hash + ").");
    }
}
