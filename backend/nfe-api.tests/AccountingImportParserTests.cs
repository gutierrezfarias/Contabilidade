using ContHub.NfeApi.Services;
using Xunit;

namespace ContHub.NfeApi.Tests;

public sealed class AccountingImportParserTests
{
    [Theory]
    [InlineData("12.ABC.345/01DE-35", "12ABC34501DE35", true)]
    [InlineData("48.013.461/0001-25", "48013461000125", true)]
    [InlineData("12.ABC.345/01DE-34", "", false)]
    public void Preview_classifies_cnpj_without_removing_letters(string input, string canonical, bool valid)
    {
        var request = new ContHub.NfeApi.Models.AccountingImportPreviewRequest
        {
            OrganizationId = "org-1", FileName = "impostos.csv", FileFormat = "csv", RecordType = "tax",
            Content = $"cnpj,competencia,tipo_imposto,valor\n{input},05/2026,DAS,10.00"
        };

        var preview = AccountingImportParser.Preview(request);

        Assert.Equal(valid, preview.Ok);
        if (valid) Assert.Equal(canonical, preview.Rows[0].Mapped["cnpj"]);
    }

    [Fact]
    public void Preview_accepts_valid_tax_csv()
    {
        var request = new ContHub.NfeApi.Models.AccountingImportPreviewRequest
        {
            OrganizationId = "11111111-1111-1111-1111-111111111111",
            FileName = "impostos.csv",
            FileFormat = "csv",
            RecordType = "tax",
            Content = """
                cnpj,competencia,tipo_imposto,valor,vencimento,status
                48.013.461/0001-25,05/2026,DAS,129.90,20/06/2026,Pendente
                """
        };

        var preview = AccountingImportParser.Preview(request);

        Assert.True(preview.Ok);
        Assert.Equal(1, preview.TotalRows);
        Assert.Equal(1, preview.ValidRows);
        Assert.Empty(preview.Errors);
        Assert.Equal("DAS", preview.Rows[0].Mapped["taxType"]);
    }

    [Fact]
    public void Preview_blocks_csv_formula_injection()
    {
        var request = new ContHub.NfeApi.Models.AccountingImportPreviewRequest
        {
            OrganizationId = "11111111-1111-1111-1111-111111111111",
            FileName = "impostos.csv",
            FileFormat = "csv",
            RecordType = "tax",
            Content = """
                cnpj,competencia,tipo_imposto,valor
                48.013.461/0001-25,05/2026,=cmd|calc!A0,10
                """
        };

        var preview = AccountingImportParser.Preview(request);

        Assert.False(preview.Ok);
        Assert.Contains(preview.Errors, error => error.Reason.Contains("formula", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Preview_rejects_xlsx_until_dedicated_reader_exists()
    {
        var request = new ContHub.NfeApi.Models.AccountingImportPreviewRequest
        {
            OrganizationId = "11111111-1111-1111-1111-111111111111",
            FileName = "impostos.xlsx",
            FileFormat = "xlsx",
            RecordType = "tax",
            Content = "arquivo-binario"
        };

        var error = Assert.Throws<InvalidOperationException>(() => AccountingImportParser.Preview(request));

        Assert.Contains("XLSX ainda nao e processado", error.Message);
    }
}
