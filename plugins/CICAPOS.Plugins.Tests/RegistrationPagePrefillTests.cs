using CICAPOS.Plugins.Ai;
using Xunit;

public class RegistrationPagePrefillTests
{
    [Theory]
    [InlineData("br")]
    [InlineData("nar1")]
    public void PagePrefillRequestsVisibleFieldsAndAcceptsPartialNonstandardDocuments(string slot)
    {
        var llm = new Mapping("{\"br\":\"01234567\",\"branch\":\"000\",\"cEmail\":\"contact@example.com\",\"nameEn\":\"\",\"bankAcct\":\"12345\",\"mgName\":\"Director\",\"consent1\":true}");
        var service = Service(llm);
        var response = service.Execute(new AiAssistRequest {
            Action=AiActions.Prefill, SchemaKey="company_registration_page", DocType=slot,
            DocumentText="SYNTHETIC TEST ONLY 非標準公司資料: 商業登記號碼 01234567-000; 聯絡電郵 contact@example.com",
            CurrentValuesJson="{\"companyTypesJson\":\"[\\\"Main Contractor\\\",\\\"Consultant\\\"]\"}"
        });
        var fields = AiJson.ParseObject(response.FieldsJson);
        Assert.True(response.Pass);
        Assert.Empty(AiJson.Deserialize<AiIssue[]>(response.IssuesJson)!);
        Assert.Equal(new[] { "br", "branch", "cEmail" }, fields.Keys.OrderBy(x=>x).ToArray());
        Assert.Equal("01234567", fields["br"]);
        Assert.Equal("000", fields["branch"]);
        Assert.Contains("non-standard layouts", llm.Prompt);
        Assert.Contains("Match by meaning", llm.Prompt);
        Assert.Contains("Do not assume a director", llm.Prompt);
        Assert.Contains("companyTypesJson: [\"Main Contractor\",\"Consultant\"]", llm.Prompt);
        var keys=AiFormSchemas.Get("company_registration_page").Fields.Select(f=>f.Key).OrderBy(x=>x);
        Assert.Equal("address br brExpiry branch cEmail cMobile cName cPhone cTitle corr domain nameEn nameTc type website".Split(' ').OrderBy(x=>x), keys);
    }

    [Fact]
    public void ReadableDocumentWithNoMatchingFieldsHasNoMissingFieldIssues()
    {
        var response=Service(new Mapping("{\"nameEn\":\"\",\"cEmail\":\"\",\"shareholdersJson\":\"[]\"}")).Execute(new AiAssistRequest {
            Action=AiActions.Prefill, SchemaKey="company_registration_page", DocumentText="SYNTHETIC TEST ONLY readable unrelated details"
        });
        Assert.True(response.Pass);
        Assert.Empty(AiJson.ParseObject(response.FieldsJson));
        Assert.Empty(AiJson.Deserialize<AiIssue[]>(response.IssuesJson)!);
    }

    static AiAssistService Service(ILlmClient mapping) => new(new AiProviderConfig { CompatibleBaseUrl="https://synthetic.invalid/v1", CompatibleApiKey="synthetic" }, mapping);
    sealed class Mapping(string json) : ILlmClient
    {
        public string Prompt="";
        public string CompleteJson(string systemPrompt,string userPrompt) { Prompt=userPrompt;return json; }
    }
}
