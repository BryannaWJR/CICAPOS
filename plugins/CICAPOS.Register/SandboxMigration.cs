using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;

namespace CICAPOS.Register;

// One release, one environment. This entry never enters legacy registration/setup.
internal static class SandboxMigration
{
    internal const string Baseline = "b67d1d64d139faeb73360ea78aab67eb2f0302439b5d24c43f59f52c79e524b1";
    internal const string Source = "00a8be3b7d685ba28bc9bd09dabd364f66a8baa28924c2b8a104adc9650f1ad6";
    internal const string OldCopy = "f2e0756877ab5a7d6a30a5070ed3b846df063c5f8b2987f9fe4082037b82260e";
    internal const string NewCopy = "33de1f7d34de8bc0f0a7ce8e6f7af773f2bffaa87f0f749a9d7b77b5b6fd4bb1";
    internal const string OldAssembly = "7dc25d84643448ad977a7bef3747f90f706bc5d4c3e446303574f435e8197c5d";
    internal const string NewAssembly = "03fdb17defa5e96b86b12980fa4d6ec3facbbb8c33bf339ed3eb2384a871a1ad";
    internal const string Companion = "d40d4a13a6367665aa8fb9b444050327794707436b097d63a4c014db219fea8e";
    internal sealed record Plan(ScopedDeployment.Plan Backend, ScopedDeployment.Plan Flow, byte[] Bytes,
        string DependencyMetadata, bool Existing, string DependencyVersion, string BackendIdentity, bool RecoverEmpty = false);
    static void Need(bool value, string code) => ScopedDeployment.Need(value, code);
    static readonly string[] FlowFields = ["name", "content", "powerpagesiteid", "powerpagesitelanguageid", "powerpagecomponenttype"];

    internal static void ValidatePlan(Plan plan)
    {
        Need(!plan.RecoverEmpty || plan.Existing && plan.DependencyVersion == "10459708", "MIGRATION_INVALID_EMPTY_RECOVERY");
        Need(plan.Backend.Navigation == null && plan.Flow.Navigation == null && plan.Backend.Patches.Count == 1
            && plan.Flow.Patches.Count == 1 && plan.Backend.CompanionHash == null, "MIGRATION_INVALID_SCOPE");
        var backend = plan.Backend.Patches.Single(); var flow = plan.Flow.Patches.Single();
        Need(plan.Backend.Environment == "https://" + ScopedDeployment.Host && plan.Flow.Environment == plan.Backend.Environment
            && backend.Domain == "backend" && backend.Table == "pluginassembly"
            && backend.Id == Guid.Parse("42ef2c1c-dde1-f111-84ea-6045bd5918b8") && backend.Name == "CICAPOS.Plugins"
            && backend.NameColumn == "name" && backend.Field == "content" && !backend.Publish
            && backend.Columns.SequenceEqual(new[] { "name", "content", "publickeytoken", "version", "culture" })
            && ScopedDeployment.Hash(Convert.FromBase64String(backend.Candidate)) == NewAssembly, "MIGRATION_INVALID_BACKEND_SCOPE");
        Need(flow.Domain == "flow" && flow.Table == "powerpagecomponent" && flow.Id == ScopedDeployment.Flow
            && flow.Name == "Flow" && flow.NameColumn == "name" && flow.Field == "content" && !flow.Publish
            && flow.Columns.SequenceEqual(FlowFields) && plan.Flow.Guard == "" && plan.Flow.CompanionHash == Companion
            && ScopedDeployment.Hash(JsonNode.Parse(flow.Candidate)!["copy"]!.GetValue<string>()) == NewCopy,
            "MIGRATION_INVALID_FLOW_SCOPE");
        Need(ScopedDeployment.Hash(plan.Bytes) == Companion, "MIGRATION_COMPANION_NOT_REVIEWED");
    }

