namespace SkillSwap.Application.Options;

/// <summary>Чем отправлять письма.</summary>
public enum EmailProvider
{
    /// <summary>SMTP (секция "Smtp"): локально Mailpit, на своём сервере любой почтовый сервис. Значение по умолчанию.</summary>
    Smtp,

    /// <summary>HTTP-API Brevo (секция "Brevo"): для хостингов, где исходящие SMTP-порты 25, 465 и 587 закрыты (бесплатный Render).</summary>
    Brevo,
}

/// <summary>Выбор способа отправки писем (секция "Email", переменная окружения <c>Email__Provider</c>).</summary>
public sealed class EmailOptions
{
    public const string SectionName = "Email";

    public EmailProvider Provider { get; set; } = EmailProvider.Smtp;
}

/// <summary>
/// Отправка через HTTP-API Brevo (секция "Brevo"), включается <c>Email:Provider=Brevo</c>. Ключ API только в переменных окружения
/// (<c>Brevo__ApiKey</c>), не в репозитории. Адрес отправителя должен быть подтверждён в Brevo (Senders, domains &amp; dedicated IPs).
/// </summary>
public sealed class BrevoOptions
{
    public const string SectionName = "Brevo";

    public string? ApiKey { get; set; }

    /// <summary>Адрес отправителя («From»), подтверждённый в Brevo.</summary>
    public string? FromAddress { get; set; }

    public string FromName { get; set; } = "SkillSwap";

    /// <summary>Адрес API (меняется только в тестах).</summary>
    public string BaseUrl { get; set; } = "https://api.brevo.com";

    /// <summary>Сколько ждать ответ API, секунд.</summary>
    public int TimeoutSeconds { get; set; } = 30;
}
