using System.Text.Json;
using System.Diagnostics;
using CICAPOS.Plugins.Ai;
using Xunit;

public class AiJsonTests(Xunit.Abstractions.ITestOutputHelper testOutput)
{
    [Theory]
    [InlineData("000")]
    [InlineData("01234567")]
    [InlineData("001234567890")]
    [InlineData("004")]
    [InlineData("1,234")]
    [InlineData("+1")]
    [InlineData(".5")]
    [InlineData("1.")]
    [InlineData(" 1")]
    public void NonJsonNumeralsRemainExactStrings(string value)
    {
        using var json = JsonDocument.Parse(AiJson.ToObjectJson(new Dictionary<string,string> { ["value"] = value }));
        Assert.Equal(value, json.RootElement.GetProperty("value").GetString());
    }

    [Fact]
    public void OrdinaryNumbersBooleansDatesAndIdentifiersRemainCompatible()
    {
        var fields = new Dictionary<string,string> { ["zero"]="0",["price"]="123.50",["negative"]="-2",["flag"]="true",["date"]="2027-12-31",["branch"]="000",["br"]="01234567",["bankAcct"]="001234567890" };
        using var json = JsonDocument.Parse(AiJson.ToObjectJson(fields));
        Assert.Equal(0, json.RootElement.GetProperty("zero").GetInt32());
        Assert.Equal(123.50m, json.RootElement.GetProperty("price").GetDecimal());
        Assert.Equal(-2, json.RootElement.GetProperty("negative").GetInt32());
        Assert.True(json.RootElement.GetProperty("flag").GetBoolean());
        foreach (var key in new[]{"date","branch","br","bankAcct"}) Assert.Equal(fields[key], json.RootElement.GetProperty(key).GetString());
    }

    [Fact]
    public void RegistrationPrefillReturnsParseableJsonWithLeadingZeros()
    {
        var llm = new Mapping();
        var service = new AiAssistService(new AiProviderConfig { CompatibleBaseUrl="https://synthetic.invalid/v1",CompatibleApiKey="synthetic" },llm);
        var result = service.Execute(new AiAssistRequest { Action=AiActions.Prefill,SchemaKey=AiSchemaKeys.CompanyRegistration,DocumentText="SYNTHETIC TEST ONLY Business Registration Certificate 01234567 branch 000" });
        using var json = JsonDocument.Parse(result.FieldsJson);
        Assert.Equal("000",json.RootElement.GetProperty("branch").GetString());
        Assert.Equal("01234567",json.RootElement.GetProperty("br").GetString());
        Assert.Equal("001234567890",json.RootElement.GetProperty("bankAcct").GetString());
        Assert.Contains("CONTENT only",llm.Prompt);Assert.Contains("br = Hong Kong",llm.Prompt);Assert.Contains("bank = bank account statement",llm.Prompt);Assert.Contains("004 HSBC",llm.Prompt);
    }
    sealed class Mapping : ILlmClient
    {
        public string Prompt="";
        public string CompleteJson(string systemPrompt,string userPrompt) { Prompt=userPrompt;return "{\"documentKind\":\"br\",\"br\":\"01234567\",\"branch\":\"000\",\"brExpiry\":\"2027-12-31\",\"bankAcct\":\"001234567890\"}"; }
    }

