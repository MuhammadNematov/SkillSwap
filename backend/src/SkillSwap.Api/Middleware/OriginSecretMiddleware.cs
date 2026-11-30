using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace SkillSwap.Api.Middleware;

/// <summary>
/// Режим «приложение за прокси Vercel» (<c>ForwardedHeaders:OriginSecret</c>). У Render и Vercel нет постоянных адресов, поэтому доверять прокси «по адресу»
/// (KnownProxies) нельзя. Вместо этого Vercel добавляет к каждому проксируемому запросу секретный заголовок (transform в <c>frontend/vercel.json</c>,
/// значение из переменной окружения Vercel), а сервер:
/// <list type="bullet">
/// <item>запрос с верным секретом считает пришедшим от Vercel: адрес клиента берёт из <c>X-Vercel-Forwarded-For</c> (Vercel пишет туда адрес посетителя сам,
/// поверх присланного клиентом), схему считает https, а сам секрет убирает из запроса, чтобы он не попал дальше (журналы, исключения);</item>
/// <item>запрос без секрета (кто-то обратился к адресу Render напрямую) получает 403. Поэтому подделать адрес, обойдя Vercel, нельзя: такой запрос
/// просто не обслуживается. Исключение — открытые пути (по умолчанию <c>/health</c>): их дёргают Render и cron-job.org напрямую; адрес клиента у них не подменяется.</item>
/// </list>
/// </summary>
public sealed class OriginSecretMiddleware
{
    private readonly RequestDelegate _next;
    private readonly byte[] _secret;
    private readonly string _secretHeader;
    private readonly string _clientIpHeader;
    private readonly string[] _openPaths;

    public OriginSecretMiddleware(RequestDelegate next, ForwardedHeadersPlan plan)
    {
        _next = next;
        var origin = plan.Origin ?? throw new InvalidOperationException("OriginSecretMiddleware без ForwardedHeaders:OriginSecret.");
        _secret = Encoding.UTF8.GetBytes(origin.Secret);
        _secretHeader = origin.SecretHeader;
        _clientIpHeader = origin.ClientIpHeader;
        _openPaths = origin.OpenPaths;
    }

    public Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        var presented = request.Headers[_secretHeader].ToString();
        request.Headers.Remove(_secretHeader);

        if (presented.Length > 0 && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(presented), _secret))
        {
            // Vercel пишет адрес посетителя в X-Vercel-Forwarded-For сам; на случай списка берём первый (левый) адрес — его поставил Vercel.
            // Если его нет, берём первый адрес X-Forwarded-For: Vercel тоже перезаписывает его адресом посетителя, а Render дописывает свои адреса справа.
            var source = request.Headers[_clientIpHeader].ToString();
            if (source.Length == 0)
            {
                source = request.Headers["X-Forwarded-For"].ToString();
            }

            var first = source.Split(',')[0].Trim();
            if (IPAddress.TryParse(first, out var client))
            {
                context.Connection.RemoteIpAddress = client;
            }

            request.Scheme = Uri.UriSchemeHttps;   // до Vercel посетитель ходит только по https
            return _next(context);
        }

        if (_openPaths.Any(path => request.Path.StartsWithSegments(path)))
        {
            return _next(context);
        }

        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    }
}
