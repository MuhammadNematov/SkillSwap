using System.Net.Http.Json;
using Microsoft.Extensions.Options;
using MimeKit;
using SkillSwap.Application.Options;

namespace SkillSwap.Infrastructure.Email;

/// <summary>
/// Отправка письма через HTTP-API Brevo (POST /v3/smtp/email) вместо SMTP: на бесплатном Render исходящие SMTP-порты закрыты, а HTTPS открыт.
/// Письмо простым текстом в UTF-8, как и по SMTP. Ошибка API бросает исключение: фоновая задача Hangfire повторит отправку (MailJobs).
/// Ключ API уходит только в заголовке <c>api-key</c> и не попадает ни в журнал, ни в текст исключения.
/// </summary>
public sealed class BrevoMailTransport : IMailTransport
{
    public const string HttpClientName = "Brevo";

    private static readonly ParserOptions StrictAddresses = new() { AllowAddressesWithoutDomain = false };

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly BrevoOptions _options;

    public BrevoMailTransport(IHttpClientFactory httpClientFactory, IOptions<BrevoOptions> options)
    {
        _httpClientFactory = httpClientFactory;
        _options = options.Value;
    }

    public async Task SendAsync(string to, string subject, string body, CancellationToken cancellationToken = default)
    {
        // Тот же строгий разбор, что и в SMTP: адрес без домена («user») отвергается до запроса к API.
        var recipient = MailboxAddress.Parse(StrictAddresses, to);

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{_options.BaseUrl.TrimEnd('/')}/v3/smtp/email")
        {
            Content = JsonContent.Create(new
            {
                sender = new { name = _options.FromName, email = _options.FromAddress },
                to = new[] { new { email = recipient.Address } },
                subject,
                textContent = body,
            }),
        };
        request.Headers.Add("api-key", CleanKey(_options.ApiKey));
        request.Headers.Accept.ParseAdd("application/json");

        var client = _httpClientFactory.CreateClient(HttpClientName);
        using var response = await client.SendAsync(request, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            return;
        }

        var details = await response.Content.ReadAsStringAsync(cancellationToken);
        if (details.Length > 300)
        {
            details = details[..300];
        }

        throw new InvalidOperationException($"Brevo не принял письмо: HTTP {(int)response.StatusCode}. Ответ: {details}");
    }

    /// <summary>
    /// Ключ без пробелов и переводов строк по краям: при вставке в панель хостинга они легко прилипают, а заголовок HTTP с ними
    /// не собирается, и каждое письмо падало бы ещё до запроса к Brevo.
    /// </summary>
    internal static string CleanKey(string? apiKey) => (apiKey ?? string.Empty).Trim();

    /// <summary>Проверка настроек при старте, если выбран Brevo (вызывает <see cref="SmtpStartupCheck"/>).</summary>
    public static void Validate(BrevoOptions options)
    {
        var key = CleanKey(options.ApiKey);
        if (key.Length == 0)
        {
            throw new InvalidOperationException("Email:Provider=Brevo, но не задан Brevo:ApiKey (переменная окружения Brevo__ApiKey).");
        }

        // Ключ Brevo — латиница, цифры и дефис. Пробел, перевод строки или невидимый символ внутри значат, что ключ вставился с мусором:
        // лучше не запуститься с понятной ошибкой, чем молча ронять каждое письмо. Сам ключ в текст ошибки не попадает.
        if (key.Any(c => c is < '!' or > '~'))
        {
            throw new InvalidOperationException(
                "Brevo:ApiKey содержит пробел, перевод строки или другой недопустимый символ (переменная Brevo__ApiKey). Удалите значение и вставьте ключ заново кнопкой копирования в Brevo.");
        }

        if (!key.StartsWith("xkeysib-", StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "Brevo:ApiKey должен начинаться с xkeysib- (ключ из Brevo → SMTP & API → API Keys; SMTP-ключ xsmtpsib- не подходит).");
        }

        if (!MailboxAddress.TryParse(StrictAddresses, options.FromAddress ?? string.Empty, out _))
        {
            throw new InvalidOperationException("Email:Provider=Brevo, но Brevo:FromAddress не задан или не является адресом (переменная Brevo__FromAddress).");
        }

        if (!Uri.TryCreate(options.BaseUrl, UriKind.Absolute, out var baseUrl) || baseUrl.Scheme != Uri.UriSchemeHttps)
        {
            throw new InvalidOperationException("Brevo:BaseUrl должен быть адресом https.");
        }

        if (options.TimeoutSeconds < 1)
        {
            throw new InvalidOperationException("Brevo:TimeoutSeconds должен быть положительным.");
        }
    }
}
