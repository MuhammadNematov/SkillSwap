using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace SkillSwap.Infrastructure.Persistence;

/// <summary>
/// Применяет недостающие миграции при запуске:
/// <list type="bullet">
/// <item>в Development всегда: локальная база после <c>git pull</c> не отстаёт от кода (забытая миграция давала 500 на первом же запросе к новой колонке);</item>
/// <item>в остальных средах только если включено <c>Database:MigrateOnStartup=true</c> (хостинг без отдельного шага деплоя, например Render).
/// Без этой настройки боевая схема не меняется сама: миграции применяет отдельная команда при деплое.</item>
/// </list>
/// Если задана строка <c>ConnectionStrings:Migrations</c> (владелец схемы), миграции идут под ней, а приложение работает под <c>ConnectionStrings:Default</c>
/// (роль без права менять схему). Одновременный запуск нескольких экземпляров безопасен: миграции идут под advisory-блокировкой PostgreSQL
/// (<see cref="MigrateExclusivelyAsync"/>), вторая копия дождётся первой и увидит, что применять нечего. Блокировка сессионная, поэтому строка для миграций
/// должна вести на базу напрямую, а не через пулер в режиме transaction (у Neon: адрес без <c>-pooler</c>). Регистрируется раньше сидеров и фоновых задач, поэтому они стартуют уже на актуальной схеме.
/// </summary>
public sealed class DevelopmentMigrationRunner : IHostedService
{
    public const string MigrateOnStartupKey = "Database:MigrateOnStartup";
    public const string MigrationsConnectionStringName = "Migrations";

    private readonly IServiceScopeFactory _scopes;
    private readonly IHostEnvironment _environment;
    private readonly IConfiguration _configuration;
    private readonly ILogger<DevelopmentMigrationRunner> _logger;

    public DevelopmentMigrationRunner(IServiceScopeFactory scopes, IHostEnvironment environment, IConfiguration configuration, ILogger<DevelopmentMigrationRunner> logger)
    {
        _scopes = scopes;
        _environment = environment;
        _configuration = configuration;
        _logger = logger;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        var enabled = _environment.IsDevelopment() || _configuration.GetValue<bool>(MigrateOnStartupKey);
        if (!enabled)
        {
            return;
        }

        var migrationsConnection = _configuration.GetConnectionString(MigrationsConnectionStringName);
        using var scope = _scopes.CreateScope();
        await using var owned = string.IsNullOrWhiteSpace(migrationsConnection)
            ? null
            : new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(migrationsConnection).Options);
        var db = owned ?? scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var applied = await MigrateExclusivelyAsync(db, cancellationToken);
        if (applied.Count == 0)
        {
            _logger.LogInformation("{Environment}: схема базы актуальна, миграции не нужны.", _environment.EnvironmentName);
            return;
        }

        _logger.LogWarning("{Environment}: применены миграции ({Count}): {Migrations}.", _environment.EnvironmentName, applied.Count, string.Join(", ", applied));
    }

    /// <summary>Ключ advisory-блокировки миграций SkillSwap (произвольное постоянное число).</summary>
    private const long MigrationLockKey = 0x534B_494C_4C53_5750;   // "SKILLSWP"

    /// <summary>
    /// Применяет недостающие миграции, держа <c>pg_advisory_lock</c> на всё время: несколько копий приложения, стартующих одновременно,
    /// выполняют миграции по очереди, и вторая уже не находит недостающих. Возвращает имена применённых миграций.
    /// </summary>
    public static async Task<IReadOnlyList<string>> MigrateExclusivelyAsync(AppDbContext db, CancellationToken cancellationToken = default)
    {
        await db.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync($"SELECT pg_advisory_lock({MigrationLockKey})", cancellationToken);
            try
            {
                var pending = (await db.Database.GetPendingMigrationsAsync(cancellationToken)).ToList();
                if (pending.Count > 0)
                {
                    await db.Database.MigrateAsync(cancellationToken);
                }

                return pending;
            }
            finally
            {
                await db.Database.ExecuteSqlRawAsync($"SELECT pg_advisory_unlock({MigrationLockKey})", CancellationToken.None);
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
