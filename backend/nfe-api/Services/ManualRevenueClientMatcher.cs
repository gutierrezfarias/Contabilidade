namespace ContHub.NfeApi.Services;

public sealed record ManualRevenueClientCandidate(string OrganizationId, string ClientId, string CompanyName, string Cnpj);
public sealed record ManualRevenueClientMatch(string? ClientId, string ClientName, string MatchStatus);

public static class ManualRevenueClientMatcher
{
    public static ManualRevenueClientMatch Match(
        string organizationId,
        string taxId,
        IEnumerable<ManualRevenueClientCandidate> clients)
    {
        var identity = FiscalIdentifier.Identify(taxId);
        if (!identity.IsValid || identity.IdentifierType != FiscalIdentifierType.Cnpj || identity.CanonicalValue is null)
            return new(null, "", "client_not_found");

        var matches = clients.Where(client =>
        {
            if (!string.Equals(client.OrganizationId, organizationId, StringComparison.Ordinal)) return false;
            var candidate = FiscalIdentifier.Identify(client.Cnpj);
            return candidate.IsValid && candidate.IdentifierType == FiscalIdentifierType.Cnpj
                && candidate.CanonicalValue == identity.CanonicalValue;
        }).ToList();

        return matches.Count switch
        {
            1 => new(matches[0].ClientId, matches[0].CompanyName, "auto_linked"),
            > 1 => new(null, "", "multiple_matches"),
            _ => new(null, "", "client_not_found")
        };
    }
}
