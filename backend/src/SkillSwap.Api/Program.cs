using System.Text.Json.Serialization;
using Scalar.AspNetCore;
using SkillSwap.Api.Auth;
using SkillSwap.Api.Captcha;
using SkillSwap.Api.DevTools;
using SkillSwap.Api.Middleware;
using SkillSwap.Api.OpenApi;
using SkillSwap.Api.RateLimiting;
using SkillSwap.Application;
using SkillSwap.Application.Options;
using SkillSwap.Infrastructure;
using SkillSwap.Infrastructure.Jobs;

var builder = WebApplication.CreateBuilder(args);

// Хостинги вроде Render сообщают порт переменной PORT и ждут приложение на нём (http, TLS снимает сам хостинг).
// Явно заданные адреса (ASPNETCORE_URLS, ASPNETCORE_HTTP_PORTS, launchSettings) важнее.
var hostingPort = builder.Configuration["PORT"];
if (!string.IsNullOrWhiteSpace(hostingPort) && string.IsNullOrWhiteSpace(builder.Configuration["urls"]) && string.IsNullOrWhiteSpace(builder.Configuration["http_ports"]))
{
    if (!int.TryParse(hostingPort, out var port) || port is < 1 or > 65535)
    {
        throw new InvalidOperationException($"PORT=«{hostingPort}» не является номером порта.");
    }

    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Services.AddControllers()
    // Enum в JSON — строками ("User", "Admin"), как и в БД (раздел 13 ТЗ), а не числами.
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
// Генератор OpenAPI читает настройки JSON «минимальных» эндпоинтов, а не MVC: без этой строки перечисления попадали в схему как integer без списка значений.
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.Configure<FrontendOptions>(builder.Configuration.GetSection(FrontendOptions.SectionName));
builder.Services.Configure<SkillSwap.Application.Options.LessonTimingOptions>(builder.Configuration.GetSection(SkillSwap.Application.Options.LessonTimingOptions.SectionName));
builder.Services.Configure<SkillSwap.Application.Options.CaseTimingOptions>(builder.Configuration.GetSection(SkillSwap.Application.Options.CaseTimingOptions.SectionName));
builder.Services.AddOptions<SkillSwap.Application.Options.MaintenanceOptions>().Bind(builder.Configuration.GetSection(SkillSwap.Application.Options.MaintenanceOptions.SectionName))
    .Validate(o => o.Validate() is null, "Maintenance: недопустимые значения (сроки, размеры пачек и возраст файла не могут быть меньше 1).").ValidateOnStart();
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddJwtAuthentication(builder.Configuration);
builder.Services.AddRateLimiting(builder.Configuration);
builder.Services.AddScoped<TurnstileFilter>();

// Хаб уведомлений (SignalR): пользователь — клейм sub; доставка из фоновых задач.
builder.Services.AddSignalR().AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));   // перечисления строками, как в REST
builder.Services.AddSingleton<Microsoft.AspNetCore.SignalR.IUserIdProvider, SkillSwap.Api.Hubs.SubUserIdProvider>();
builder.Services.AddSingleton<SkillSwap.Api.Hubs.ConnectionRegistry>();
builder.Services.AddSingleton<SkillSwap.Application.Moderation.IRealtimeDisconnector>(sp => sp.GetRequiredService<SkillSwap.Api.Hubs.ConnectionRegistry>());
builder.Services.AddScoped<SkillSwap.Application.Notifications.INotificationPusher, SkillSwap.Api.Hubs.SignalRNotificationPusher>();
builder.Services.AddSingleton<SkillSwap.Application.Telegram.IUserPresence>(sp => sp.GetRequiredService<SkillSwap.Api.Hubs.ConnectionRegistry>());
builder.Services.AddSingleton<SkillSwap.Application.Telegram.ITelegramStatusPusher, SkillSwap.Api.Hubs.SignalRTelegramStatusPusher>();
builder.Services.AddScoped<SkillSwap.Application.Chat.IChatBroadcaster, SkillSwap.Api.Hubs.SignalRChatBroadcaster>();

// CORS: refresh-токен едет в cookie, поэтому нужен AllowCredentials и точный адрес фронтенда (не "*").
var frontendOrigin = builder.Configuration[$"{FrontendOptions.SectionName}:BaseUrl"] ?? new FrontendOptions().BaseUrl;
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(frontendOrigin.TrimEnd('/'))
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials()
    // Фронтенд должен видеть, через сколько повторить запрос после 429.
    .WithExposedHeaders("Retry-After")));

// Ошибки — ProblemDetails, обработка в одном месте (раздел 11.1 ТЗ).
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer<BearerSecuritySchemeTransformer>();
    options.AddSchemaTransformer<EnumStringSchemaTransformer>();
});

