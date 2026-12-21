using System.Text;
using System.Text.Json.Nodes;
using CICAPOS.Register;
using Xunit;

[Collection("Flow environment")]
public class FlowContentTests
{
    [Fact]
    public void ExactFieldLimitCountsSerializedUtf16NotUtf8Bytes()
    {
        var empty = FlowContent.Serialize("{}", "");
        var html = new string('漢', 1_048_576 - empty.Length);
        var content = FlowContent.Serialize("{}", html);
        Assert.Equal(1_048_576, content.Length);
        Assert.True(Encoding.UTF8.GetByteCount(content) > 1_048_576);
        Assert.Throws<InvalidOperationException>(() => FlowContent.Serialize("{}", html + "a"));
        // JSON escaping and surrogate pairs consume real serialized field space too.
        Assert.Throws<InvalidOperationException>(() => FlowContent.Serialize("{}", new string('"', 530_000)));
        Assert.Throws<InvalidOperationException>(() => FlowContent.Serialize("{}", string.Concat(Enumerable.Repeat("😀", 100_000)) + html));
    }

    [Fact]
    public void PreservesMetadataAndFailsClosedWhenMetadataOrBootstrapExceedsBudget()
    {
        var content = JsonNode.Parse(FlowContent.Serialize("{\"custom\":{\"keep\":true},\"title\":\"Existing\"}", "<p>complete</p>"))!;
        Assert.True(content["custom"]!["keep"]!.GetValue<bool>());
        Assert.Equal("Existing", content["title"]!.GetValue<string>());
        Assert.Equal("<p>complete</p>", content["copy"]!.GetValue<string>());
        var metadata = new JsonObject { ["custom"] = new string('x', 1_048_576) }.ToJsonString();
        Assert.Throws<InvalidOperationException>(() => FlowContent.Serialize(metadata, "small"));
    }

    [Fact]
    public void PreparedArtifactWithInjectedBootstrapFitsFinalSerializer()
    {
        var path = Environment.GetEnvironmentVariable("CICAPOS_FLOW_HTML");
        // Standalone unit tests still exercise the serializer without requiring a build artifact.
        var html = path == null ? "{% raw %}<script>window.ready=true;</script>{% endraw %}" : File.ReadAllText(path);
        var names = new[] { "NOVA_API_KEY", "NOVA_OCR_API_KEY", "NOVA_OCR_KEY" };
        var previous = names.ToDictionary(n => n, Environment.GetEnvironmentVariable);
        try
        {
            Environment.SetEnvironmentVariable("NOVA_API_KEY", new string('c', 4096));
            Environment.SetEnvironmentVariable("NOVA_OCR_API_KEY", new string('o', 4096));
            var injected = FlowContent.InjectNovaBootstrap(html);
            var metadata = new JsonObject { ["preserved"] = new string('m', 16_384) }.ToJsonString();
            var content = FlowContent.Serialize(metadata, injected);
            Assert.True(content.Length <= 1_048_576 - 1024, "Prepared artifact must retain at least 1 Ki UTF-16 units after the real bootstrap and metadata.");
            Assert.Contains("window.CITF_NOVA", injected);
            Assert.Contains("saveNovaConfig", injected);
            Assert.True(injected.LastIndexOf("window.CITF_NOVA", StringComparison.Ordinal) < injected.LastIndexOf("{% endraw %}", StringComparison.Ordinal));
            Assert.Equal(injected, JsonNode.Parse(content)!["copy"]!.GetValue<string>());
            Console.WriteLine($"Final Flow fixture: {content.Length} UTF-16 units / {Encoding.UTF8.GetByteCount(content)} UTF-8 bytes (16 Ki metadata, two 4 Ki keys).");
        }
        finally
        {
            foreach (var name in names) Environment.SetEnvironmentVariable(name, previous[name]);
        }
    }
}

[CollectionDefinition("Flow environment", DisableParallelization = true)]
public class FlowEnvironmentCollection { }
