using System.Net;
using System.Text;
using System.Text.Json;
using ContHub.NfeApi.Models;
using ContHub.NfeApi.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace ContHub.NfeApi.Tests;

public sealed class RevenueFederalPlanExperienceTests
{
    [Fact]
    public void Migration_creates_plan_and_local_agent_structures_with_rls()
    {
        var sql = Normalize(ReadFile("supabase", "migrations", "20260629_revenue_federal_plan_experience.sql"));

        Assert.Contains("create table if not exists public.serpro_contract_plans", sql);
        Assert.Contains("create table if not exists public.serpro_local_agents", sql);
        Assert.Contains("alter table public.serpro_contract_plans enable row level security", sql);
        Assert.Contains("alter table public.serpro_local_agents enable row level security", sql);
        Assert.Contains("public.serpro_can_access_org(organization_id)", sql);
        Assert.Contains("revoke all privileges on table public.serpro_local_agents from anon", sql);
        Assert.Contains("grant select on table public.serpro_local_agents to authenticated", sql);
    }

    [Fact]
    public void Migration_seeds_configurable_plans_and_preserves_manual_import()
    {
        var sql = Normalize(ReadFile("supabase", "migrations", "20260629_revenue_federal_plan_experience.sql"));

        Assert.Contains("cont_hub_full", sql);
        Assert.Contains("cont_hub_local_agent", sql);
        Assert.Contains("serpro_direct", sql);
        Assert.Contains("manual_free", sql);
        Assert.Contains("on conflict (code) do nothing", sql);
    }

    [Fact]
    public void Pairing_key_is_hashed_and_not_persisted_as_plain_text()
    {
        var repository = ReadFile("backend", "nfe-api", "Services", "SupabaseSerproRepository.cs");
        var sql = Normalize(ReadFile("supabase", "migrations", "20260629_revenue_federal_plan_experience.sql"));

        Assert.Contains("SerproSecretProtector.Fingerprint(pairingKey", repository);
        Assert.Contains("pairing_key_hash", sql);
        Assert.DoesNotContain("pairing_key_plain", sql);
        Assert.DoesNotContain("pairing_key_value", sql);
    }

    [Fact]
    public void Frontend_has_six_guided_tabs_and_keeps_manual_import_security_flow()
    {
        var tabs = ReadFile("src", "components", "revenue-federal", "ReceitaFederalTabs.tsx");
        var manual = ReadFile("src", "components", "revenue-federal", "ManualImportPanel.tsx");

        Assert.Contains("Plano e contrato", tabs);
        Assert.Contains("Credenciais e acesso", tabs);
        Assert.Contains("Servicos", tabs);
        Assert.Contains("Importacao manual", tabs);
        Assert.Contains("Autorizacoes", tabs);
        Assert.Contains("Consumo e auditoria", tabs);
        Assert.Contains("previewManualRevenueImport", manual);
        Assert.Contains("confirmManualRevenueImport", manual);
    }

    [Fact]
    public void Frontend_does_not_use_typescript_suppression_or_any_in_new_module()
    {
        var files = Directory.GetFiles(
            FindDirectory("src", "components", "revenue-federal"),
            "*.tsx",
            SearchOption.TopDirectoryOnly);

        foreach (var file in files)
        {
            var content = File.ReadAllText(file);
            Assert.DoesNotContain("@ts-ignore", content);
            Assert.DoesNotContain("@ts-nocheck", content);
            Assert.DoesNotContain(": any", content);
        }
    }

    [Fact]
    public void Admin_load_is_resilient_and_price_card_counts_commercial_plans()
    {
        var admin = ReadFile("src", "pages", "admin", "AdminSerpro.tsx");

        Assert.Contains("Promise.allSettled", admin);
        Assert.Contains("plans: plans.length", admin);
        Assert.Contains("value={String(totals.plans)}", admin);
        Assert.DoesNotContain("priceRows: pricing.length", admin);
    }

    [Fact]
    public void Plan_mapping_uses_real_supabase_column_names()
    {
        var service = ReadFile("src", "services", "serproService.ts");
        var repository = ReadFile("backend", "nfe-api", "Services", "SupabaseSerproRepository.cs");

        Assert.Contains("commercial_name", service);
        Assert.Contains("monthly_price", service);
        Assert.Contains("row.active", service);
        Assert.Contains("Get(row, \"commercial_name\")", repository);
        Assert.Contains("GetDecimal(row, \"monthly_price\")", repository);
        Assert.Contains("GetBool(row, \"active\", true)", repository);
        Assert.DoesNotContain("monthly_price_cents", service);
        Assert.DoesNotContain("monthly_price_cents", repository);
    }

