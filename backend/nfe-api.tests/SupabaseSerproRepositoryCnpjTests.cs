using System.Net;
using System.Text;
using System.Text.Json;
using ContHub.NfeApi.Models;
using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

[Collection(SupabaseEnvironmentCollection.Name)]
public sealed class SupabaseSerproRepositoryCnpjTests
{
    [Theory]
    [InlineData("12.abc.345/01de-35", "12ABC34501DE35")]
    [InlineData("48.013.461/0001-25", "48013461000125")]
    public async Task Real_repository_sends_canonical_contract_with_tenant_and_environment(string input, string expected)
    {
        using var environment = ConfigureEnvironment();
        using var handler = Handler();
        using var client = new HttpClient(handler);
        var repository = Repository(client);
        await repository.UpsertDirectCredentialAsync(
            new("org-1", input, "key", "", "vault://secret", "homologacao", "active", null),
            "user-1", CancellationToken.None);

        var request = Assert.Single(handler.Requests, r => r.Path.Contains("serpro_organization_credentials"));
        using var json = JsonDocument.Parse(request.Body);
        Assert.Equal(expected, json.RootElement.GetProperty("contract_cnpj").GetString());
        Assert.Equal("org-1", json.RootElement.GetProperty("organization_id").GetString());
        Assert.Equal("homologacao", json.RootElement.GetProperty("environment").GetString());
        Assert.Contains("on_conflict=organization_id,environment", request.Query);
    }

