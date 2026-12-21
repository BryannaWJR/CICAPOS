using System.Xml.Linq;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

// App publication is scoped by appmodules/appmodule, never by sitemaps/sitemap.
// Source XML is an explicit approved delta. Existing cache parameters are preserved.
internal static class AppSitemapDeployment
{
    // Published membership exposes only typed/physical IDs. No supported member
    // publication-version binding has been established for these business fields.
    static bool PublicationBindingProven => false;
    internal sealed record Plan(ScopedDeployment.Patch Sitemap, string AppName, string AppVersion,
        string[] AppFields, string AppFingerprint, string Components);
    static void Need(bool condition,string code)=>ScopedDeployment.Need(condition,code);
    internal static string Canonical(XElement element)=>new XElement(element.Name,
        element.Attributes().OrderBy(a=>a.Name.ToString()).Select(a=>new XAttribute(a)),
        element.Nodes().Where(n=>n is not XText t||!string.IsNullOrWhiteSpace(t.Value)).Select(n=>n is XElement e?(object)XElement.Parse(Canonical(e)):n)).ToString(SaveOptions.DisableFormatting);
    static XElement Inner(string xml)
    {
        var doc=XDocument.Parse(xml);var root=doc.Root!;
        var map=root.Name.LocalName=="SiteMap"?root:root.Element("SiteMap");
        Need(map!=null,"SITEMAP_SOURCE_ROOT_REQUIRED");
        Need(map!.DescendantsAndSelf().Attributes("Id").GroupBy(a=>a.Value,StringComparer.Ordinal).All(g=>g.Count()==1),"SITEMAP_DUPLICATE_NODE_ID");
        return new XElement(map);
    }
    static string StripVersion(string url)
    {
        var fragment=url.IndexOf('#');var tail=fragment<0?"":url[fragment..];var text=fragment<0?url:url[..fragment];
        var at=text.IndexOf('?');if(at<0)return url;
        var parts=text[(at+1)..].Split('&').Where(p=>Uri.UnescapeDataString(p.Split('=')[0])!="v").ToArray();
        return text[..at]+(parts.Length>0?"?"+string.Join("&",parts):"")+tail;
    }
    static string[] Versions(string url)
    {
        var text=url.Split('#')[0];var at=text.IndexOf('?');
        return at<0?[]:text[(at+1)..].Split('&').Where(p=>Uri.UnescapeDataString(p.Split('=')[0])=="v").ToArray();
    }
    static string WithVersions(string url,string[] versions)
    {
        var clean=StripVersion(url);var fragment=clean.IndexOf('#');var tail=fragment<0?"":clean[fragment..];var text=fragment<0?clean:clean[..fragment];
        return text+(versions.Length==0?"":(text.Contains('?')?"&":"?")+versions[0])+tail;
    }
    static string WithoutCache(XElement tree)
    {
        var copy=new XElement(tree);foreach(var attr in copy.DescendantsAndSelf().Attributes("Url"))
            if(attr.Value.StartsWith("$webresource:cicapos_d365ops.html",StringComparison.Ordinal))attr.Value=StripVersion(attr.Value);
        return Canonical(copy);
    }
    internal static string Candidate(string baselineXml,string candidateXml,string liveXml)
    {
        var baseline=Inner(baselineXml);var candidate=Inner(candidateXml);var live=Inner(liveXml);
        // Wrapper properties are not sitemapxml. Do not silently skip source changes to them.
        XElement Wrapper(string xml){var root=XDocument.Parse(xml).Root!;var copy=new XElement(root);copy.Element("SiteMap")?.Remove();return copy;}
        Need(Canonical(Wrapper(baselineXml))==Canonical(Wrapper(candidateXml)),"SITEMAP_WRAPPER_PROPERTIES_UNSUPPORTED");
        Need(WithoutCache(live)==WithoutCache(baseline)||WithoutCache(live)==WithoutCache(candidate),"SITEMAP_LIVE_STRUCTURAL_CONFLICT");
        var baseNodes=baseline.DescendantsAndSelf().Where(e=>e.Attribute("Id")!=null).ToDictionary(e=>e.Attribute("Id")!.Value);
        var liveNodes=live.DescendantsAndSelf().Where(e=>e.Attribute("Id")!=null).ToDictionary(e=>e.Attribute("Id")!.Value);
        foreach(var node in candidate.DescendantsAndSelf().Where(e=>e.Attribute("Id")!=null))
        {
            var id=node.Attribute("Id")!.Value;var next=node.Attribute("Url");
            if(next==null||!baseNodes.TryGetValue(id,out var before)||before.Attribute("Url")==null)continue;
            var old=before.Attribute("Url")!.Value;
            if(old.StartsWith("$webresource:cicapos_d365ops.html",StringComparison.Ordinal))
            {
                Need(Versions(old).Length<=1&&Versions(next.Value).Length<=1&&Versions(old).SequenceEqual(Versions(next.Value)),"SITEMAP_CACHE_PARAMETER_CHANGE_UNSUPPORTED");
                if(liveNodes.TryGetValue(id,out var current)&&current.Attribute("Url")!=null)
                {
                    var versions=Versions(current.Attribute("Url")!.Value);Need(versions.Length<=1,"SITEMAP_CACHE_PARAMETER_AMBIGUOUS");
                    next.Value=WithVersions(next.Value,versions);
                }
            }
        }
        return Canonical(candidate);
    }
    static Entity App(IOrganizationService service,string[] fields)=>ScopedDeployment.NoDraft(service,"appmodule",ScopedDeployment.App,"uniquename","cicapos_CICCRMAPP",fields);
    static string ComponentSet(IOrganizationService service)
    {
        // The relationship references appmoduleidunique, not appmoduleid.
        var app=service.Retrieve("appmodule",ScopedDeployment.App,new ColumnSet("appmoduleidunique"));
        var unique=app.GetAttributeValue<Guid>("appmoduleidunique");Need(unique!=Guid.Empty,"APP_UNIQUE_ID_REQUIRED");
        var q=new QueryExpression("appmodulecomponent"){ColumnSet=new ColumnSet("objectid","componenttype","appmoduleidunique","versionnumber")};
        q.Criteria.AddCondition("appmoduleidunique",ConditionOperator.Equal,unique);
        var rows=service.RetrieveMultiple(q);Need(!rows.MoreRecords&&rows.Entities.Count>0,"APP_COMPONENT_INVENTORY_REQUIRED");
        Need(rows.Entities.All(r=>r.GetAttributeValue<EntityReference>("appmoduleidunique")?.Id==unique),"APP_COMPONENT_FOREIGN_BINDING");
        var maps=rows.Entities.Where(r=>r.GetAttributeValue<OptionSetValue>("componenttype")?.Value==62).ToArray();
        Need(maps.Length==1&&maps[0].GetAttributeValue<Guid>("objectid")==ScopedDeployment.Sitemap,"APP_SITEMAP_BINDING_MISMATCH");
        return ScopedDeployment.Hash(string.Join("|",rows.Entities.OrderBy(r=>r.Id).Select(r=>r.Id+":"+
            ScopedDeployment.Fingerprint(r,q.ColumnSet.Columns)+":"+ScopedDeployment.Version(r))));
    }
    internal static Plan Prepare(IOrganizationService service,string baseline,string candidate)
    {
        Need(PublicationBindingProven,"APP_MEMBER_PUBLICATION_VERSION_BINDING_UNPROVEN");
        var fields=ScopedDeployment.BusinessFields(service,"sitemap");Need(fields.Contains("sitemapxml"),"SITEMAP_METADATA_INCOMPLETE");
        var map=ScopedDeployment.NoDraft(service,"sitemap",ScopedDeployment.Sitemap,"sitemapname","CITF Operation Platform",fields);
        var appFields=ScopedDeployment.BusinessFields(service,"appmodule");var app=App(service,appFields);
        Need(appFields.Contains("name"),"APP_NAME_METADATA_REQUIRED");
        foreach(var table in new[]{"sitemap","appmodule"})
        {
            var response=(RetrieveEntityResponse)service.Execute(new RetrieveEntityRequest{LogicalName=table,EntityFilters=EntityFilters.Entity});
            Need(response.EntityMetadata.IsOptimisticConcurrencyEnabled==true,"CONCURRENCY_UNAVAILABLE_"+table);
        }
        var output=Candidate(baseline,candidate,ScopedDeployment.Text(map,"sitemapxml"));
        var patch=new ScopedDeployment.Patch("app","sitemap",map.Id,"sitemapname","CITF Operation Platform",fields,
            ScopedDeployment.Fingerprint(map,fields),ScopedDeployment.Version(map),output,"sitemapxml",true);
        return new(patch,ScopedDeployment.Text(app,"name"),ScopedDeployment.Version(app),appFields,
            ScopedDeployment.Fingerprint(app,appFields),ComponentSet(service));
    }
    internal static void Preflight(IOrganizationService service,Plan plan)
    {
        Need(PublicationBindingProven,"APP_MEMBER_PUBLICATION_VERSION_BINDING_UNPROVEN");
        var app=App(service,plan.AppFields);var p=plan.Sitemap;
        var map=ScopedDeployment.NoDraft(service,p.Table,p.Id,p.NameColumn,p.Name,p.Columns);
        Need(ScopedDeployment.Version(app)==plan.AppVersion&&ScopedDeployment.Fingerprint(app,plan.AppFields)==plan.AppFingerprint
            &&ComponentSet(service)==plan.Components,"APP_PUBLISH_SCOPE_DRIFT");
        Need(ScopedDeployment.Version(map)==p.Version&&ScopedDeployment.Fingerprint(map,p.Columns)==p.Original,"SITEMAP_PREWRITE_DRIFT");
    }
    internal static ExecuteTransactionRequest Transaction(Plan plan)=>new()
    {
        Requests=new OrganizationRequestCollection
        {
            new UpdateRequest{Target=new Entity("appmodule",ScopedDeployment.App){RowVersion=plan.AppVersion,["name"]=plan.AppName},ConcurrencyBehavior=ConcurrencyBehavior.IfRowVersionMatches},
            ScopedDeployment.Conditional(plan.Sitemap),
            new PublishXmlRequest{ParameterXml=$"<importexportxml><appmodules><appmodule>{ScopedDeployment.App:D}</appmodule></appmodules></importexportxml>"}
        },ReturnResponses=true
    };
    internal static void Apply(IOrganizationService service,Plan plan)
    {
        Preflight(service,plan);var p=plan.Sitemap;
        var original=ScopedDeployment.NoDraft(service,p.Table,p.Id,p.NameColumn,p.Name,p.Columns);
        if(Canonical(Inner(ScopedDeployment.Text(original,p.Field)))!=Canonical(Inner(p.Candidate)))
        {
            var response=(ExecuteTransactionResponse)service.Execute(Transaction(plan));Need(response.Responses.Count==3,"APP_TRANSACTION_RESPONSE_INVALID");
        }
        Verify(service,plan);
    }
    internal static void Verify(IOrganizationService service,Plan plan)
    {
        Need(PublicationBindingProven,"APP_MEMBER_PUBLICATION_VERSION_BINDING_UNPROVEN");
        var p=plan.Sitemap;var map=ScopedDeployment.NoDraft(service,p.Table,p.Id,p.NameColumn,p.Name,p.Columns);
        Need(Canonical(Inner(ScopedDeployment.Text(map,p.Field)))==Canonical(Inner(p.Candidate)),"SITEMAP_PUBLISHED_READBACK_MISMATCH");
        Need(ScopedDeployment.Fingerprint(App(service,plan.AppFields),plan.AppFields)==plan.AppFingerprint
            &&ComponentSet(service)==plan.Components,"APP_PUBLISHED_SCOPE_CHANGED");
    }
}
