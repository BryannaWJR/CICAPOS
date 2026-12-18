using System.Text.Json;
using System.Text.Json.Nodes;

namespace CICAPOS.Register;

/// <summary>Pure offline construction of the exact Dataverse content field.</summary>
public static class FlowContent
{
    const string SiteId = "ea8078b2-2728-4878-9694-7992c3061c1b";

    public static string InjectNovaBootstrap(string html)
    {
        var apiKey = Environment.GetEnvironmentVariable("NOVA_API_KEY") ?? "";
        var ocrKey = Environment.GetEnvironmentVariable("NOVA_OCR_API_KEY")
            ?? Environment.GetEnvironmentVariable("NOVA_OCR_KEY") ?? "";
        if (string.IsNullOrWhiteSpace(apiKey) && string.IsNullOrWhiteSpace(ocrKey))
        {
            Console.WriteLine("WARNING: NOVA_API_KEY / NOVA_OCR_API_KEY not set – Flow page uploaded without browser keys.");
            return html;
        }

        var bootstrap = "\n<script>\n"
            + "window.CITF_AI_LIVE = true;\n"
            + "window.CITF_NOVA = {\n"
            + "  baseUrl: " + JsStr(Environment.GetEnvironmentVariable("NOVA_BASE_URL") ?? "https://nova.deloitte.com.cn/v1") + ",\n"
            + "  apiKey: " + JsStr(apiKey) + ",\n"
            + "  model: " + JsStr(Environment.GetEnvironmentVariable("NOVA_MODEL") ?? "DeepSeek-V4-Flash") + ",\n"
            + "  ocrBaseUrl: " + JsStr(Environment.GetEnvironmentVariable("NOVA_OCR_BASE_URL") ?? "https://nova.deloitte.com.cn/nova-cloud/ocr/ocr/v1") + ",\n"
            + "  ocrApiKey: " + JsStr(ocrKey) + "\n"
            + "};\n"
            + "try { if (window.CitfAi && CitfAi.saveNovaConfig) CitfAi.saveNovaConfig(window.CITF_NOVA); } catch (e) {}\n"
            + "</script>\n";

        // Never splice on "</body>" — that substring appears inside JS letter HTML templates.
        var endScript = html.LastIndexOf("</script>", StringComparison.OrdinalIgnoreCase);
        var endRaw = html.LastIndexOf("{% endraw %}", StringComparison.OrdinalIgnoreCase);
        if (endScript >= 0 && endRaw > endScript)
            return html.Substring(0, endScript + "</script>".Length) + bootstrap + html.Substring(endScript + "</script>".Length);
        if (endRaw >= 0)
            return html.Substring(0, endRaw) + bootstrap + html.Substring(endRaw);
        return html + bootstrap;
    }

    static string JsStr(string s) => "\"" + (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n") + "\"";

    public static string Serialize(string raw, string html)
    {
        JsonObject node;
        try { node = JsonNode.Parse(raw)!.AsObject(); }
        catch { node = new JsonObject(); }

        node["copy"] = html;
        node["title"] = node["title"]?.GetValue<string>() ?? "Role flow";
        node["partialurl"] = node["partialurl"]?.GetValue<string>() ?? "flow";
        if (node["powerpagesiteid"] == null)
            node["powerpagesiteid"] = SiteId;

        var content = node.ToJsonString(new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        if (content.Length > 1_048_576)
            throw new InvalidOperationException("Flow content exceeds Dataverse's 1048576-character content limit. Run ./deploy.sh to prepare compact inline HTML.");
        return content;
    }
}