builder.Services.AddHealthChecks().AddCheck<SkillSwap.Api.Health.DatabaseHealthCheck>("database");

builder.Services.AddConfiguredForwardedHeaders();   // доверие к заголовкам обратного прокси (адрес клиента)

var app = builder.Build();

SkillSwap.Api.LessonTimingSetup.Apply(app.Services, app.Environment);
SkillSwap.Api.CaseTimingSetup.Apply(app.Services, app.Environment);

// Первым: всё ниже (обработчик ошибок, CORS, аутентификация, лимиты, сеансы, аудит) читает адрес клиента из Connection.RemoteIpAddress,
// а этот middleware подставляет туда адрес из X-Forwarded-For, но только если запрос пришёл от известного прокси.
app.UseConfiguredForwardedHeaders();

// Маршруты /dev/* (есть только в Development) отвечают только запросам с этого компьютера; адрес уже разобран из X-Forwarded-For строкой выше
if (app.Environment.IsDevelopment())
{
    app.UseDevToolsLoopbackOnly();
}

app.UseExceptionHandler();

// Ответы API личные (профиль, чат, токены). Без явного Cache-Control их могли бы закэшировать прокси по пути (CDN Vercel кэширует внешние rewrite
// по заголовкам ответа), поэтому всё, что не задало кэширование само, помечается no-store.
app.Use((context, next) =>
{
    context.Response.OnStarting(() =>
    {
        if (!context.Response.Headers.ContainsKey(Microsoft.Net.Http.Headers.HeaderNames.CacheControl))
        {
            context.Response.Headers.CacheControl = "no-store";
        }

        return Task.CompletedTask;
    });
    return next(context);
});

// Документация API (договор с фронтендом) — только в разработке.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
    app.MapLiveKitDevTools();   // тестовая страница и выдача токена: только в Development
    app.MapLessonSeedDevTools();   // данные для ручной проверки видеокомнаты: только в Development
    app.MapAdminSeedDevTools();   // данные для панелей админа и суперадмина: только в Development
    app.MapStaffQrDevTools();   // страница с QR-кодами TOTP dev-сотрудников для Google Authenticator: только в Development
    app.MapCaseSeedDevTools();   // служебные аккаунты и обращения на любой стадии для ручной проверки модерации: только в Development
    app.MapDevUsersDevTools();   // постоянные dev-user-1…3, вход без пароля и сброс урока: только в Development
    app.MapDemoSeedDevTools();   // наполнение для показа: пользователи с реальными именами, обмены, отзывы и рейтинг: только в Development
}

// В Development LiveKit (в Docker) шлёт webhook по обычному http на localhost; редирект на https с самоподписанным
// сертификатом его бы сломал. Для остальных путей и сред редирект работает как обычно.
if (app.Environment.IsDevelopment())
{
    app.UseWhen(
        context => !context.Request.Path.StartsWithSegments("/api/v1/webhooks"),
        branch => branch.UseHttpsRedirection());
}
else
{
    // /health хостинг проверяет изнутри по http: редирект на https сделал бы проверку неуспешной
    app.UseWhen(context => !context.Request.Path.StartsWithSegments(HealthPath), branch => branch.UseHttpsRedirection());
}

app.UseCors();
app.UseAuthentication();
app.UseConfiguredRateLimiter();   // после UseAuthentication: общий лимит считается по авторизованному пользователю
app.UseAuthorization();
app.UseSuperAdminHangfireDashboard();   // панель фоновых задач: только для суперадмина по одноразовому билету

app.MapControllers();
// Проверка живости для Render и cron-job.org: без входа и лимитов, в ответе только Healthy/Unhealthy (200/503)
app.MapHealthChecks(HealthPath).AllowAnonymous().DisableRateLimiting();
app.MapHub<SkillSwap.Api.Hubs.NotificationsHub>("/hubs/notifications", ConfigureHub);
app.MapHub<SkillSwap.Api.Hubs.ChatHub>("/hubs/chat", ConfigureHub);

app.Run();

// Через прокси Vercel WebSocket может не пройти, и клиент переходит на long polling. Один «долгий» запрос держится 20 секунд, а не 90 по умолчанию:
// прокси обрывают запросы, которые долго молчат, и обрыв выглядел бы как разрыв связи.
static void ConfigureHub(Microsoft.AspNetCore.Http.Connections.HttpConnectionDispatcherOptions options) =>
    options.LongPolling.PollTimeout = TimeSpan.FromSeconds(20);

// Нужен для WebApplicationFactory в интеграционных тестах.
public partial class Program
{
    public const string HealthPath = "/health";
}