    internal static Plan Prepare(IOrganizationService service, JsonObject input)
    {
        Need(input["baselineSourceSha256"]?.ToString() == Baseline && input["sourceSha256"]?.ToString() == Source,
            "MIGRATION_SOURCE_NOT_REVIEWED");
        byte[] Read(string key) { var bytes = File.ReadAllBytes(input[key]!.GetValue<string>());
            Need(ScopedDeployment.Hash(bytes) == input[key + "Sha256"]?.ToString(), "MIGRATION_LOCAL_BYTES_CHANGED"); return bytes; }
        var bytes = Read("companion"); Need(ScopedDeployment.Hash(bytes) == Companion, "MIGRATION_COMPANION_NOT_REVIEWED");
        var candidateAssembly = Read("candidateAssembly");
        Need(ScopedDeployment.Hash(candidateAssembly) == NewAssembly && input["baselineAssemblySha256"]?.ToString() == OldAssembly,
            "MIGRATION_ASSEMBLY_NOT_REVIEWED");
        var html = FlowContent.InjectNovaBootstrap(new System.Text.UTF8Encoding(false, true).GetString(Read("candidateFlow")));
        Need(ScopedDeployment.Hash(html) == NewCopy, "MIGRATION_FLOW_COPY_NOT_REVIEWED");
        Need(PortalWebFileDeployment.ReferenceHash(html) == Companion, "MIGRATION_FLOW_DEPENDENCY_MISMATCH");
        // Read every dependency before any writes, even when it needs creation.
        var recoverEmpty = input["recoverEmptyDependency"]?.GetValue<bool>() == true;
        var dependency = PortalWebFileDeployment.PrepareMigration(service, html, bytes, recoverEmpty);
        var row = ScopedDeployment.ReadFlow(service); var raw = ScopedDeployment.Text(row, "content");
        var copy = JsonNode.Parse(raw)!["copy"]!.GetValue<string>();
        Need(ScopedDeployment.Hash(copy) == OldCopy || copy == html, "MIGRATION_FLOW_NOT_VERIFIED_BASELINE");
        var serialized = FlowContent.Serialize(raw, html); // Original exact capacity check.
        var left = JsonNode.Parse(raw)!.AsObject(); var right = JsonNode.Parse(serialized)!.AsObject();
        left.Remove("copy"); right.Remove("copy"); Need(JsonNode.DeepEquals(left, right), "MIGRATION_FLOW_METADATA_MUTATION");
        var fields = FlowFields;
        var patch = new ScopedDeployment.Patch("flow", "powerpagecomponent", ScopedDeployment.Flow, "name", "Flow", fields,
            ScopedDeployment.Fingerprint(row, fields), ScopedDeployment.Version(row), serialized, "content", false);
        var flow = new ScopedDeployment.Plan("https://" + ScopedDeployment.Host, DateTimeOffset.UtcNow, [patch], "", null, Companion);
        var request = (JsonObject)input.DeepClone(); request["domains"] = new JsonArray("backend");
        var backend = ScopedDeployment.Prepare(service, request);
        var backendPatch = backend.Patches.Single();
        var backendRow = ScopedDeployment.Read(service, backendPatch.Table, backendPatch.Id,
            backendPatch.NameColumn, backendPatch.Name, backendPatch.Columns);
        var identity = ScopedDeployment.Fingerprint(backendRow, backendPatch.Columns.Where(f => f != "content"));
        var result = new Plan(backend, flow, bytes, dependency.Metadata, dependency.Existing, dependency.Version, identity, recoverEmpty);
        Preflight(service, result); return result;
    }

    internal static void Preflight(IOrganizationService service, Plan plan)
    {
        ValidatePlan(plan);
        Need(ScopedDeployment.Hash(plan.Bytes) == Companion, "MIGRATION_COMPANION_NOT_REVIEWED");
        Need(plan.Backend.Navigation == null && plan.Flow.Navigation == null && plan.Backend.Patches.Count == 1
            && plan.Backend.Patches[0].Domain == "backend" && plan.Flow.Patches.Count == 1, "MIGRATION_INVALID_SCOPE");
        Need(ScopedDeployment.Hash(Convert.FromBase64String(plan.Backend.Patches[0].Candidate)) == NewAssembly,
            "MIGRATION_ASSEMBLY_NOT_REVIEWED");
        ScopedDeployment.Preflight(service, plan.Backend);
        BackendIdentity(service, plan);
        PreflightFlow(service, plan.Flow);
        var html = JsonNode.Parse(plan.Flow.Patches.Single().Candidate)!["copy"]!.GetValue<string>();
        var current = PortalWebFileDeployment.PrepareMigration(service, html, plan.Bytes, plan.RecoverEmpty);
        Need(current.Existing == plan.Existing && current.Metadata == plan.DependencyMetadata
            && current.Version == plan.DependencyVersion, "MIGRATION_DEPENDENCY_DRIFT");
    }

