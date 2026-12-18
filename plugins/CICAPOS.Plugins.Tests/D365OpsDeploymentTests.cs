using System.Text;
using System.Xml.Linq;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Xunit;

public class D365OpsDeploymentTests
{
    const string Target = "$webresource:cicapos_d365ops.html";
    static string Xml(string query = "?data=tickets&amp;v=24") =>
        "<SiteMap><Area><Group><SubArea Id='tickets' Url='" + Target + query + "'/>" +
        "<SubArea Id='other' Url='$webresource:other.html?data=tickets&amp;v=24#keep'/></Group></Area></SiteMap>";

    [Fact]
    public void VerifiedSandboxInventoryUpdatesAllThirtyRoutes()
    {
        var xml = File.ReadAllText(Path.Combine(System.AppContext.BaseDirectory, "fixtures/d365-sitemap.xml"));
        var service = new OfflineService { Xml = xml };
        var plan = D365OpsDeployment.Prepare(service, new byte[] { 1, 2, 3 });
        var before = XDocument.Parse(xml).Descendants("SubArea").ToArray();
        var after = XDocument.Parse(plan.SitemapXml!).Descendants("SubArea").ToArray();
        Assert.Equal(30, after.Length);
        for (int i = 0; i < after.Length; i++)
        {
            Assert.Equal(before[i].Attribute("Id")!.Value, after[i].Attribute("Id")!.Value);
            Assert.Equal(before[i].Attribute("Url")!.Value.Replace("&v=24", "&v=" + plan.Revision), after[i].Attribute("Url")!.Value);
        }
    }

    [Fact]
    public void ChangedBytesRegenerateRevisionAndRepeatedBytesAreNoOp()
    {
        var service = new OfflineService();
        var plan = D365OpsDeployment.Prepare(service, Encoding.UTF8.GetBytes("first HTML"));
        Assert.Empty(service.Updates);
        Assert.NotNull(plan.SitemapXml);
        D365OpsDeployment.Apply(service, plan);
        Assert.Equal(2, service.Updates.Count);
        service.Xml = plan.SitemapXml!;
        var repeat = D365OpsDeployment.Prepare(service, Encoding.UTF8.GetBytes("first HTML"));
        Assert.Null(repeat.SitemapXml);
        service.Updates.Clear();
        D365OpsDeployment.Apply(service, repeat);
        Assert.Single(service.Updates); // Resource upload remains safe; sitemap needs no write.
        var changed = D365OpsDeployment.Prepare(service, Encoding.UTF8.GetBytes("changed HTML"));
        Assert.NotEqual(plan.Revision, changed.Revision);
        Assert.NotNull(changed.SitemapXml);
    }

    [Theory]
    [InlineData("?data=tickets&amp;v=24&amp;extra=a%26b#section")]
    [InlineData("?v=25&amp;data=tickets&amp;extra=a%26b#section")]
    [InlineData("?data=tickets&amp;extra=a%26b#section")]
    public void PreservesRouteOtherParametersFragmentAndUnrelatedUrls(string query)
    {
        var result = XDocument.Parse(D365OpsDeployment.ReviseXml(Xml(query), "revision"));
        var links = result.Descendants("SubArea").Select(e => e.Attribute("Url")!.Value).ToArray();
        Assert.Contains("data=tickets", links[0]);
        Assert.Contains("extra=a%26b", links[0]);
        Assert.EndsWith("#section", links[0]);
        Assert.Contains("v=revision", links[0]);
        Assert.Equal("$webresource:other.html?data=tickets&v=24#keep", links[1]);
        Assert.Equal(result.ToString(SaveOptions.DisableFormatting), D365OpsDeployment.ReviseXml(result.ToString(SaveOptions.DisableFormatting), "revision"));
    }

    [Theory]
    [InlineData("app")]
    [InlineData("sitemap")]
    [InlineData("resource")]
    [InlineData("missing")]
    [InlineData("ambiguous")]
    [InlineData("xml")]
    [InlineData("route")]
    public void InvalidTargetsFailBeforeWrites(string failure)
    {
        var service = new OfflineService { Failure = failure };
        Assert.ThrowsAny<Exception>(() => D365OpsDeployment.Prepare(service, new byte[] { 1 }));
        Assert.Empty(service.Updates);
    }

