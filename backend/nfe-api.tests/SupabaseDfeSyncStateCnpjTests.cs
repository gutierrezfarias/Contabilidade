using System.Net;
using System.Text;
using System.Text.Json;
using ContHub.NfeApi.Models;
using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

[Collection(SupabaseEnvironmentCollection.Name)]
public sealed class SupabaseDfeSyncStateCnpjTests
{
    [Theory]
    [InlineData("12.ABC.345/01DE-35")]
    [InlineData("12abc34501de35")]
    public async Task Existing_state_is_reused_by_logical_scope_not_cnpj_presentation(string companyCnpj)
    {
        using var environment = ConfigureEnvironment();
        using var handler = new RecordingHandler(request => Task.FromResult(Json($"[{StateJson()}]")));
        using var client = new HttpClient(handler);
        var state = await Repository(client).GetOrCreateSyncStateAsync(Company(companyCnpj), Certificate(), false, CancellationToken.None);
        Assert.Equal("state-1", state.Id);
        Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Get, handler.Requests[0].Method);
        AssertScope(handler.Requests[0].Uri);
    }

    [Fact]
    public async Task Missing_state_creates_canonical_attribute_with_complete_scope()
    {
        using var environment = ConfigureEnvironment();
        using var handler = new RecordingHandler(request => request.Method == HttpMethod.Get
            ? Task.FromResult(Json("[]"))
            : Task.FromResult(Json($"[{StateJson(cnpj: "12ABC34501DE35")} ]")));
        using var client = new HttpClient(handler);
        await Repository(client).GetOrCreateSyncStateAsync(Company("12.abc.345/01de-35"), Certificate(), false, CancellationToken.None);
        var post = Assert.Single(handler.Requests, request => request.Method == HttpMethod.Post);
        using var json = JsonDocument.Parse(post.Body);
        Assert.Equal("12ABC34501DE35", json.RootElement.GetProperty("cnpj").GetString());
        Assert.Equal("org-1", json.RootElement.GetProperty("organization_id").GetString());
        Assert.Equal("client-1", json.RootElement.GetProperty("client_id").GetString());
        Assert.Equal("cert-1", json.RootElement.GetProperty("certificate_id").GetString());
        Assert.Equal("producao", json.RootElement.GetProperty("environment").GetString());
    }

    [Fact]
    public void Scope_changes_for_each_logical_dimension()
    {
        var baseline = SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-1", "cert-1", "producao");
        Assert.NotEqual(baseline, SupabaseDfeRepository.BuildSyncScopeFilter("org-2", "client-1", "cert-1", "producao"));
        Assert.NotEqual(baseline, SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-2", "cert-1", "producao"));
        Assert.NotEqual(baseline, SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-1", "cert-2", "producao"));
        Assert.NotEqual(baseline, SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-1", "cert-1", "homologacao"));
    }

    private static void AssertScope(Uri uri)
    {
        foreach (var part in new[] { "organization_id=eq.org-1", "client_id=eq.client-1", "certificate_id=eq.cert-1", "environment=eq.producao" })
            Assert.Contains(part, uri.Query);
        Assert.DoesNotContain("cnpj=", uri.Query);
    }
    private static SupabaseCompany Company(string cnpj) => new() { Id = "client-1", OrganizationId = "org-1", Cnpj = cnpj };
    private static SupabaseCertificate Certificate() => new() { Id = "cert-1", Environment = "producao" };
    private static string StateJson(string cnpj = "12.ABC.345/01DE-35") => $$"""
      {"id":"state-1","organization_id":"org-1","client_id":"client-1","certificate_id":"cert-1","cnpj":"{{cnpj}}","environment":"producao","status":"idle","last_nsu":"000000000000123","max_nsu":"000000000000456"}
      """;
    private static TemporaryEnvironment ConfigureEnvironment() => new(
        ("SUPABASE_URL", "https://unit-test.supabase.co"),
        ("SUPABASE_SERVICE_ROLE_KEY", "unit-test-key"));
    private static SupabaseDfeRepository Repository(HttpClient client) => new(new Factory(client));
    private static HttpResponseMessage Json(string value) => new(HttpStatusCode.OK) { Content = new StringContent(value, Encoding.UTF8, "application/json") };
    private sealed record Request(HttpMethod Method, Uri Uri, string Body);
    private sealed class RecordingHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> responder) : HttpMessageHandler
    {
        public List<Request> Requests { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Requests.Add(new(request.Method, request.RequestUri!, request.Content is null ? "" : await request.Content.ReadAsStringAsync(token)));
            return await responder(request);
        }
    }
    private sealed class Factory(HttpClient client) : IHttpClientFactory { public HttpClient CreateClient(string name) => client; }
}
