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
        request.Headers.Add("api-key", _options.ApiKey);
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

    /// <summary>Проверка настроек при старте, если выбран Brevo (вызывает <see cref="SmtpStartupCheck"/>).</summary>
    public static void Validate(BrevoOptions options)
    {
        if (string.IsNullOrWhiteSpace(options.ApiKey))
        {
            throw new InvalidOperationException("Email:Provider=Brevo, но не задан Brevo:ApiKey (переменная окружения Brevo__ApiKey).");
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