    [Fact]
    public void InvalidUrlMappingFailsClosed()
    {
        Assert.Throws<InvalidOperationException>(() => D365OpsDeployment.ReviseXml(Xml("?v=24"), "next"));
        Assert.Throws<InvalidOperationException>(() => D365OpsDeployment.ReviseXml(Xml("?data=tickets&amp;v=24&amp;v=25"), "next"));
    }

    [Fact]
    public void SitemapWriteFailureIsFatalAndReportsPartialDeployment()
    {
        var service = new OfflineService { Failure = "update" };
        var plan = D365OpsDeployment.Prepare(service, new byte[] { 1 });
        var error = Assert.Throws<InvalidOperationException>(() => D365OpsDeployment.Apply(service, plan));
        Assert.Contains("deployment may be partial", error.Message);
        Assert.Equal(2, service.Updates.Count);
        Assert.Equal("sitemap", service.Updates[1].LogicalName);
    }

    [Fact]
    public void NoDraftReturnsPublishedDefinitionsAndBothExactIdsAreChecked()
    {
        var service = new OfflineService();
        D365OpsDeployment.Prepare(service, new byte[] { 1 });
        Assert.Equal(new[] { "sitemap", "webresource" }, service.EditableReads);
        Assert.Equal(service.EditableReads, service.PublishedExactReads);
        Assert.Empty(service.Updates);
    }

    [Theory]
    [InlineData("sitemap")]
    [InlineData("webresource")]
    public void DifferentDraftStopsEvenWhenPublishedRevisionAlreadyMatches(string table)
    {
        var service = new OfflineService();
        var html = new byte[] { 1 };
        var current = D365OpsDeployment.Prepare(service, html);
        service.Xml = current.SitemapXml!;
        // A harmless-looking unrelated draft link must neither be overwritten nor published.
        if (table == "sitemap") service.DraftXml = service.Xml.Replace("other.html", "saved-draft.html");
        else service.DraftContent = Convert.ToBase64String(Encoding.UTF8.GetBytes("saved draft HTML"));
        var error = Assert.Throws<InvalidOperationException>(() => D365OpsDeployment.Prepare(service, html));
        Assert.Contains("definitions differ", error.Message);
        Assert.Contains(table, error.Message);
        Assert.Empty(service.Updates);
    }

    [Theory]
    [InlineData("sitemap", "read")]
    [InlineData("webresource", "read")]
    [InlineData("sitemap", "missing")]
    [InlineData("webresource", "missing")]
    [InlineData("sitemap", "ambiguous")]
    [InlineData("webresource", "ambiguous")]
    [InlineData("sitemap", "id")]
    [InlineData("webresource", "id")]
    [InlineData("sitemap", "name")]
    [InlineData("webresource", "name")]
    [InlineData("sitemap", "content")]
    [InlineData("webresource", "content")]
    [InlineData("sitemap", "more")]
    [InlineData("webresource", "more")]
    [InlineData("sitemap", "published-read")]
    [InlineData("webresource", "published-read")]
    [InlineData("sitemap", "published-missing")]
    [InlineData("webresource", "published-missing")]
    public void UnconfirmedEditableStateFailsBeforeAnyWrites(string table, string failure)
    {
        var service = new OfflineService { EditableFailureTable = table, EditableFailure = failure };
        var error = Assert.Throws<InvalidOperationException>(() => D365OpsDeployment.Prepare(service, new byte[] { 1 }));
        Assert.Contains("Cannot confirm editable " + table, error.Message);
        Assert.Contains("before writes", error.Message);
        Assert.Empty(service.Updates);
    }

