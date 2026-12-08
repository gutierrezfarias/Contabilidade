using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

public sealed class FiscalIdentifierTests
{
    [Theory]
    [InlineData("12.ABC.345/01DE-35", "12ABC34501DE35")]
    [InlineData("12.abc.345/01de-35", "12ABC34501DE35")]
    [InlineData(" 12 ABC 345 01DE 35 ", "12ABC34501DE35")]
    [InlineData("48.013.461/0001-25", "48013461000125")]
    public void NormalizeCnpj_preserves_letters_and_legacy_numbers(string input, string expected) =>
        Assert.Equal(expected, FiscalIdentifier.NormalizeCnpj(input));

    [Theory]
    [InlineData("12.ABC.345/01DE-35")]
    [InlineData("12ABC34501DE35")]
    [InlineData("48.013.461/0001-25")]
    public void IsValidCnpj_accepts_official_and_legacy_examples(string input) =>
        Assert.True(FiscalIdentifier.IsValidCnpj(input));

    [Theory]
    [InlineData("12.ABC.345/01DE-34")]
    [InlineData("12.ABC.345/01DE-AA")]
    [InlineData("12.ABC.345/01D@-35")]
    [InlineData("12.ABC.345/01D-35")]
    public void IsValidCnpj_rejects_invalid_values(string input) =>
        Assert.False(FiscalIdentifier.IsValidCnpj(input));

    [Fact]
    public void FormatCnpj_keeps_alphanumeric_characters() =>
        Assert.Equal("12.ABC.345/01DE-35", FiscalIdentifier.FormatCnpj("12abc34501de35"));

    [Theory]
    [InlineData("529.982.247-25", true)]
    [InlineData("529.982.247-24", false)]
    [InlineData("12.ABC.345/01DE-35", false)]
    public void Cpf_validation_remains_independent(string input, bool expected) =>
        Assert.Equal(expected, FiscalIdentifier.IsValidCpf(input));

    [Fact]
    public void DetectType_does_not_confuse_cnpj_and_cpf()
    {
        Assert.Equal(FiscalIdentifierType.Cnpj, FiscalIdentifier.DetectType("12.ABC.345/01DE-35"));
        Assert.Equal(FiscalIdentifierType.Cpf, FiscalIdentifier.DetectType("529.982.247-25"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("00000000000000")]
    [InlineData("11111111111111")]
    [InlineData("12ABC34501DE34")]
    [InlineData("12ABC34501DE3")]
    [InlineData("12ABC34501DE355")]
    [InlineData("12ÁBC34501DE35")]
    public void Domain_contract_rejects_empty_repeated_invalid_size_and_unicode(string value) =>
        Assert.False(FiscalIdentifier.IsValidCnpj(value));

    [Fact]
    public void Null_has_explicit_domain_contract()
    {
        Assert.Throws<FormatException>(() => FiscalIdentifier.NormalizeCnpj(null!));
        Assert.False(FiscalIdentifier.IsValidCnpj(null!));
    }

    [Fact]
    public void Strict_formatter_does_not_truncate_or_format_invalid_values()
    {
        Assert.Throws<FormatException>(() => FiscalIdentifier.FormatCnpj("12ABC34501DE355"));
        Assert.Throws<FormatException>(() => FiscalIdentifier.FormatCnpj("12ABC34501DE34"));
        Assert.Equal("", FiscalIdentifier.FormatCnpj(""));
    }

    [Fact]
    public void Equality_is_canonical_representation_not_dv_validation()
    {
        Assert.True(FiscalIdentifier.EqualsCanonical("12.ABC.345/01DE-35", "12abc34501de35"));
        Assert.True(FiscalIdentifier.IsNumericCnpj("12345678901234"));
        Assert.False(FiscalIdentifier.IsValidCnpj("12345678901234"));
    }

    [Theory]
    [InlineData("00000000000604")]
    [InlineData("00000000001406")]
    [InlineData("00000000001830")]
    [InlineData("00000000001910")]
    public void Validates_leading_zero_fixtures_covering_zero_digits_and_remainders(string value) =>
        Assert.True(FiscalIdentifier.IsValidCnpj(value));

    [Fact]
    public void Normalization_accepts_tabs_newlines_and_repeated_visual_punctuation()
    {
        Assert.Equal("48013461000125", FiscalIdentifier.NormalizeCnpj("\t48..013/461--0001 25\n"));
    }

    [Theory]
    [InlineData("12.abc.345/01de-35", FiscalIdentifierType.Cnpj, true, "12ABC34501DE35")]
    [InlineData("48.013.461/0001-25", FiscalIdentifierType.Cnpj, true, "48013461000125")]
    [InlineData("12.ABC.345/01DE-34", FiscalIdentifierType.Cnpj, false, null)]
    [InlineData("529.982.247-25", FiscalIdentifierType.Cpf, true, "52998224725")]
    [InlineData("ABC-externo", FiscalIdentifierType.Unknown, false, null)]
    public void Identify_preserves_raw_and_classifies_without_digit_stripping(
        string raw, FiscalIdentifierType type, bool valid, string? canonical)
    {
        var identity = FiscalIdentifier.Identify(raw);
        Assert.Equal(raw, identity.RawValue);
        Assert.Equal(type, identity.IdentifierType);
        Assert.Equal(valid, identity.IsValid);
        Assert.Equal(canonical, identity.CanonicalValue);
    }
}
