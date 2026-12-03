using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SkillSwap.Api.IntegrationTests.Infrastructure;
using SkillSwap.Application.Options;
using SkillSwap.Infrastructure.Email;

namespace SkillSwap.Api.IntegrationTests.Jobs;

/// <summary>
/// Отправка писем через HTTP-API Brevo (бесплатный Render закрывает SMTP-порты). Настоящий Brevo не вызывается: запросы ловит поддельный HTTP-обработчик.
/// </summary>
public class BrevoMailTransportTests
{
    private const string ApiKey = "xkeysib-test-0123456789abcdef";

    private static BrevoOptions Valid() => new() { ApiKey = ApiKey, FromAddress = "no-reply@skillswap.example", FromName = "SkillSwap", BaseUrl = "https://api.brevo.test" };

    private static (BrevoMailTransport Transport, FakeHandler Handler) Create(HttpStatusCode status = HttpStatusCode.Created, string responseBody = "{\"messageId\":\"<1@brevo>\"}", BrevoOptions? options = null)
    {
        var handler = new FakeHandler(status, responseBody);
        return (new BrevoMailTransport(new FakeHttpClientFactory(handler), Options.Create(options ?? Valid())), handler);
    }

    [Fact]
    public async Task A_letter_is_posted_to_the_brevo_api_as_plain_text_with_the_key_in_the_header()
    {
        var (transport, handler) = Create();

        await transport.SendAsync("ученик@example.com", "Код подтверждения", "Ваш код: 123456");

        var request = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("https://api.brevo.test/v3/smtp/email", request.Url);
        Assert.Equal(ApiKey, request.ApiKey);

        using var json = JsonDocument.Parse(request.Body);
        var root = json.RootElement;
        Assert.Equal("no-reply@skillswap.example", root.GetProperty("sender").GetProperty("email").GetString());
        Assert.Equal("SkillSwap", root.GetProperty("sender").GetProperty("name").GetString());
        Assert.Equal("ученик@example.com", Assert.Single(root.GetProperty("to").EnumerateArray()).GetProperty("email").GetString());
        Assert.Equal("Код подтверждения", root.GetProperty("subject").GetString());
        Assert.Equal("Ваш код: 123456", root.GetProperty("textContent").GetString());
        Assert.False(root.TryGetProperty("htmlContent", out _));   // письмо простым текстом, как по SMTP
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.TooManyRequests)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task An_error_from_brevo_throws_so_that_hangfire_retries_and_the_key_does_not_leak(HttpStatusCode status)
    {
        var (transport, _) = Create(status, "{\"code\":\"unauthorized\",\"message\":\"Key not found\"}");

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => transport.SendAsync("user@example.com", "Тема", "Текст"));

