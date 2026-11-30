using Microsoft.Extensions.Diagnostics.HealthChecks;
using SkillSwap.Infrastructure.Persistence;

namespace SkillSwap.Api.Health;

/// <summary>
/// Проверка для <c>GET /health</c>: отвечает ли база. Без неё Render считал бы живым приложение, которое не может обслужить ни одного запроса.
/// Наружу уходит только «Healthy» или «Unhealthy»: ни строки подключения, ни текста ошибки (они в журнале).
/// </summary>
public sealed class DatabaseHealthCheck : IHealthCheck
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);   // холодный старт Neon занимает несколько секунд

    private readonly AppDbContext _db;
    private readonly ILogger<DatabaseHealthCheck> _logger;

    public DatabaseHealthCheck(AppDbContext db, ILogger<DatabaseHealthCheck> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(Timeout);
        try
        {
            return await _db.Database.CanConnectAsync(timeout.Token) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy();
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Проверка /health: база недоступна.");
            return HealthCheckResult.Unhealthy();
        }
    }
}