    [Fact]
    public void RegistrationTextFieldsStayStringsAndActualResponseSurvivesJavaScriptDraftRoundTrip()
    {
        var records = new List<object>();
        var providerJson = new JsonSerializerOptions { Encoder=System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
        foreach (var lang in new[] { "EN", "SC", "TC", "zh-HK" })
        foreach (var action in new[] { AiActions.Prefill, AiActions.ValidateForm })
        foreach (var kind in new[] { "br", "bank" })
        {
            var mapped = AiFormSchemas.Get(AiSchemaKeys.CompanyRegistration).Fields
                .ToDictionary(f => f.Key, f => f.Type == "number" ? "12" : "12345678901234567");
            foreach (var pair in new Dictionary<string,string> {
                ["documentKind"]=kind,["br"]="01234567",["branch"]="000",["brExpiry"]="2027-12-31",
                ["nameEn"]="SYNTHETIC TEST COMPANY",["nameTc"]="",["address"]="Synthetic office",
                ["bankName"]="004",["bankAcct"]="12345678901234567",["bankHolder"]="SYNTHETIC TEST COMPANY",
                ["stmtDate"]="2026-12-01",["shareholdersJson"]="[]",["mgTitle"]="true"
            }) mapped[pair.Key]=pair.Value;
            mapped["lang"]=lang;
            mapped["note"]="项目质量检查";
            var service = new AiAssistService(new AiProviderConfig { CompatibleBaseUrl="https://synthetic.invalid/v1",CompatibleApiKey="synthetic" }, new ExactMapping(JsonSerializer.Serialize(mapped,providerJson)));
            var response = service.Execute(new AiAssistRequest { Action=action,SchemaKey=AiSchemaKeys.CompanyRegistration,DocumentText="SYNTHETIC TEST ONLY "+kind,CurrentValuesJson=JsonSerializer.Serialize(mapped,providerJson) });
            response=AiJson.Deserialize<AiAssistResponse>(AiJson.Serialize(response))!;
            using var parsed = JsonDocument.Parse(response.FieldsJson);
            foreach (var field in AiFormSchemas.Get(AiSchemaKeys.CompanyRegistration).Fields)
                if (field.Type != "number") Assert.Equal(mapped[field.Key],parsed.RootElement.GetProperty(field.Key).GetString());
            Assert.Equal(12,parsed.RootElement.GetProperty("staff").GetInt32());
            Assert.Equal(lang is "TC" or "zh-HK" ? "項目質量檢查" : "项目质量检查",parsed.RootElement.GetProperty("note").GetString());
            records.Add(new { kind, lang, action, fieldsJson=response.FieldsJson, issuesJson=response.IssuesJson, source=response.Source, pass=response.Pass });
        }
        var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,"../../../../../"));
        var start = new ProcessStartInfo("node", "tests/registration-serialization.cjs") {
            WorkingDirectory=root,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,UseShellExecute=false
        };
        using var process = Process.Start(start)!;
        process.StandardInput.Write(JsonSerializer.Serialize(records));process.StandardInput.Close();
        var output=process.StandardOutput.ReadToEnd();var error=process.StandardError.ReadToEnd();
        testOutput.WriteLine(output);
        Assert.True(process.WaitForExit(30000),"JS round-trip timed out");
        Assert.True(process.ExitCode==0,output+error);
    }

    [Fact]
    public void TraditionalLocalizationChangesOnlyDisplayStringsAndKeepsOtherJsonTokensVerbatim()
    {
        const string fields="{\"bankAcct\":\"12345678901234567\",\"amount\":123.50,\"enabled\":true,\"missing\":null,\"nested\":[1,false,{\"id\":\"000\"}],\"summary\":\"项目检查\",\"note\":false,\"risksJson\":\"[\\\"质量\\\"]\"}";
        var response=new AiAssistResponse { FieldsJson=fields,Notes="项目检查",IssuesJson="[{\"field\":\"value\",\"code\":\"test\",\"message\":\"质量检查\",\"severity\":\"warn\"}]" };
        ChineseScript.Apply(response);
        Assert.Equal(fields.Replace("项目检查", "項目檢查").Replace("质量", "質量"),response.FieldsJson);
        Assert.Equal("項目檢查",response.Notes);
        Assert.Contains("質量檢查",response.IssuesJson);
        var unchanged=new AiAssistResponse { FieldsJson="{ \"bankAcct\":\"12345678901234567\", \"amount\":1.20, \"note\":true }" };
        var original=unchanged.FieldsJson;ChineseScript.Apply(unchanged);
        Assert.Same(original,unchanged.FieldsJson);
    }

    [Fact]
    public void OtherSchemaResponsesKeepNumericBooleanAndDateCompatibility()
    {
        foreach(var lang in new[]{"EN","SC","TC","zh-HK"})
        foreach(var action in new[]{AiActions.Prefill,AiActions.ValidateForm})
        {
        var service = new AiAssistService(new AiProviderConfig { CompatibleBaseUrl="https://synthetic.invalid/v1",CompatibleApiKey="synthetic" },new ExactMapping("{\"qty\":\"2\",\"unitPrice\":\"123.50\",\"total\":\"247\",\"pass\":\"true\",\"date\":\"2027-12-31\"}"));
        var response=service.Execute(new AiAssistRequest { Action=action,SchemaKey=AiSchemaKeys.QuotationCheck,DocumentText="SYNTHETIC QUOTATION ONLY",CurrentValuesJson=JsonSerializer.Serialize(new {lang,qty="2",unitPrice="123.50",total="247",pass="true",date="2027-12-31"}) });
        using var parsed=JsonDocument.Parse(response.FieldsJson);
        Assert.Equal(2,parsed.RootElement.GetProperty("qty").GetInt32());
        Assert.Equal(123.50m,parsed.RootElement.GetProperty("unitPrice").GetDecimal());
        Assert.Equal(247,parsed.RootElement.GetProperty("total").GetInt32());
        Assert.True(parsed.RootElement.GetProperty("pass").GetBoolean());
        Assert.Equal("2027-12-31",parsed.RootElement.GetProperty("date").GetString());
        }
    }

    sealed class ExactMapping(string json) : ILlmClient
    {
        public string CompleteJson(string systemPrompt,string userPrompt) => json;
    }
}