    [Fact]
    public void Contract_save_is_upsert_and_empty_secret_does_not_replace_fingerprint()
    {
        var repository = ReadFile("backend", "nfe-api", "Services", "SupabaseSerproRepository.cs");

        Assert.Contains("serpro_platform_contracts?on_conflict=id", repository);
        Assert.Contains("if (!string.IsNullOrWhiteSpace(input.ConsumerSecret))", repository);
        Assert.Contains("existingCredential.ValueKind == JsonValueKind.Undefined", repository);
        Assert.DoesNotContain("consumer_secret_fingerprint = SerproSecretProtector.Fingerprint(input.ConsumerSecret ??", repository);
    }

    [Fact]
    public void Admin_serpro_uses_tabs_compact_plan_editing_and_section_empty_states()
    {
        var admin = ReadFile("src", "pages", "admin", "AdminSerpro.tsx");
        var plans = ReadFile("src", "components", "admin", "AdminSerproPlansPanel.tsx");

        Assert.Contains("Visao geral", admin);
        Assert.Contains("Contrato global CONT HUB", admin);
        Assert.Contains("Catalogo de servicos", admin);
        Assert.Contains("Escritorios habilitados", admin);
        Assert.Contains("Consumo, custos e auditoria", admin);
        Assert.Contains("Nenhum servico cadastrado ainda.", admin);
        Assert.Contains("Nenhum escritorio habilitado ainda.", admin);
        Assert.Contains("editingCode", plans);
        Assert.Contains("editingCode === plan.code", plans);
        Assert.Contains("Precos e margem", plans);
        Assert.Contains("Nenhum plano comercial carregado.", plans);
        Assert.DoesNotContain("Algumas secoes nao puderam ser carregadas", admin);
    }

    [Fact]
    public void Admin_activity_endpoint_is_admin_only_and_does_not_select_secrets()
    {
        var program = ReadFile("backend", "nfe-api", "Program.cs");
        var repository = ReadFile("backend", "nfe-api", "Services", "SupabaseSerproRepository.cs");

        Assert.Contains("/api/admin/serpro/activity", program);
        Assert.Contains("EnsurePlatformAdminAsync", program);
        Assert.Contains("ListAdminRequestsAsync", repository);
        Assert.Contains("ListAdminUsageAsync", repository);
        Assert.Contains("ListAdminAuditLogsAsync", repository);
        Assert.DoesNotContain("consumer_secret_fingerprint&", repository);
    }

    [Theory]
    [InlineData("homologacao")]
    [InlineData("producao")]
    public async Task Managed_credential_lookup_is_scoped_to_the_requested_environment(string environment)
    {
        ConfigureSupabaseEnv();
        var handler = new RecordingHandler(_ => Json("""
            [{
              "environment":"producao",
              "status":"active",
              "consumer_key":"raw-consumer-key",
              "consumer_secret_configured":true,
              "consumer_secret_reference":"vault://sensitive-reference",
              "consumer_secret_fingerprint":"sensitive-fingerprint",
              "certificate_id":"00000000-0000-0000-0000-000000000001",
              "last_test_status":"ready",
              "last_test_message":"ok"
            }]
            """));
        var repository = Repository(handler);

        var status = await repository.GetManagedCredentialStatusAsync(environment, CancellationToken.None);

        var request = Assert.Single(handler.Requests);
        Assert.Contains("contract_id=eq.00000000-0000-0000-0000-00000000f001", request.Uri.Query);
        Assert.Contains($"environment=eq.{environment}", request.Uri.Query);
        Assert.DoesNotContain("order=updated_at", request.Uri.Query);
        Assert.Equal(environment, status.Environment);
        Assert.True(status.ConsumerKeyConfigured);
        Assert.True(status.ConsumerSecretConfigured);
        Assert.True(status.CertificateConfigured);
        Assert.Equal("", status.ConsumerSecretReference);
        Assert.Equal("", status.ConsumerKeyMasked);

        var serialized = JsonSerializer.Serialize(status);
        Assert.DoesNotContain("raw-consumer-key", serialized);
        Assert.DoesNotContain("vault://sensitive-reference", serialized);
        Assert.DoesNotContain("sensitive-fingerprint", serialized);
    }