        Assert.Contains(((int)status).ToString(), ex.Message);
        Assert.DoesNotContain(ApiKey, ex.Message);
    }

    [Fact]
    public async Task An_address_without_a_domain_is_rejected_before_calling_the_api()
    {
        var (transport, handler) = Create();

        await Assert.ThrowsAnyAsync<Exception>(() => transport.SendAsync("user", "Тема", "Текст"));

        Assert.Empty(handler.Requests);
    }

    [Fact]
    public void A_proper_configuration_is_accepted() => BrevoMailTransport.Validate(Valid());

    [Theory]
    [InlineData(" " + ApiKey)]
    [InlineData(ApiKey + "\n")]
    [InlineData(ApiKey + "\r\n")]
    [InlineData("\t" + ApiKey + " ")]
    public async Task Spaces_and_line_breaks_around_the_key_are_dropped(string pasted)
    {
        var options = Valid();
        options.ApiKey = pasted;
        BrevoMailTransport.Validate(options);
        var (transport, handler) = Create(options: options);

        await transport.SendAsync("user@example.com", "Тема", "Текст");

        Assert.Equal(ApiKey, Assert.Single(handler.Requests).ApiKey);
    }

    [Theory]
    [InlineData("xkeysib-0123 456789abcdef")]
    [InlineData("xkeysib-0123\n456789abcdef")]
    [InlineData("xkeysib-0123 456789abcdef")]   // неразрывный пробел
    [InlineData("xkeysib-0123​456789abcdef")]   // невидимый символ нулевой ширины
    [InlineData("xkeysib-0123456789abcdéf")]
    public void A_key_with_garbage_inside_stops_the_start_without_showing_the_key(string pasted)
    {
        var options = Valid();
        options.ApiKey = pasted;

        var ex = Assert.Throws<InvalidOperationException>(() => BrevoMailTransport.Validate(options));

        Assert.Contains("Brevo:ApiKey", ex.Message);
        Assert.DoesNotContain("0123", ex.Message);
    }

    [Theory]
    [InlineData("xsmtpsib-0123456789abcdef")]
    [InlineData("0123456789abcdef")]
    public void Only_an_api_key_is_accepted_not_an_smtp_key(string key)
    {
        var options = Valid();
        options.ApiKey = key;

        var ex = Assert.Throws<InvalidOperationException>(() => BrevoMailTransport.Validate(options));

        Assert.Contains("xkeysib-", ex.Message);
    }

    [Theory]
    [InlineData(null, "no-reply@skillswap.example", "Brevo:ApiKey")]
    [InlineData("", "no-reply@skillswap.example", "Brevo:ApiKey")]
    [InlineData(ApiKey, null, "Brevo:FromAddress")]
    [InlineData(ApiKey, "no-reply", "Brevo:FromAddress")]
    public void Missing_key_or_sender_stops_the_start(string? apiKey, string? from, string expected)
    {
        var options = Valid();
        options.ApiKey = apiKey;
        options.FromAddress = from;

        var ex = Assert.Throws<InvalidOperationException>(() => BrevoMailTransport.Validate(options));

        Assert.Contains(expected, ex.Message);
    }

    [Fact]
    public void The_api_address_must_be_https()
    {
        var options = Valid();
        options.BaseUrl = "http://api.brevo.test";

        Assert.Throws<InvalidOperationException>(() => BrevoMailTransport.Validate(options));
    }

    private sealed record CapturedRequest(HttpMethod Method, string Url, string? ApiKey, string Body);

    private sealed class FakeHandler(HttpStatusCode status, string responseBody) : HttpMessageHandler
    {
        public List<CapturedRequest> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
            var key = request.Headers.TryGetValues("api-key", out var values) ? values.Single() : null;
            Requests.Add(new CapturedRequest(request.Method, request.RequestUri!.ToString(), key, body));
            return new HttpResponseMessage(status) { Content = new StringContent(responseBody) };
        }
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }
}

/// <summary>Настоящее приложение с Email:Provider=Brevo: выбирается транспорт Brevo, а без ключа приложение не запускается.</summary>
[Collection(ApiCollection.Name)]
public class BrevoStartupIntegrationTests
{
    private readonly ApiFactory _factory;

    public BrevoStartupIntegrationTests(ApiFactory factory) => _factory = factory;

    [Fact]
    public void With_provider_brevo_the_transport_is_brevo_even_in_production_without_smtp()
    {
        using var app = _factory.WithSettings("Production",
            ("Smtp:Host", ""), ("Email:Provider", "Brevo"), ("Brevo:ApiKey", "xkeysib-test"), ("Brevo:FromAddress", "no-reply@skillswap.example"));

        using var scope = app.Services.CreateScope();
        Assert.IsType<BrevoMailTransport>(scope.ServiceProvider.GetRequiredService<IMailTransport>());
    }

    [Fact]
    public void With_provider_brevo_and_no_key_the_application_does_not_start()
    {
        using var app = _factory.WithSettings("Production", ("Smtp:Host", ""), ("Email:Provider", "Brevo"), ("Brevo:FromAddress", "no-reply@skillswap.example"));

        var ex = Assert.ThrowsAny<Exception>(() => _ = app.Services);

        var messages = new List<string>();
        for (var e = ex; e is not null; e = e.InnerException!)
        {
            messages.Add(e.Message);
        }

        Assert.Contains("Brevo:ApiKey", string.Join(" | ", messages));
    }
}
