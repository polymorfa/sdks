using System.Text.Json.Serialization;
namespace Polymorfa.Sdk;

[JsonConverter(typeof(ApiStringConverter<ContactEncryption>))]
public readonly record struct ContactEncryption(string Value) : IApiString
{
    public static ContactEncryption EndToEnd => new("end_to_end");
    public static ContactEncryption Hybrid => new("hybrid");
    public static ContactEncryption NotEndToEnd => new("not_end_to_end");
    public override string ToString() => Value;
}
internal static class BusinessAccountModeValidation
{
    internal static void Fields(TestingAccountType? account, TestingPrimaryPlatform? platform)
    {
        if (account is { Value: null or "" } || platform is { Value: null or "" } || account == TestingAccountType.MetaCloud && platform is not null)
            throw new PolymorfaValidationException("Invalid Test account mode or primaryPlatform.", "invalid_parameter");
    }
}
