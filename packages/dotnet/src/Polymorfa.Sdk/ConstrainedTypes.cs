using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

[JsonConverter(typeof(ApiStringConverter<OpenAiTtsModel>))]
public readonly record struct OpenAiTtsModel(string Value) : IApiString
{
    public static OpenAiTtsModel Gpt4oMiniTts => new("gpt-4o-mini-tts");
    public static OpenAiTtsModel Tts1 => new("tts-1");
    public static OpenAiTtsModel Tts1Hd => new("tts-1-hd");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<ElevenLabsTtsModel>))]
public readonly record struct ElevenLabsTtsModel(string Value) : IApiString
{
    public static ElevenLabsTtsModel MultilingualV2 => new("eleven_multilingual_v2");
    public static ElevenLabsTtsModel FlashV25 => new("eleven_flash_v2_5");
    public static ElevenLabsTtsModel TurboV25 => new("eleven_turbo_v2_5");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<OpenAiTtsVoice>))]
public readonly record struct OpenAiTtsVoice(string Value) : IApiString
{
    public static OpenAiTtsVoice Alloy => new("alloy");
    public static OpenAiTtsVoice Ash => new("ash");
    public static OpenAiTtsVoice Ballad => new("ballad");
    public static OpenAiTtsVoice Coral => new("coral");
    public static OpenAiTtsVoice Echo => new("echo");
    public static OpenAiTtsVoice Fable => new("fable");
    public static OpenAiTtsVoice Nova => new("nova");
    public static OpenAiTtsVoice Onyx => new("onyx");
    public static OpenAiTtsVoice Sage => new("sage");
    public static OpenAiTtsVoice Shimmer => new("shimmer");
    public static OpenAiTtsVoice Verse => new("verse");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TemplateKind>))]
public readonly record struct TemplateKind(string Value) : IApiString
{
    public static TemplateKind Standard => new("standard");
    public static TemplateKind Carousel => new("carousel");
    public static TemplateKind Authentication => new("authentication");
    public static TemplateKind LimitedTimeOffer => new("limited_time_offer");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TemplateCategory>))]
public readonly record struct TemplateCategory(string Value) : IApiString
{
    public static TemplateCategory Marketing => new("MARKETING");
    public static TemplateCategory Utility => new("UTILITY");
    public static TemplateCategory Authentication => new("AUTHENTICATION");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TemplateVariableType>))]
public readonly record struct TemplateVariableType(string Value) : IApiString
{
    public static TemplateVariableType Text => new("text");
    public static TemplateVariableType Number => new("number");
    public static TemplateVariableType Currency => new("currency");
    public static TemplateVariableType DateTime => new("date_time");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TemplateSurface>))]
public readonly record struct TemplateSurface(string Value) : IApiString
{
    public static TemplateSurface Cloud => new("cloud");
    public static TemplateSurface Whatsmeow => new("whatsmeow");
    public static TemplateSurface Sandbox => new("sandbox");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TemplateOtpType>))]
public readonly record struct TemplateOtpType(string Value) : IApiString
{
    public static TemplateOtpType CopyCode => new("copy_code");
    public static TemplateOtpType OneTap => new("one_tap");
    public override string ToString() => Value;
}
[JsonConverter(typeof(TemplateDefinitionVersionConverter))] public enum TemplateDefinitionVersion { V1 = 1 }
internal sealed class TemplateDefinitionVersionConverter : JsonConverter<TemplateDefinitionVersion>
{
    public override TemplateDefinitionVersion Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.TokenType == JsonTokenType.Number && reader.TryGetInt32(out var version) ? (TemplateDefinitionVersion)version : throw new JsonException("Template definition version must be an integer.");
    public override void Write(Utf8JsonWriter writer, TemplateDefinitionVersion value, JsonSerializerOptions options) { if (value != TemplateDefinitionVersion.V1) throw new JsonException("Template definition version must be 1."); writer.WriteNumberValue(1); }
}

[JsonConverter(typeof(ApiStringConverter<ConnectionType>))]
public readonly record struct ConnectionType(string Value) : IApiString
{
    public static ConnectionType WhatsApp => new("whatsapp");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<ConnectionMethod>))]
public readonly record struct ConnectionMethod(string Value) : IApiString
{
    public static ConnectionMethod LinkedDevice => new("linked_device");
    public static ConnectionMethod CloudApi => new("cloud_api");
    public static ConnectionMethod Hybrid => new("hybrid");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TestingAccountType>))]
public readonly record struct TestingAccountType(string Value) : IApiString
{
    public static TestingAccountType WhatsAppApp => new("whatsapp_app");
    public static TestingAccountType BusinessApp => new("business_app");
    public static TestingAccountType MetaCloud => new("meta_cloud");
    public static TestingAccountType MetaCoexistence => new("meta_coexistence");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<TestingPrimaryPlatform>))]
public readonly record struct TestingPrimaryPlatform(string Value) : IApiString
{
    public static TestingPrimaryPlatform Android => new("android");
    public static TestingPrimaryPlatform Ios => new("ios");
    public override string ToString() => Value;
}