    internal static void PreflightFlow(IOrganizationService service, ScopedDeployment.Plan plan)
    {
        Need(plan.Environment == "https://" + ScopedDeployment.Host && DateTimeOffset.UtcNow - plan.Captured < TimeSpan.FromMinutes(15)
            && plan.Captured <= DateTimeOffset.UtcNow.AddMinutes(1), "STALE_OR_FOREIGN_SDK_PLAN");
        var patch = plan.Patches.Single();
        Need(patch.Domain == "flow" && patch.Table == "powerpagecomponent" && patch.Id == ScopedDeployment.Flow
            && patch.Name == "Flow" && patch.NameColumn == "name" && patch.Field == "content" && !patch.Publish
            && plan.Guard == "" && plan.CompanionHash == Companion, "MIGRATION_INVALID_FLOW_SCOPE");
        var metadata = (RetrieveEntityResponse)service.Execute(new RetrieveEntityRequest
            { LogicalName = "powerpagecomponent", EntityFilters = EntityFilters.Entity });
        Need(metadata.EntityMetadata.IsOptimisticConcurrencyEnabled == true, "CONCURRENCY_UNAVAILABLE_powerpagecomponent");
        var row = ScopedDeployment.ReadFlow(service);
        Need(ScopedDeployment.Version(row) == patch.Version && ScopedDeployment.Fingerprint(row, patch.Columns) == patch.Original,
            "MIGRATION_FLOW_PREWRITE_DRIFT");
        var candidate = JsonNode.Parse(patch.Candidate)!.AsObject(); var original = JsonNode.Parse(ScopedDeployment.Text(row, "content"))!.AsObject();
        var html = candidate["copy"]!.GetValue<string>();
        Need(ScopedDeployment.Hash(html) == NewCopy, "MIGRATION_FLOW_COPY_NOT_REVIEWED");
        Need(PortalWebFileDeployment.ReferenceHash(html) == Companion, "MIGRATION_FLOW_DEPENDENCY_MISMATCH");
        Need(FlowContent.Serialize(ScopedDeployment.Text(row, "content"), html) == patch.Candidate, "MIGRATION_FLOW_SERIALIZATION_CHANGED");
        candidate.Remove("copy"); original.Remove("copy");
        Need(JsonNode.DeepEquals(candidate, original), "MIGRATION_FLOW_METADATA_MUTATION");
    }

    internal static void Dependency(IOrganizationService service, Plan plan)
    {
        var organization = service.RetrieveMultiple(new QueryExpression("organization")
            { ColumnSet = new ColumnSet("blockedattachments") }).Entities.Single();
        Need(!(organization.GetAttributeValue<string>("blockedattachments") ?? "").Split(';')
            .Any(value => value.Trim().Equals("js", StringComparison.OrdinalIgnoreCase)), "MIGRATION_JS_UPLOAD_BLOCKED");
        // CSS PAC phase has already read back. Its file bytes may change; metadata must not.
        Preflight(service, plan);
        var html = JsonNode.Parse(plan.Flow.Patches.Single().Candidate)!["copy"]!.GetValue<string>();
        var current = PortalWebFileDeployment.PrepareMigration(service, html, plan.Bytes, plan.RecoverEmpty);
        PortalWebFileDeployment.ApplyMigration(service, current);
        Need(PortalWebFileDeployment.VerifyExisting(service, html) == Companion, "MIGRATION_DEPENDENCY_READBACK_MISMATCH");
    }

