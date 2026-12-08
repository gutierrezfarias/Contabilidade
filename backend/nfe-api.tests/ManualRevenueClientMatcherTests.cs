using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

public sealed class ManualRevenueClientMatcherTests
{
    private static ManualRevenueClientCandidate Candidate(string cnpj, string org = "org-1", string id = "client-1") =>
        new(org, id, "Cliente", cnpj);

    [Theory]
    [InlineData("12.ABC.345/01DE-35", "12abc34501de35")]
    [InlineData("48.013.461/0001-25", "48013461000125")]
    public void Real_matcher_links_equivalent_valid_cnpj(string input, string stored)
    {
        var match = ManualRevenueClientMatcher.Match("org-1", input, [Candidate(stored)]);
        Assert.Equal("auto_linked", match.MatchStatus);
        Assert.Equal("client-1", match.ClientId);
    }

    [Theory]
    [InlineData("529.982.247-25")]
    [InlineData("identidade externa A1")]
    [InlineData("12.ABC.345/01DE-34")]
    public void Real_matcher_never_links_cpf_unknown_or_invalid_cnpj(string input) =>
        Assert.Equal("client_not_found", ManualRevenueClientMatcher.Match("org-1", input, [Candidate("12ABC34501DE35")]).MatchStatus);

    [Fact]
    public void Real_matcher_enforces_tenant_and_reports_zero_or_multiple()
    {
        Assert.Equal("client_not_found", ManualRevenueClientMatcher.Match("org-1", "12ABC34501DE35", [Candidate("12ABC34501DE35", "org-2")]).MatchStatus);
        Assert.Equal("client_not_found", ManualRevenueClientMatcher.Match("org-1", "12ABC34501DE35", []).MatchStatus);
        var multiple = ManualRevenueClientMatcher.Match("org-1", "12ABC34501DE35", [Candidate("12ABC34501DE35"), Candidate("12.ABC.345/01DE-35", id: "client-2")]);
        Assert.Equal("multiple_matches", multiple.MatchStatus);
        Assert.Null(multiple.ClientId);
    }

    [Fact]
    public void Fiscal_identity_preserves_raw_and_distinct_letters_do_not_collide()
    {
        var identity = FiscalIdentifier.Identify("12.abc.345/01de-35");
        Assert.Equal("12.abc.345/01de-35", identity.RawValue);
        Assert.Equal("12ABC34501DE35", identity.CanonicalValue);
        Assert.Equal("client_not_found", ManualRevenueClientMatcher.Match("org-1", "12ABC34501DE35", [Candidate("12ABD34501DE35")]).MatchStatus);
    }
}
