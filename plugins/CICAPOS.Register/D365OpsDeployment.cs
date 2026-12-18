using System.Security.Cryptography;
using System.Xml.Linq;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

// Stable Sandbox identities verified from the app and sitemap read-only inventory.
// The app unique name is not the sitemap name. Fail closed if these targets drift.
static class D365OpsDeployment
{
    internal const string ResourceName = "cicapos_d365ops.html";
    internal static readonly Guid AppId = Guid.Parse("d66dfdcd-a2e1-f111-84ea-7ced8dff73d3");
    internal static readonly Guid SitemapId = Guid.Parse("73536cc7-a2e1-f111-84ea-6045bd5918b8");
    internal static readonly Guid ResourceId = Guid.Parse("a5100001-e2e1-4111-8111-6045bd5910d5");
    const string SitemapName = "CITF Operation Platform";
    const string Prefix = "$webresource:" + ResourceName;

    internal sealed record Plan(string Content, string Revision, string? SitemapXml);

    internal static Plan Prepare(IOrganizationService service, byte[] html)
    {
        if (html.Length == 0) throw new InvalidOperationException("D365 HTML is empty.");
        var app = service.Retrieve("appmodule", AppId, new ColumnSet("uniquename"));
        if (app.Id != AppId || app.GetAttributeValue<string>("uniquename") != "cicapos_CICCRMAPP")
            throw new InvalidOperationException("D365 app identity mismatch.");
        var sitemap = FindTarget(service, "sitemap", "sitemapname", SitemapName, SitemapId, "sitemapxml");
        var resource = FindTarget(service, "webresource", "name", ResourceName, ResourceId, "content");
        // RetrieveMultiple exposes published definitions. Never overwrite a saved
        // draft or let PublishAll publish one, even when our revision already matches.
        RequirePublishedEditableMatch(service, sitemap, "sitemapname", "sitemapxml");
        RequirePublishedEditableMatch(service, resource, "name", "content");
        var revision = Convert.ToHexString(SHA256.HashData(html)).ToLowerInvariant();
        var xml = sitemap.GetAttributeValue<string>("sitemapxml")
            ?? throw new InvalidOperationException("Required sitemap XML is missing.");
        var next = ReviseXml(xml, revision);
        Console.WriteLine($"Verified app {AppId}, sitemap {SitemapId} ({SitemapName}), resource {ResourceId} ({ResourceName}); revision {revision}.");
        return new(Convert.ToBase64String(html), revision, next == xml ? null : next);
    }

    static Entity FindTarget(IOrganizationService service, string table, string nameColumn,
                             string name, Guid id, params string[] columns)
    {
        var query = new QueryExpression(table) { ColumnSet = new ColumnSet(columns.Append(nameColumn).ToArray()) };
        query.Criteria.AddCondition(nameColumn, ConditionOperator.Equal, name);
        var rows = service.RetrieveMultiple(query).Entities;
        if (rows.Count != 1 || rows[0].Id != id || rows[0].GetAttributeValue<string>(nameColumn) != name)
            throw new InvalidOperationException($"Required {table} target missing, ambiguous or identity mismatch: {name} / {id}.");
        return rows[0];
    }

