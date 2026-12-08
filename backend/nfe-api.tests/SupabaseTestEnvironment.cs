using Xunit;

namespace ContHub.NfeApi.Tests;

[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class SupabaseEnvironmentCollection : ICollectionFixture<SupabaseEnvironmentFixture>
{
    public const string Name = "Supabase test environment";
}

public sealed class SupabaseEnvironmentFixture;

internal sealed class TemporaryEnvironment : IDisposable
{
    private readonly Dictionary<string, string?> _previous = new(StringComparer.Ordinal);

    public TemporaryEnvironment(params (string Name, string? Value)[] values)
    {
        foreach (var (name, value) in values)
        {
            _previous[name] = Environment.GetEnvironmentVariable(name);
            Environment.SetEnvironmentVariable(name, value);
        }
    }

    public void Dispose()
    {
        foreach (var (name, value) in _previous)
            Environment.SetEnvironmentVariable(name, value);
    }
}
