using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

public sealed class SefazDfeCnpjGateTests
{
    [Theory]
    [InlineData("12.ABC.345/01DE-35")]
    [InlineData("12.abc.345/01de-35")]
    public void Production_gate_blocks_alphanumeric_before_fake_external_call(string cnpj)
    {
        var calls = 0;
        Assert.Throws<InvalidOperationException>(() => SefazDfeDistributionService.RunAfterDistributionCnpjGate(cnpj, canonical => { calls++; return canonical; }));
        Assert.Equal(0, calls);
    }

    [Fact]
    public void Production_gate_rejects_invalid_dv_and_allows_numeric_legacy_unchanged()
    {
        var calls = 0;
        Assert.Throws<InvalidOperationException>(() => SefazDfeDistributionService.RunAfterDistributionCnpjGate("48.013.461/0001-24", canonical => { calls++; return canonical; }));
        var result = SefazDfeDistributionService.RunAfterDistributionCnpjGate("48.013.461/0001-25", canonical => { calls++; return canonical; });
        Assert.Equal(1, calls);
        Assert.Equal("48013461000125", result);
    }
}
