using System.Net;
using System.Text;
using ContHub.NfeApi.Models;
using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

[Collection(SupabaseEnvironmentCollection.Name)]
public sealed class SupabaseDfeRepositoryLockTests
{
    [Fact]
    public void Sync_scope_and_lock_identity_include_tenant_client_certificate_and_environment_not_cnpj()
    {
        var state = State();
        var scope = SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-1", "cert-1", "producao");
        Assert.Contains("organization_id=eq.org-1", scope);
        Assert.Contains("client_id=eq.client-1", scope);
        Assert.Contains("certificate_id=eq.cert-1", scope);
        Assert.Contains("environment=eq.producao", scope);
        Assert.DoesNotContain("cnpj", scope, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(
            SupabaseDfeRepository.BuildLockIdentity(state),
            SupabaseDfeRepository.BuildLockIdentity(state with { Cnpj = "12ABC34501DE35" }));
        Assert.NotEqual(
            SupabaseDfeRepository.BuildLockIdentity(state),
            SupabaseDfeRepository.BuildLockIdentity(state with { OrganizationId = "org-2" }));
        Assert.NotEqual(
            SupabaseDfeRepository.BuildLockIdentity(state),
            SupabaseDfeRepository.BuildLockIdentity(state with { ClientId = "client-2" }));
    }

    [Fact]
    public async Task AcquireLockAsync_blocks_when_state_is_in_cooldown_without_calling_sefaz()
    {
        using var environment = ConfigureSupabaseEnv();
        using var handler = new RecordingHandler(_ => Task.FromResult(Json("[]")));
        using var client = new HttpClient(handler);
        var repository = Repository(client);
        var state = State() with
        {
            LastStatusCode = "656",
            NextAllowedSyncAt = DateTimeOffset.UtcNow.AddMinutes(30)
        };

        var error = await Assert.ThrowsAsync<DfeSyncCooldownException>(() =>
            repository.AcquireLockAsync(state, "lock-1", CancellationToken.None));

        Assert.Equal("DFE_SYNC_COOLDOWN", error.Code);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task AcquireLockAsync_blocks_other_running_sync_for_same_logical_scope()
    {
        using var environment = ConfigureSupabaseEnv();
        var expectedScope = SupabaseDfeRepository.BuildSyncScopeFilter("org-1", "client-1", "cert-1", "producao");
        var handler = new RecordingHandler(request =>
        {
            if (request.Method == HttpMethod.Get)
            {
                Assert.Contains(expectedScope, request.RequestUri!.Query);
                return Task.FromResult(Json($"[{StateJson("state-2")}]"));
            }

            return Task.FromResult(Empty(HttpStatusCode.NoContent));
        });
        using (handler)
        using (var client = new HttpClient(handler))
        {
            var repository = Repository(client);

            var error = await Assert.ThrowsAsync<DfeSyncAlreadyRunningException>(() =>
                repository.AcquireLockAsync(State(), "lock-1", CancellationToken.None));

            Assert.Equal("DFE_SYNC_ALREADY_RUNNING", error.Code);
            Assert.DoesNotContain(handler.Requests, item => item.Method == HttpMethod.Patch);
        }
    }

    [Fact]
    public async Task AcquireLockAsync_sets_running_when_no_cooldown_or_active_lock_exists()
    {
        using var environment = ConfigureSupabaseEnv();
        using var handler = new RecordingHandler(request =>
        {
            if (request.Method == HttpMethod.Get)
            {
                return Task.FromResult(Json("[]"));
            }

            return Task.FromResult(Empty(HttpStatusCode.NoContent));
        });
        using var client = new HttpClient(handler);
        var repository = Repository(client);

        await repository.AcquireLockAsync(State(), "lock-1", CancellationToken.None);

        var patch = Assert.Single(handler.Requests, item => item.Method == HttpMethod.Patch);
        Assert.Equal("?id=eq.state-1&select=*", patch.Uri.Query);
        Assert.Contains("\"lock_token\":\"lock-1\"", patch.Body);
        Assert.Contains("\"status\":\"running\"", patch.Body);
        Assert.Contains("\"locked_at\":", patch.Body);
    }

    [Fact]
    public async Task AcquireLockAsync_recovers_expired_lock_with_same_logical_scope()
    {
        using var environment = ConfigureSupabaseEnv();
        using var handler = new RecordingHandler(request => request.Method == HttpMethod.Get
            ? Task.FromResult(Json("[]")) : Task.FromResult(Empty(HttpStatusCode.NoContent)));
        using var client = new HttpClient(handler);
        await Repository(client).AcquireLockAsync(State() with
        {
            Status = "running", LockedAt = DateTimeOffset.UtcNow.Subtract(DfeSyncPolicy.RunningLockTtl).AddMinutes(-1)
        }, "lock-new", CancellationToken.None);
        Assert.Contains(handler.Requests, item => item.Method == HttpMethod.Patch);
    }

    [Theory]
    [InlineData("org-2", "client-1", "cert-1", "producao")]
    [InlineData("org-1", "client-2", "cert-1", "producao")]
    [InlineData("org-1", "client-1", "cert-2", "producao")]
    [InlineData("org-1", "client-1", "cert-1", "homologacao")]
    public async Task AcquireLockAsync_keeps_different_logical_scopes_independent(
        string organizationId, string clientId, string certificateId, string environmentName)
    {
        using var environment = ConfigureSupabaseEnv();
        var expectedScope = SupabaseDfeRepository.BuildSyncScopeFilter(organizationId, clientId, certificateId, environmentName);
        using var handler = new RecordingHandler(request =>
        {
            if (request.Method == HttpMethod.Get)
            {
                Assert.Contains(expectedScope, request.RequestUri!.Query);
                return Task.FromResult(Json("[]"));
            }
            return Task.FromResult(Empty(HttpStatusCode.NoContent));
        });
        using var client = new HttpClient(handler);
        var state = State() with
        {
            OrganizationId = organizationId,
            ClientId = clientId,
            CertificateId = certificateId,
            Environment = environmentName
        };

        await Repository(client).AcquireLockAsync(state, "tenant-lock", CancellationToken.None);

        var patch = Assert.Single(handler.Requests, item => item.Method == HttpMethod.Patch);
        Assert.Equal("?id=eq.state-1&select=*", patch.Uri.Query);
        Assert.Contains("\"lock_token\":\"tenant-lock\"", patch.Body);
    }

    [Fact]
    public async Task ReleaseLockAsync_uses_state_id_and_clears_lock_with_real_payload()
    {
        using var environment = ConfigureSupabaseEnv();
        using var handler = new RecordingHandler(_ => Task.FromResult(Empty(HttpStatusCode.NoContent)));
        using var client = new HttpClient(handler);

        await Repository(client).ReleaseLockAsync(
            "state-org-a", "success", "138", "Documentos localizados",
            "000000000000123", "000000000000456", null, 0, CancellationToken.None);

        var patch = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Patch, patch.Method);
        Assert.Equal("?id=eq.state-org-a&select=*", patch.Uri.Query);
        Assert.DoesNotContain("cnpj", patch.Uri.Query, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("organization_id", patch.Uri.Query, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("\"lock_token\":\"\"", patch.Body);
        using var payload = System.Text.Json.JsonDocument.Parse(patch.Body);
        Assert.False(payload.RootElement.TryGetProperty("locked_at", out _));
        Assert.Contains("\"status\":\"success\"", patch.Body);
        Assert.Contains("\"last_nsu\":\"000000000000123\"", patch.Body);
        Assert.Contains("\"max_nsu\":\"000000000000456\"", patch.Body);
        Assert.Contains("\"last_status_code\":\"138\"", patch.Body);
    }

    [Fact]
    public async Task ReleaseLockAsync_propagates_transport_error_and_restores_environment()
    {
        var previousUrl = Environment.GetEnvironmentVariable("SUPABASE_URL");
        var previousKey = Environment.GetEnvironmentVariable("SUPABASE_SERVICE_ROLE_KEY");
        try
        {
            using (ConfigureSupabaseEnv())
            using (var handler = new RecordingHandler(_ => Task.FromResult(Json("{\"message\":\"falha local\"}", HttpStatusCode.InternalServerError))))
            using (var client = new HttpClient(handler))
            {
                await Assert.ThrowsAsync<InvalidOperationException>(() => Repository(client).ReleaseLockAsync(
                    "state-error", "error", "", "falha", "1", "2", null, 1, CancellationToken.None));
                Assert.Single(handler.Requests);
            }
        }
        finally
        {
            Assert.Equal(previousUrl, Environment.GetEnvironmentVariable("SUPABASE_URL"));
            Assert.Equal(previousKey, Environment.GetEnvironmentVariable("SUPABASE_SERVICE_ROLE_KEY"));
        }
    }

    private static DfeSyncState State() => new()
    {
        CertificateId = "cert-1",
        ClientId = "client-1",
        Cnpj = "48013461000125",
        Environment = "producao",
        Id = "state-1",
        LastNsu = "000000000001219",
        MaxNsu = "000000000001500",
        OrganizationId = "org-1",
        Status = "idle"
    };

    private static string StateJson(string id) =>
        $$"""
        {
          "id":"{{id}}",
          "organization_id":"org-1",
          "client_id":"client-1",
          "certificate_id":"cert-1",
          "cnpj":"48013461000125",
          "environment":"producao",
          "last_nsu":"000000000001219",
          "max_nsu":"000000000001500",
          "status":"running",
          "locked_at":"{{DateTimeOffset.UtcNow:O}}"
        }
        """;

    private static SupabaseDfeRepository Repository(HttpClient client) =>
        new(new StaticHttpClientFactory(client));

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static HttpResponseMessage Empty(HttpStatusCode status) => new(status);

    private static TemporaryEnvironment ConfigureSupabaseEnv()
    {
        return new(
            ("SUPABASE_URL", "https://unit-test.supabase.co"),
            ("SUPABASE_SERVICE_ROLE_KEY", "unit-test-service-key"));
    }

    private sealed record CapturedRequest(HttpMethod Method, Uri Uri, string Body);

    private sealed class RecordingHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> responder)
        : HttpMessageHandler
    {
        public List<CapturedRequest> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Requests.Add(new CapturedRequest(request.Method, request.RequestUri!,
                request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return await responder(request);
        }
    }

    private sealed class StaticHttpClientFactory(HttpClient client) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => client;
    }
}
