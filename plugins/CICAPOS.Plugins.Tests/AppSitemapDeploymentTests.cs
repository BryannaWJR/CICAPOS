using System.Xml.Linq;
using CICAPOS.Register;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Xunit;

public class AppSitemapDeploymentTests
{
    const string Before="<AppModuleSiteMap><SiteMapUniqueName>cicapos_CICCRMAPP</SiteMapUniqueName><SiteMap><Area Id='main'><Group Id='old'><SubArea Id='nav_tickets' Url='$webresource:cicapos_d365ops.html?data=tickets&amp;v=29'><Titles><Title LCID='1033' Title='Q&amp;A Tickets'/></Titles></SubArea></Group></Area></SiteMap></AppModuleSiteMap>";
    [Fact]
    public void AppScopeBlocksBeforeReadsOrWritesWithoutPublishedMemberVersionBinding()
    {
        var fake=new ScopedDeploymentTests.Fake();fake.Rows["sitemap"]["sitemapxml"]=XDocument.Parse(Before.Replace("v=29","v=livehash")).Root!.Element("SiteMap")!.ToString();
        var candidate=Before.Replace("Q&amp;A Tickets","Case Correspondence");
        var error=Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Prepare(fake,Before,candidate));
        Assert.Equal("APP_MEMBER_PUBLICATION_VERSION_BINDING_UNPROVEN",error.Message);Assert.Equal(0,fake.Writes);Assert.Empty(fake.ReadTables);
    }
    [Theory]
    [InlineData("appmodule")][InlineData("sitemap")]
    public void AppOrSitemapDraftFailsWithZeroWrites(string table)
    {
        var fake=new ScopedDeploymentTests.Fake();fake.Rows["sitemap"]["sitemapxml"]=XDocument.Parse(Before).Root!.Element("SiteMap")!.ToString();
        fake.OtherDrafts[table]=ScopedDeploymentTests.Fake.Copy(fake.Rows[table]);fake.OtherDrafts[table][table=="sitemap"?"sitemapxml":"description"]="other draft";
        Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Prepare(fake,Before,Before.Replace("Q&amp;A Tickets","Case Correspondence")));Assert.Equal(0,fake.Writes);
    }
    [Fact]
    public void PreviouslySerializedAppPlanAlsoCannotBypassThePublicationFence()
    {
        var fake=new ScopedDeploymentTests.Fake();fake.Rows["sitemap"]["sitemapxml"]=XDocument.Parse(Before).Root!.Element("SiteMap")!.ToString();
        var patch=new ScopedDeployment.Patch("app","sitemap",ScopedDeployment.Sitemap,"sitemapname","CITF Operation Platform",["sitemapxml"],"hash","21","<SiteMap/>","sitemapxml",true);
        var plan=new AppSitemapDeployment.Plan(patch,"existing app","20",["name"],"apphash","componentshash");
        Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Apply(fake,plan));Assert.Equal(0,fake.Writes);
    }
    [Fact]
    public void ApprovedStructuralDeltaPreservesLiveCacheRevision()
    {
        var candidate=Before.Replace("Id='old'","Id='correspondence'").Replace("Q&amp;A Tickets","Case Correspondence");
        var live=XDocument.Parse(Before.Replace("v=29","v=livehash")).Root!.Element("SiteMap")!.ToString();
        var output=AppSitemapDeployment.Candidate(Before,candidate,live);
        Assert.Contains("Case Correspondence",output);Assert.Contains("v=livehash",output);Assert.Contains("correspondence",output);
        Assert.DoesNotContain("v=29",output);
        Assert.Equal(output,AppSitemapDeployment.Candidate(Before,candidate,output));
    }
    [Fact]
    public void StructuralDriftAndUnknownWrapperChangeAreRefused()
    {
        var candidate=Before.Replace("Q&amp;A Tickets","Case Correspondence");
        var live=XDocument.Parse(Before.Replace("Q&amp;A Tickets","Other draft")).Root!.Element("SiteMap")!.ToString();
        Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Candidate(Before,candidate,live));
        Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Candidate(Before,candidate.Replace("cicapos_CICCRMAPP","other"),Before));
        Assert.Throws<InvalidOperationException>(()=>AppSitemapDeployment.Candidate(Before,Before.Replace("v=29","v=30"),Before));
    }
    [Fact]
    public void AppPublicationLocksAppAndSitemapThenPublishesOnlyTargetApp()
    {
        var patch=new ScopedDeployment.Patch("app","sitemap",ScopedDeployment.Sitemap,"sitemapname","CITF Operation Platform",["sitemapxml"],"hash","21","<SiteMap/>","sitemapxml",true);
        var plan=new AppSitemapDeployment.Plan(patch,"existing app","20",["name"],"apphash","componentshash");
        var tx=AppSitemapDeployment.Transaction(plan);
        Assert.Equal(3,tx.Requests.Count);
        var app=Assert.IsType<UpdateRequest>(tx.Requests[0]);var map=Assert.IsType<UpdateRequest>(tx.Requests[1]);
        Assert.Equal(ConcurrencyBehavior.IfRowVersionMatches,app.ConcurrencyBehavior);Assert.Equal("20",app.Target.RowVersion);
        Assert.Equal(ScopedDeployment.App,app.Target.Id);Assert.Equal(ConcurrencyBehavior.IfRowVersionMatches,map.ConcurrencyBehavior);
        Assert.Equal("21",map.Target.RowVersion);Assert.Equal(ScopedDeployment.Sitemap,map.Target.Id);
        var publish=Assert.IsType<PublishXmlRequest>(tx.Requests[2]);
        Assert.Equal($"<importexportxml><appmodules><appmodule>{ScopedDeployment.App:D}</appmodule></appmodules></importexportxml>",publish.ParameterXml);
        Assert.DoesNotContain("sitemaps",publish.ParameterXml);Assert.DoesNotContain("webresources",publish.ParameterXml);
    }
}