    static void RequirePublishedEditableMatch(IOrganizationService service, Entity published,
                                              string nameColumn, string contentColumn)
    {
        var table = published.LogicalName;
        var query = new QueryExpression(table) { ColumnSet = new ColumnSet(nameColumn, contentColumn) };
        query.Criteria.AddCondition(table + "id", ConditionOperator.Equal, published.Id);
        EntityCollection liveRows, savedRows;
        try
        {
            liveRows = service.RetrieveMultiple(query);
            savedRows = ((RetrieveUnpublishedMultipleResponse)service.Execute(
                new RetrieveUnpublishedMultipleRequest { Query = query })).EntityCollection;
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException($"Cannot confirm editable {table} state; deployment stopped before writes.", ex);
        }
        // This message returns the current saved definition, including the published
        // definition when there is no draft. Empty/ambiguous reads are not 'no draft'.
        bool MatchesTarget(EntityCollection rows) => rows != null && !rows.MoreRecords && rows.Entities.Count == 1 &&
            rows.Entities[0].LogicalName == table && rows.Entities[0].Id == published.Id &&
            rows.Entities[0].GetAttributeValue<string>(nameColumn) == published.GetAttributeValue<string>(nameColumn);
        if (!MatchesTarget(liveRows) || !MatchesTarget(savedRows))
            throw new InvalidOperationException($"Cannot confirm editable {table} target identity; deployment stopped before writes.");
        var saved = savedRows.Entities[0].GetAttributeValue<string>(contentColumn);
        var live = liveRows.Entities[0].GetAttributeValue<string>(contentColumn);
        var initial = published.GetAttributeValue<string>(contentColumn);
        if (saved == null || live == null || initial == null)
            throw new InvalidOperationException($"Cannot confirm editable {table} content; deployment stopped before writes.");
        if (!string.Equals(saved, live, StringComparison.Ordinal) || !string.Equals(initial, live, StringComparison.Ordinal))
            throw new InvalidOperationException($"Published and editable {table} definitions differ; deployment stopped before writes. Resolve unpublished changes explicitly.");
        Console.WriteLine($"Verified published/editable {table} definitions match for {published.Id}.");
    }

    internal static string ReviseXml(string xml, string revision)
    {
        var document = XDocument.Parse(xml, LoadOptions.PreserveWhitespace);
        if (document.Root?.Name.LocalName != "SiteMap")
            throw new InvalidOperationException("Invalid sitemap root.");
        int matched = 0;
        bool changed = false;
        foreach (var attribute in document.Descendants().Where(e => e.Name.LocalName == "SubArea").Attributes("Url"))
        {
            var url = attribute.Value;
            var fragmentAt = url.IndexOf('#');
            var fragment = fragmentAt < 0 ? "" : url[fragmentAt..];
            var address = fragmentAt < 0 ? url : url[..fragmentAt];
            var queryAt = address.IndexOf('?');
            var resource = queryAt < 0 ? address : address[..queryAt];
            if (resource != Prefix) continue;
            matched++;
            var parts = queryAt < 0 ? new List<string>() : address[(queryAt + 1)..].Split('&').ToList();
            string Key(string part) => Uri.UnescapeDataString(part.Split('=')[0]);
            var data = parts.Where(p => Key(p) == "data").ToArray();
            if (data.Length != 1 || !data[0].Contains('=') || data[0].EndsWith('='))
                throw new InvalidOperationException("Target sitemap URL requires one nonempty data route.");
            var versions = parts.Select((part, index) => (part, index)).Where(p => Key(p.part) == "v").ToArray();
            if (versions.Length > 1) throw new InvalidOperationException("Ambiguous target sitemap version parameters.");
            if (versions.Length == 1) parts[versions[0].index] = "v=" + revision;
            else parts.Add("v=" + revision);
            var next = resource + "?" + string.Join("&", parts) + fragment;
            if (next != url) { attribute.Value = next; changed = true; }
        }
        if (matched == 0) throw new InvalidOperationException("Required D365 webresource sitemap routes are missing.");
        return changed ? document.ToString(SaveOptions.DisableFormatting) : xml;
    }

    internal static void Apply(IOrganizationService service, Plan plan)
    {
        try
        {
            service.Update(new Entity("webresource", ResourceId) { ["content"] = plan.Content });
            if (plan.SitemapXml != null)
                service.Update(new Entity("sitemap", SitemapId) { ["sitemapxml"] = plan.SitemapXml });
            Console.WriteLine(plan.SitemapXml == null ? "D365 sitemap revision already matches uploaded HTML." : "Updated D365 sitemap revision to " + plan.Revision + ".");
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException("Required D365 resource/sitemap update failed; deployment may be partial.", ex);
        }
    }
}
