namespace ContHub.NfeApi.Services;

public enum FiscalIdentifierType
{
    Unknown,
    Cpf,
    Cnpj
}

public sealed record FiscalIdentity(
    string RawValue,
    FiscalIdentifierType IdentifierType,
    string? CanonicalValue,
    bool IsValid,
    string ValidationReason);

public static class FiscalIdentifier
{
    private static readonly int[] CnpjFirstDigitWeights = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    private static readonly int[] CnpjSecondDigitWeights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

    public static string NormalizeCpf(string value)
    {
        var normalized = RemoveAllowedPresentation(value);
        if (normalized.Any(char.IsLetter))
        {
            throw new FormatException("CPF deve conter somente numeros.");
        }
        return normalized;
    }

    public static string NormalizeCnpj(string value) => RemoveAllowedPresentation(value);

    public static string NormalizeTaxIdentifier(string value) => DetectType(value) switch
    {
        FiscalIdentifierType.Cpf => NormalizeCpf(value),
        FiscalIdentifierType.Cnpj => NormalizeCnpj(value),
        _ => throw new FormatException("Informe um CPF ou CNPJ com formato valido.")
    };

    public static FiscalIdentity Identify(string rawValue)
    {
        var raw = rawValue ?? "";
        var type = DetectType(raw);
        if (type == FiscalIdentifierType.Cnpj)
        {
            var valid = IsValidCnpj(raw);
            return new FiscalIdentity(raw, type, valid ? NormalizeCnpj(raw) : null, valid,
                valid ? "" : "invalid_cnpj");
        }
        if (type == FiscalIdentifierType.Cpf)
        {
            var valid = IsValidCpf(raw);
            return new FiscalIdentity(raw, type, valid ? NormalizeCpf(raw) : null, valid,
                valid ? "" : "invalid_cpf");
        }
        return new FiscalIdentity(raw, FiscalIdentifierType.Unknown, null, false,
            string.IsNullOrWhiteSpace(raw) ? "empty" : "unknown_identifier");
    }

    public static FiscalIdentifierType DetectType(string value)
    {
        string normalized;
        try
        {
            normalized = RemoveAllowedPresentation(value);
        }
        catch (FormatException)
        {
            return FiscalIdentifierType.Unknown;
        }

        if (normalized.Any(char.IsLetter))
        {
            return IsCnpjShape(normalized) ? FiscalIdentifierType.Cnpj : FiscalIdentifierType.Unknown;
        }
        if (normalized.Length == 11) return FiscalIdentifierType.Cpf;
        return IsCnpjShape(normalized) ? FiscalIdentifierType.Cnpj : FiscalIdentifierType.Unknown;
    }

    public static bool IsValidCnpj(string value)
    {
        string cnpj;
        try
        {
            cnpj = NormalizeCnpj(value);
        }
        catch (FormatException)
        {
            return false;
        }

        if (!IsCnpjShape(cnpj) || IsRepeatedNumericSequence(cnpj)) return false;
        var firstDigit = CalculateCnpjDigit(cnpj[..12], CnpjFirstDigitWeights);
        var secondDigit = CalculateCnpjDigit($"{cnpj[..12]}{firstDigit}", CnpjSecondDigitWeights);
        return cnpj.EndsWith($"{firstDigit}{secondDigit}", StringComparison.Ordinal);
    }

    public static bool IsValidCpf(string value)
    {
        string cpf;
        try
        {
            cpf = NormalizeCpf(value);
        }
        catch (FormatException)
        {
            return false;
        }

        if (cpf.Length != 11 || !cpf.All(char.IsDigit) || cpf.Distinct().Count() == 1) return false;

        static int Digit(string text, int length)
        {
            var sum = text[..length]
                .Select((number, index) => (number - '0') * (length + 1 - index))
                .Sum();
            var remainder = sum * 10 % 11;
            return remainder == 10 ? 0 : remainder;
        }

        return Digit(cpf, 9) == cpf[9] - '0' && Digit(cpf, 10) == cpf[10] - '0';
    }

    public static string FormatCnpj(string value)
    {
        var cnpj = NormalizeCnpj(value);
        if (cnpj.Length == 0) return "";
        if (!IsValidCnpj(cnpj)) throw new FormatException("CNPJ invalido.");
        return $"{cnpj[..2]}.{cnpj[2..5]}.{cnpj[5..8]}/{cnpj[8..12]}-{cnpj[12..]}";
    }

    /// <summary>
    /// Compara somente a representacao canonica. Nao substitui IsValidCnpj e
    /// nao autoriza, isoladamente, persistencia ou integracao externa.
    /// </summary>
    public static bool EqualsCanonical(string left, string right)
    {
        try
        {
            return NormalizeTaxIdentifier(left) == NormalizeTaxIdentifier(right);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    public static bool IsNumericCnpj(string value)
    {
        try
        {
            var cnpj = NormalizeCnpj(value);
            return cnpj.Length == 14 && cnpj.All(char.IsDigit);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static bool IsRepeatedNumericSequence(string value) =>
        value.All(char.IsDigit) && value.Distinct().Count() == 1;

    private static bool IsCnpjShape(string value) =>
        value.Length == 14
        && value[..12].All(character => character is >= '0' and <= '9' or >= 'A' and <= 'Z')
        && value[12..].All(char.IsDigit);

    private static int CalculateCnpjDigit(string baseValue, IReadOnlyList<int> weights)
    {
        var sum = baseValue.Select((character, index) => (character - 48) * weights[index]).Sum();
        var remainder = sum % 11;
        return remainder < 2 ? 0 : 11 - remainder;
    }

    private static string RemoveAllowedPresentation(string value)
    {
        if (value is null) throw new FormatException("Identificador fiscal deve ser uma string.");
        var result = new List<char>();
        foreach (var character in value.Trim().ToUpperInvariant())
        {
            if (character is '.' or '/' or '-' || char.IsWhiteSpace(character)) continue;
            if (character is not (>= 'A' and <= 'Z') and not (>= '0' and <= '9'))
            {
                throw new FormatException($"Caractere \"{character}\" nao permitido no identificador fiscal.");
            }
            result.Add(character);
        }
        return new string([.. result]);
    }
}