    sealed class OfflineService : IOrganizationService
    {
        public string Failure = "";
        public string Xml = D365OpsDeploymentTests.Xml();
        public string Content = Convert.ToBase64String(Encoding.UTF8.GetBytes("published HTML"));
        public string? DraftXml, DraftContent;
        public string EditableFailureTable = "", EditableFailure = "";
        public List<string> EditableReads = new();
        public List<string> PublishedExactReads = new();
        public List<Entity> Updates = new();
        public Entity Retrieve(string table, Guid id, ColumnSet columns) => new(table, id)
        {
            ["uniquename"] = Failure == "app" ? "wrong" : "cicapos_CICCRMAPP"
        };
        public EntityCollection RetrieveMultiple(QueryBase query)
        {
            var table = ((QueryExpression)query).EntityName;
            var sitemap = table == "sitemap";
            var id = sitemap ? D365OpsDeployment.SitemapId : D365OpsDeployment.ResourceId;
            var conditions = ((QueryExpression)query).Criteria.Conditions;
            if (conditions.Any(c => c.AttributeName == table + "id"))
            {
                var condition = Assert.Single(conditions);
                Assert.Equal(ConditionOperator.Equal, condition.Operator);
                Assert.Equal(id, Assert.Single(condition.Values));
                PublishedExactReads.Add(table);
                if (table == EditableFailureTable && EditableFailure == "published-read")
                    throw new IOException("offline published read failure");
                if (table == EditableFailureTable && EditableFailure == "published-missing")
                    return new EntityCollection();
            }
            if (Failure == (sitemap ? "sitemap" : "resource")) id = Guid.NewGuid();
            var row = new Entity(table, id)
            {
                [sitemap ? "sitemapname" : "name"] = sitemap ? "CITF Operation Platform" : D365OpsDeployment.ResourceName,
                ["content"] = Content,
                ["sitemapxml"] = Failure == "xml" ? "broken XML" : Failure == "route" ? "<SiteMap/>" : Xml
            };
            var rows = new EntityCollection();
            if (Failure != "missing") rows.Entities.Add(row);
            if (Failure == "ambiguous") rows.Entities.Add(row);
            return rows;
        }
        public void Update(Entity entity)
        {
            Updates.Add(entity);
            if (Failure == "update" && entity.LogicalName == "sitemap") throw new IOException("offline write failure");
        }
        public Guid Create(Entity entity) => throw new NotSupportedException();
        public void Delete(string name, Guid id) => throw new NotSupportedException();
        public OrganizationResponse Execute(OrganizationRequest request)
        {
            var unpublished = Assert.IsType<RetrieveUnpublishedMultipleRequest>(request);
            var query = Assert.IsType<QueryExpression>(unpublished.Query);
            var table = query.EntityName;
            var sitemap = table == "sitemap";
            var id = sitemap ? D365OpsDeployment.SitemapId : D365OpsDeployment.ResourceId;
            var condition = Assert.Single(query.Criteria.Conditions);
            Assert.Equal(table + "id", condition.AttributeName);
            Assert.Equal(ConditionOperator.Equal, condition.Operator);
            Assert.Equal(id, Assert.Single(condition.Values));
            Assert.Contains(sitemap ? "sitemapxml" : "content", query.ColumnSet.Columns);
            EditableReads.Add(table);
            var failure = table == EditableFailureTable ? EditableFailure : "";
            if (failure == "read") throw new IOException("offline editable read failure");
            var row = new Entity(table, failure == "id" ? Guid.NewGuid() : id)
            {
                [sitemap ? "sitemapname" : "name"] = failure == "name" ? "wrong target" : sitemap ? "CITF Operation Platform" : D365OpsDeployment.ResourceName
            };
            if (failure != "content") row[sitemap ? "sitemapxml" : "content"] = sitemap ? DraftXml ?? Xml : DraftContent ?? Content;
            var rows = new EntityCollection { MoreRecords = failure == "more" };
            if (failure != "missing") rows.Entities.Add(row);
            if (failure == "ambiguous") rows.Entities.Add(row);
            var response = new RetrieveUnpublishedMultipleResponse();
            response.Results["EntityCollection"] = rows;
            return response;
        }
        public void Associate(string name, Guid id, Relationship relationship, EntityReferenceCollection related) => throw new NotSupportedException();
        public void Disassociate(string name, Guid id, Relationship relationship, EntityReferenceCollection related) => throw new NotSupportedException();
    }
}
