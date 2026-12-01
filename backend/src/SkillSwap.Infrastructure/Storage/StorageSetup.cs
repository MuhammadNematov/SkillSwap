using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SkillSwap.Application.Abstractions;
using SkillSwap.Application.Options;

namespace SkillSwap.Infrastructure.Storage;

/// <summary>
/// Проверка настроек хранилища при старте (fail fast): вне Development и Testing хранилище обязательно, без него загрузка файлов и аватаров
/// не работала бы. Ключи доступа, как и пароль SMTP, только из переменных окружения или user-secrets.
/// </summary>
public sealed class StorageStartupCheck : IHostedService
{
    private readonly StorageOptions _options;
    private readonly IHostEnvironment _environment;

    public StorageStartupCheck(IOptions<StorageOptions> options, IHostEnvironment environment)
    {
        _options = options.Value;
        _environment = environment;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        Validate(_options, _environment.IsDevelopment() || _environment.IsEnvironment("Testing"), _environment.EnvironmentName);
        return Task.CompletedTask;
    }

    public static void Validate(StorageOptions options, bool isDevelopmentLike, string environmentName)
    {
        if (!options.IsConfigured)
        {
            if (isDevelopmentLike)
            {
                return;   // загрузка файлов отвечает 503 с понятным кодом
            }

            throw new InvalidOperationException(
                $"В окружении {environmentName} не настроено хранилище файлов (Storage:Endpoint). Задайте Storage__Endpoint, Storage__AccessKey, " +
                "Storage__SecretKey и Storage__Bucket. Локально хранилище — Garage из docker-compose (см. docs/BACKEND-DEV.md).");
        }

        if (!Uri.TryCreate(options.Endpoint, UriKind.Absolute, out var endpoint) || endpoint.Scheme is not ("http" or "https"))
        {
            throw new InvalidOperationException("Storage:Endpoint должен быть абсолютным адресом http(s), например http://localhost:3900.");
        }

        if (!string.IsNullOrWhiteSpace(options.PublicEndpoint)
            && (!Uri.TryCreate(options.PublicEndpoint, UriKind.Absolute, out var publicUri) || publicUri.Scheme is not ("http" or "https")))
        {
            throw new InvalidOperationException("Storage:PublicEndpoint должен быть абсолютным адресом http(s).");
        }

        if (options.RelativeUrls && !isDevelopmentLike)
        {
            throw new InvalidOperationException(
                $"В окружении {environmentName} включено Storage:RelativeUrls: это режим только для разработки (прокси Vite подставляет хранилищу его Host). " +
                "Уберите настройку (Storage__RelativeUrls) и задайте Storage:PublicEndpoint: адрес хранилища, который видит браузер, по https.");
        }

        if (options.RelativeUrls && !string.IsNullOrWhiteSpace(options.PublicEndpoint))
        {
            throw new InvalidOperationException(
                "Заданы и Storage:RelativeUrls, и Storage:PublicEndpoint: это два разных способа отдавать ссылки на файлы. Оставьте один " +
                "(относительные ссылки через прокси сайта или абсолютный публичный адрес хранилища).");
        }

        if (string.IsNullOrWhiteSpace(options.AccessKey) || string.IsNullOrWhiteSpace(options.SecretKey))
        {
            throw new InvalidOperationException("Не заданы Storage:AccessKey и Storage:SecretKey (только в переменных окружения или user-secrets).");
        }

        if (options.TimeoutSeconds < 1 || options.MaxRetries < 0)
        {
            throw new InvalidOperationException("Storage:TimeoutSeconds должен быть положительным, Storage:MaxRetries не отрицательным.");
        }

        if (string.IsNullOrWhiteSpace(options.Bucket))
        {
            throw new InvalidOperationException("Не задан Storage:Bucket.");
        }

        if (!isDevelopmentLike && endpoint.Scheme != Uri.UriSchemeHttps && !endpoint.IsLoopback)
        {
            throw new InvalidOperationException(
                $"В окружении {environmentName} Storage:Endpoint по http: ключи доступа и файлы шли бы по сети открытым текстом. Используйте https.");
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}

/// <summary>
/// При старте приводит бакет в порядок: проверяет, что он доступен, и разрешает браузеру фронтенда читать файлы по подписанным ссылкам
/// (CORS: только адрес фронтенда, только GET и HEAD). Сбой не останавливает приложение: хранилище может подняться позже,
/// ошибка пишется в журнал, а загрузки отвечают 503, пока оно недоступно.
/// </summary>
public sealed class StorageInitializer : IHostedService
{
    private readonly IFileStorage _storage;
    private readonly StorageOptions _options;
    private readonly FrontendOptions _frontend;
    private readonly ILogger<StorageInitializer> _logger;

    public StorageInitializer(IFileStorage storage, IOptions<StorageOptions> options, IOptions<FrontendOptions> frontend, ILogger<StorageInitializer> logger)
    {
        _storage = storage;
        _options = options.Value;
        _frontend = frontend.Value;
        _logger = logger;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (_storage is not S3FileStorage s3)
        {
            return;   // хранилище не настроено (разработка): нечего готовить
        }

        try
        {
            await s3.Client.ListObjectsV2Async(new ListObjectsV2Request { BucketName = _options.Bucket, MaxKeys = 1 }, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Хранилище файлов недоступно или бакет {Bucket} не настроен: загрузка файлов работать не будет, пока это не исправлено", _options.Bucket);
            return;
        }

        // CORS отдельно: ключу Cloudflare R2 с правами «Object Read & Write» менять настройки бакета нельзя. Тогда правило задаётся один раз
        // в панели R2 (docs/DEPLOY.md), а файлы при этом работают — поэтому это предупреждение, а не ошибка хранилища.
        try
        {
            await s3.Client.PutCORSConfigurationAsync(new PutCORSConfigurationRequest
            {
                BucketName = _options.Bucket,
                Configuration = new CORSConfiguration
                {
                    Rules =
                    [
                        new CORSRule
                        {
                            AllowedOrigins = [_frontend.BaseUrl.TrimEnd('/')],
                            AllowedMethods = ["GET", "HEAD"],
                            AllowedHeaders = ["*"],
                            ExposeHeaders = ["Content-Length", "Content-Type", "Content-Disposition"],
                            MaxAgeSeconds = 3600,
                        },
                    ],
                },
            }, cancellationToken);
        }
        catch (AmazonS3Exception ex) when (ex.ErrorCode == "NotImplemented")
        {
            // Supabase Storage: настройки CORS через S3 API нет. Сайту она и не нужна: файлы открываются как <img>, <audio> и ссылки, без fetch
            _logger.LogInformation("Хранилище не поддерживает настройку CORS через S3 API (например, Supabase Storage): пропущено, для показа и скачивания файлов она не нужна");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Не удалось задать CORS бакета {Bucket} (у ключа нет прав на настройки бакета?). Если правило CORS для {Origin} задано вручную, всё в порядке",
                _options.Bucket, _frontend.BaseUrl.TrimEnd('/'));
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