    internal static async Task<int> Run(string[] args)
    {
        try
        {
            Need(args.Length == 5, "MIGRATION_USAGE_MODE_INPUT_OUTPUT_HASH");
            var bytes = File.ReadAllBytes(args[2]); Need(ScopedDeployment.Hash(bytes) == args[4], "MIGRATION_INPUT_HASH_MISMATCH");
            using var service = await DeployAuthentication.ConnectAsync(new Uri("https://" + ScopedDeployment.Host));
            Need(service.IsReady && service.MaxRetryCount == 0 && service.ConnectedOrgUriActual?.Host == ScopedDeployment.Host,
                "MIGRATION_TARGET_OR_RETRY_MISMATCH");
            object result;
            if (args[1] == "inspect")
            {
                var org = service.RetrieveMultiple(new QueryExpression("organization")
                    { ColumnSet = new ColumnSet("blockedattachments", "maxuploadfilesize", "versionnumber") }).Entities.Single();
                var files = service.RetrieveMultiple(new QueryExpression("powerpagecomponent")
                    { ColumnSet = new ColumnSet(true), Criteria = new FilterExpression {
                        Conditions = { new ConditionExpression("powerpagecomponentid", ConditionOperator.Equal, PortalWebFileDeployment.FileId) } } });
                result = new { organization = org.Id, blocked = org.GetAttributeValue<string>("blockedattachments"),
                    version = ScopedDeployment.Version(org), files = files.Entities.Select(row => new {
                        id = row.Id, version = ScopedDeployment.Version(row), metadata = ScopedDeployment.Text(row, "content"),
                        attributes = row.Attributes.ToDictionary(p => p.Key, p => ScopedDeployment.Normalize(p.Value)) }) };
            }
            else if (args[1] == "prepare") result = Prepare(service, JsonNode.Parse(bytes)!.AsObject());
            else
            {
                var plan = JsonSerializer.Deserialize<Plan>(bytes)!;
                ValidatePlan(plan);
                if (args[1] == "observe")
                {
                    result = Observe(service, plan);
                    Write(args[3], result); Console.WriteLine("Sandbox migration observation recorded."); return 0;
                }
                switch (args[1])
                {
                    case "preflight": Preflight(service, plan); break;
                    case "dependency": Dependency(service, plan); break;
                    case "backend":
                        // Dependency must have verified bytes before backend, and Flow stays unchanged.
                        PreflightFlow(service, plan.Flow);
                        VerifyDependency(service, plan);
                        ScopedDeployment.Apply(service, plan.Backend, (_, _) => { }); break;
                    case "flow":
                        VerifyBackend(service, plan); VerifyDependency(service, plan);
                        ScopedDeployment.Apply(service, plan.Flow, (_, _) => { }); break;
                    case "verify":
                        VerifyBackend(service, plan);
                        Need(ScopedDeployment.Text(ScopedDeployment.ReadFlow(service), "content") == plan.Flow.Patches.Single().Candidate,
                            "MIGRATION_FLOW_READBACK_MISMATCH");
                        VerifyDependency(service, plan); break;
                    default: throw new InvalidOperationException("MIGRATION_UNKNOWN_MODE");
                }
                result = new { state = "verified", stage = args[1] };
            }
            Write(args[3], result); Console.WriteLine("Sandbox migration " + args[1] + " verified."); return 0;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e is InvalidOperationException && e.Message.All(c => char.IsAsciiLetterUpper(c) || char.IsAsciiDigit(c) || c == '_')
                ? e.Message : "Sandbox migration stopped; inspect private journal, never retry a write."); return 1;
        }
    }

    static void Write(string path, object result)
    {
            var json = JsonSerializer.Serialize(result); var temporary = path + ".tmp";
            var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
            if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
            using (var stream = new FileStream(temporary, options))
                stream.Write(System.Text.Encoding.UTF8.GetBytes(json));
            File.Move(temporary, path, true);
    }

    internal static object Observe(IOrganizationService service, Plan plan)
    {
        string State(ScopedDeployment.Patch patch)
        {
            try { var row = patch.Domain == "flow" ? ScopedDeployment.ReadFlow(service)
                    : ScopedDeployment.Read(service, patch.Table, patch.Id, patch.NameColumn, patch.Name, patch.Columns);
                return ScopedDeployment.Text(row, patch.Field) == patch.Candidate ? "candidate-observed"
                    : ScopedDeployment.Fingerprint(row, patch.Columns) == patch.Original ? "original-observed" : "drift-observed"; }
            catch { return "unconfirmed"; }
        }
        var dependency = "unconfirmed";
        try { var html = JsonNode.Parse(plan.Flow.Patches.Single().Candidate)!["copy"]!.GetValue<string>();
            dependency = PortalWebFileDeployment.PrepareMigration(service, html, plan.Bytes).Existing ? "candidate-observed" : "missing-observed"; }
        catch { dependency = "conflict-or-unconfirmed"; }
        return new { flow = State(plan.Flow.Patches.Single()), backend = State(plan.Backend.Patches.Single()), dependency };
    }

    static void VerifyBackend(IOrganizationService service, Plan plan)
    {
        var patch = plan.Backend.Patches.Single();
        var row = ScopedDeployment.Read(service, patch.Table, patch.Id, patch.NameColumn, patch.Name, patch.Columns);
        Need(ScopedDeployment.Text(row, "content") == patch.Candidate, "MIGRATION_BACKEND_READBACK_MISMATCH");
        BackendIdentity(service, plan);
        // Retain the original type/API binding contract, using a read-only plan with fresh assembly version.
        ScopedDeployment.Preflight(service, plan.Backend with { Patches = [patch with
            { Original = ScopedDeployment.Fingerprint(row, patch.Columns), Version = ScopedDeployment.Version(row) }] });
    }

    static void BackendIdentity(IOrganizationService service, Plan plan)
    {
        var patch = plan.Backend.Patches.Single();
        var row = ScopedDeployment.Read(service, patch.Table, patch.Id, patch.NameColumn, patch.Name, patch.Columns);
        Need(ScopedDeployment.Fingerprint(row, patch.Columns.Where(f => f != "content")) == plan.BackendIdentity,
            "MIGRATION_BACKEND_IDENTITY_DRIFT");
    }

    static void VerifyDependency(IOrganizationService service, Plan plan)
    {
        var html = JsonNode.Parse(plan.Flow.Patches.Single().Candidate)!["copy"]!.GetValue<string>();
        var dependency = PortalWebFileDeployment.PrepareMigration(service, html, plan.Bytes);
        Need(dependency.Existing && dependency.Metadata == plan.DependencyMetadata, "MIGRATION_DEPENDENCY_READBACK_MISMATCH");
    }
}