    [Fact]
    public async Task Blank_sensitive_contract_fields_preserve_existing_credential_values_in_selected_environment()
    {
        ConfigureSupabaseEnv();
        var handler = new RecordingHandler(request =>
        {
            if (request.Method == HttpMethod.Post && request.RequestUri!.AbsolutePath.EndsWith("/serpro_platform_contracts"))
            {
                return Json("[{\"id\":\"00000000-0000-0000-0000-00000000f001\"}]");
            }

            if (request.Method == HttpMethod.Get && request.RequestUri!.AbsolutePath.EndsWith("/serpro_platform_credentials"))
            {
                return Json("[{\"id\":\"credential-1\",\"consumer_secret_configured\":true}]");
            }

            if (request.Method == HttpMethod.Patch && request.RequestUri!.AbsolutePath.EndsWith("/serpro_platform_credentials"))
            {
                return Json("[{\"id\":\"credential-1\"}]");
            }

            if (request.Method == HttpMethod.Post && request.RequestUri!.AbsolutePath.EndsWith("/serpro_audit_logs"))
            {
                return Json("[]");
            }

            return Json("{\"message\":\"Unexpected request\"}", HttpStatusCode.BadRequest);
        });
        var repository = Repository(handler);

        await repository.UpsertPlatformContractAsync(
            new SerproContractInput(
                "Contrato CONT HUB",
                "12.345.678/0001-90",
                "producao",
                "active",
                true,
                "",
                "",
                "",
                "",
                null),
            "00000000-0000-0000-0000-000000000010",
            CancellationToken.None);

        var credentialRead = Assert.Single(handler.Requests.Where(request =>
            request.Method == HttpMethod.Get
            && request.Uri.AbsolutePath.EndsWith("/serpro_platform_credentials")));
        var credentialWrite = Assert.Single(handler.Requests.Where(request =>
            request.Method == HttpMethod.Patch
            && request.Uri.AbsolutePath.EndsWith("/serpro_platform_credentials")));
        Assert.Contains("environment=eq.producao", credentialRead.Uri.Query);
        Assert.Contains("environment=eq.producao", credentialWrite.Uri.Query);
        Assert.DoesNotContain("consumer_key", credentialWrite.Body);
        Assert.DoesNotContain("consumer_secret_reference", credentialWrite.Body);
        Assert.DoesNotContain("consumer_secret_fingerprint", credentialWrite.Body);
        Assert.DoesNotContain("certificate_id", credentialWrite.Body);
        Assert.Contains("\"status\":\"active\"", credentialWrite.Body);
    }

    [Fact]
    public void Frontend_fallbacks_are_gated_and_never_select_sensitive_credential_values()
    {
        var service = ReadFile("src", "services", "serproService.ts");
        var admin = ReadFile("src", "pages", "admin", "AdminSerpro.tsx");

        Assert.Contains("this.status === null || this.status === 404 || this.status >= 500", service);
        Assert.Contains("if (!shouldUseAdminSerproFallback(backendError)) throw backendError", service);
        Assert.DoesNotContain("select('environment, status, consumer_key", service);
        Assert.DoesNotContain("consumer_secret_reference, certificate_id", service);
        Assert.Contains("select('id', { count: 'exact', head: true })", service);
        Assert.Contains("hasContent={activity.requests.length > 0 || activity.auditLogs.length > 0}", admin);
    }

    private static SupabaseSerproRepository Repository(RecordingHandler handler) =>
        new(
            new StaticHttpClientFactory(new HttpClient(handler)),
            NullLogger<SupabaseSerproRepository>.Instance);

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static void ConfigureSupabaseEnv()
    {
        Environment.SetEnvironmentVariable("SUPABASE_URL", "https://unit-test.supabase.co");
        Environment.SetEnvironmentVariable("SUPABASE_SERVICE_ROLE_KEY", "unit-test-service-key");
    }

    private sealed record CapturedRequest(HttpMethod Method, Uri Uri, string Body);

    private sealed class RecordingHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        public List<CapturedRequest> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            var body = request.Content is null
                ? ""
                : await request.Content.ReadAsStringAsync(cancellationToken);
            Requests.Add(new CapturedRequest(request.Method, request.RequestUri!, body));
            return responder(request);
        }
    }

    private sealed class StaticHttpClientFactory(HttpClient client) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => client;
    }

    private static string Normalize(string value) => value.Replace("\r", "").ToLowerInvariant();

    private static string ReadFile(params string[] segments) => File.ReadAllText(FindFile(segments));

    private static string FindDirectory(params string[] segments)
    {
        var path = FindPath(segments);
        if (!Directory.Exists(path)) throw new DirectoryNotFoundException(path);
        return path;
    }

    private static string FindFile(params string[] segments)
    {
        var path = FindPath(segments);
        if (!File.Exists(path)) throw new FileNotFoundException(path);
        return path;
    }

    private static string FindPath(params string[] segments)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine(new[] { directory.FullName }.Concat(segments).ToArray());
            if (File.Exists(candidate) || Directory.Exists(candidate)) return candidate;
            directory = directory.Parent;
        }

        throw new FileNotFoundException(Path.Combine(segments));
    }
}
