using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using SkillSwap.Api.IntegrationTests.Infrastructure;
using SkillSwap.Api.Middleware;

namespace SkillSwap.Api.IntegrationTests.Auth;

/// <summary>
/// Режим «за прокси Vercel» (ForwardedHeaders:OriginSecret): у Render и Vercel нет постоянных адресов, поэтому Vercel подписывает каждый проксируемый запрос
/// секретным заголовком. Запрос с секретом получает адрес посетителя из X-Vercel-Forwarded-For; запрос без секрета (напрямую на Render) получает 403,
/// кроме /health. Так подделанный адрес нельзя протащить мимо Vercel.
/// </summary>
[Collection(ApiCollection.Name)]
public class OriginSecretTests
{
    private const string Secret = "0123456789abcdef0123456789abcdef-test-secret";
    private const string RenderProxy = "10.214.0.3";   // адрес, с которого Render отдаёт запрос приложению
    private const string Visitor = "198.51.100.42";

    private readonly ApiFactory _factory;
    private readonly AuthApi _api;

    public OriginSecretTests(ApiFactory factory)
    {
        _factory = factory;
        _api = new AuthApi(factory);
    }

    private WebApplicationFactory<Program> App(params (string Key, string? Value)[] settings) =>
        _factory.WithSettings("Testing", [("ForwardedHeaders:OriginSecret", Secret), .. settings]);

    private static HttpClient Client(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false, AllowAutoRedirect = false });

    private static HttpRequestMessage Request(HttpMethod method, string url, string? secret, string? visitorHeader, string? token = null, object? body = null)
    {
        var request = new HttpRequestMessage(method, url);
        request.Headers.Add(TestRemoteIpStartupFilter.HeaderName, RenderProxy);
        if (secret is not null)
        {
            request.Headers.Add("X-Origin-Secret", secret);
        }

        if (visitorHeader is not null)
        {
            request.Headers.Add("X-Vercel-Forwarded-For", visitorHeader);
        }

        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        return request;
    }

    [Fact]
    public async Task A_request_signed_by_vercel_gets_the_visitor_address()
    {
        var email = await _api.RegisterConfirmedUserAsync();
        using var app = App();
        var client = Client(app);

        var login = await client.SendAsync(Request(HttpMethod.Post, "/api/v1/auth/login", Secret, Visitor, body: new { email, password = AuthApi.Password }));
        login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;

        var sessions = await client.SendAsync(Request(HttpMethod.Get, "/api/v1/auth/sessions", Secret, Visitor, token));
        var current = (await sessions.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray().Single(s => s.GetProperty("isCurrent").GetBoolean());
        Assert.Equal(Visitor, current.GetProperty("ipAddress").GetString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("wrong-secret-wrong-secret-wrong-secret")]
    [InlineData(Secret + "x")]
    public async Task A_request_without_the_right_secret_is_refused_even_with_a_forged_visitor_header(string? secret)
    {
        using var app = App();

        var response = await Client(app).SendAsync(Request(HttpMethod.Post, "/api/v1/auth/login", secret, "1.2.3.4", body: new { email = "a@b.c", password = "x" }));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Hubs_are_closed_without_the_secret_too()
    {
        using var app = App();

        var response = await Client(app).SendAsync(Request(HttpMethod.Post, "/hubs/notifications/negotiate?negotiateVersion=1", null, null));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Health_answers_without_the_secret_for_render_and_cron()
    {
        using var app = App();

        var response = await Client(app).SendAsync(Request(HttpMethod.Get, "/health", null, null));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    // ---------- разбор настроек ----------

    private static ForwardedHeadersPlan Plan(params (string Key, string? Value)[] settings)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings.Select(s => new KeyValuePair<string, string?>(s.Key, s.Value))).Build();
        return ForwardedHeadersSetup.Plan(configuration, new Env("Production"));
    }

    [Fact]
    public void The_secret_turns_on_vercel_mode_without_trusting_any_address()
    {
        var plan = Plan(("ForwardedHeaders:OriginSecret", Secret));

        Assert.True(plan.Enabled);
        Assert.False(plan.TrustLoopback);
        Assert.Empty(plan.Proxies);
        Assert.NotNull(plan.Origin);
        Assert.Equal(["/health"], plan.Origin!.OpenPaths);
    }

    [Fact]
    public void A_short_secret_stops_the_start()
    {
        var ex = Assert.Throws<InvalidOperationException>(() => Plan(("ForwardedHeaders:OriginSecret", "short")));

        Assert.Contains("OriginSecret", ex.Message);
    }

    [Fact]
    public void The_secret_and_known_proxies_together_stop_the_start()
    {
        var ex = Assert.Throws<InvalidOperationException>(() => Plan(("ForwardedHeaders:OriginSecret", Secret), ("ForwardedHeaders:KnownProxies:0", "10.0.0.5")));

        Assert.Contains("KnownProxies", ex.Message);
    }

    private sealed class Env(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "SkillSwap.Api";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}

/// <summary>GET /health: без входа, без лишних данных, 200 при доступной базе.</summary>
[Collection(ApiCollection.Name)]
public class HealthEndpointTests
{
    private readonly ApiFactory _factory;

    public HealthEndpointTests(ApiFactory factory) => _factory = factory;

    [Fact]
    public async Task Health_is_anonymous_and_says_only_healthy()
    {
        var response = await _factory.CreateClient().GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Api_responses_are_never_cacheable_by_proxies_on_the_way()
    {
        var response = await _factory.CreateClient().GetAsync("/api/v1/auth/sessions");   // 401, но заголовок тот же для любого ответа

        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Without_a_database_the_check_is_unhealthy_and_carries_no_details()
    {
        var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<SkillSwap.Infrastructure.Persistence.AppDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=none;Username=x;Password=y;Timeout=2").Options;
        await using var db = new SkillSwap.Infrastructure.Persistence.AppDbContext(options);
        var check = new SkillSwap.Api.Health.DatabaseHealthCheck(db, Microsoft.Extensions.Logging.Abstractions.NullLogger<SkillSwap.Api.Health.DatabaseHealthCheck>.Instance);

        var result = await check.CheckHealthAsync(new Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckContext());

        Assert.Equal(Microsoft.Extensions.Diagnostics.HealthChecks.HealthStatus.Unhealthy, result.Status);
        Assert.Null(result.Exception);
        Assert.Null(result.Description);
    }
}