    [Fact]
    public async Task Real_repository_rejects_invalid_contract_before_transport()
    {
        using var environment = ConfigureEnvironment();
        using var handler = Handler();
        using var client = new HttpClient(handler);
        var repository = Repository(client);
        await Assert.ThrowsAsync<InvalidOperationException>(() => repository.UpsertDirectCredentialAsync(
            new("org-1", "12.ABC.345/01DE-34", "key", "", "vault://secret", "homologacao", "active", null),
            "user-1", CancellationToken.None));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Real_repository_preserves_raw_tax_id_client_and_tenant()
    {
        using var environment = ConfigureEnvironment();
        using var handler = Handler();
        using var client = new HttpClient(handler);
        var repository = Repository(client);
        var item = new ManualRevenueImportConfirmItem(
            "doc.pdf", "application/pdf", "", "hash", "client-1", "12.abc.345/01de-35",
            "Cliente", "darf", "DARF", "07/2026", "07/2026", null, null, 10m,
            "", "", "", "Ativo", null, false);
        await repository.InsertManualRevenueDocumentAsync(
            "org-1", "client-1", "batch-1", item, "doc.pdf", 10, "org-1/client-1/doc.pdf", "user-1", CancellationToken.None);

        var request = Assert.Single(handler.Requests, r => r.Path.EndsWith("/serpro_documents"));
        using var json = JsonDocument.Parse(request.Body);
        Assert.Equal("12.abc.345/01de-35", json.RootElement.GetProperty("tax_id").GetString());
        Assert.Equal("org-1", json.RootElement.GetProperty("organization_id").GetString());
        Assert.Equal("client-1", json.RootElement.GetProperty("client_id").GetString());
    }

    [Fact]
    public async Task Real_repository_keeps_two_organizations_requests_fully_segregated()
    {
        using var environment = ConfigureEnvironment();
        using var handler = Handler();
        using var client = new HttpClient(handler);
        var repository = Repository(client);

        await repository.UpsertDirectCredentialAsync(new("org-a", "12.abc.345/01de-35", "key-a", "", "vault://a", "homologacao", "active", null), "user-a", CancellationToken.None);
        await repository.UpsertDirectCredentialAsync(new("org-b", "48.013.461/0001-25", "key-b", "", "vault://b", "producao", "active", null), "user-b", CancellationToken.None);
        await repository.GetDirectCredentialStatusAsync("org-a", "homologacao", CancellationToken.None);
        await repository.GetDirectCredentialStatusAsync("org-b", "producao", CancellationToken.None);
        await repository.InsertManualRevenueDocumentAsync("org-a", "client-a", "batch-a", Item("client-a", "tax-A-raw"), "a.pdf", 10, "org-a/a.pdf", "user-a", CancellationToken.None);
        await repository.InsertManualRevenueDocumentAsync("org-b", "client-b", "batch-b", Item("client-b", "tax-B-raw"), "b.pdf", 20, "org-b/b.pdf", "user-b", CancellationToken.None);

        var credentials = handler.Requests.Where(r => r.Path.EndsWith("/serpro_organization_credentials") && r.Body.Length > 0).ToList();
        Assert.Equal(2, credentials.Count);
        AssertCredential(credentials[0], "org-a", "homologacao", "12ABC34501DE35");
        AssertCredential(credentials[1], "org-b", "producao", "48013461000125");

        var reads = handler.Requests.Where(r => r.Path.EndsWith("/serpro_organization_credentials") && r.Body.Length == 0).ToList();
        Assert.Equal(2, reads.Count);
        Assert.Contains("organization_id=eq.org-a", reads[0].Query);
        Assert.DoesNotContain("org-b", reads[0].Query);
        Assert.Contains("environment=eq.homologacao", reads[0].Query);
        Assert.Contains("organization_id=eq.org-b", reads[1].Query);
        Assert.DoesNotContain("org-a", reads[1].Query);
        Assert.Contains("environment=eq.producao", reads[1].Query);

        var documents = handler.Requests.Where(r => r.Path.EndsWith("/serpro_documents")).ToList();
        Assert.Equal(2, documents.Count);
        AssertDocument(documents[0], "org-a", "client-a", "tax-A-raw");
        AssertDocument(documents[1], "org-b", "client-b", "tax-B-raw");
        Assert.Equal(8, handler.Requests.Count); // 2 credentials + 2 audits + 2 reads + 2 documents.
    }

    private static ManualRevenueImportConfirmItem Item(string clientId, string taxId) => new(
        $"{clientId}.pdf", "application/pdf", "", $"hash-{clientId}", clientId, taxId,
        "Cliente", "darf", "DARF", "07/2026", "07/2026", null, null, 10m,
        "", "", "", "Ativo", null, false);

    private static void AssertCredential(Captured request, string organizationId, string environmentName, string cnpj)
    {
        using var json = JsonDocument.Parse(request.Body);
        Assert.Equal(organizationId, json.RootElement.GetProperty("organization_id").GetString());
        Assert.Equal(environmentName, json.RootElement.GetProperty("environment").GetString());
        Assert.Equal(cnpj, json.RootElement.GetProperty("contract_cnpj").GetString());
        Assert.Contains("on_conflict=organization_id,environment", request.Query);
    }

    private static void AssertDocument(Captured request, string organizationId, string clientId, string taxId)
    {
        using var json = JsonDocument.Parse(request.Body);
        Assert.Equal(organizationId, json.RootElement.GetProperty("organization_id").GetString());
        Assert.Equal(clientId, json.RootElement.GetProperty("client_id").GetString());
        Assert.Equal(taxId, json.RootElement.GetProperty("tax_id").GetString());
        Assert.DoesNotContain(organizationId == "org-a" ? "org-b" : "org-a", request.Body);
    }

    private static RecordingHandler Handler() => new(request =>
    {
        var path = request.RequestUri!.AbsolutePath;
        var body = path.EndsWith("/serpro_organization_credentials")
            ? "[{\"id\":\"cred-1\",\"organization_id\":\"org-1\",\"environment\":\"homologacao\",\"status\":\"active\",\"contract_cnpj\":\"12ABC34501DE35\"}]"
            : path.EndsWith("/serpro_documents") ? "[{\"id\":\"doc-1\"}]" : "[]";
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
    });

    private static TemporaryEnvironment ConfigureEnvironment() => new(
        ("SUPABASE_URL", "https://unit-test.supabase.co"),
        ("SUPABASE_SERVICE_ROLE_KEY", "unit-test-key"));
    private static SupabaseSerproRepository Repository(HttpClient client) => new(new Factory(client));

    private sealed record Captured(string Path, string Query, string Body);
    private sealed class RecordingHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> responder) : HttpMessageHandler
    {
        public List<Captured> Requests { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Requests.Add(new(request.RequestUri!.AbsolutePath, request.RequestUri.Query,
                request.Content is null ? "" : await request.Content.ReadAsStringAsync(token)));
            return await responder(request);
        }
    }
    private sealed class Factory(HttpClient client) : IHttpClientFactory { public HttpClient CreateClient(string name) => client; }
}
