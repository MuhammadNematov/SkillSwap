using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SkillSwap.Application.ExchangeRequests;
using SkillSwap.Application.Reviews;
using SkillSwap.Domain.Entities;
using SkillSwap.Domain.Enums;
using SkillSwap.Infrastructure.Persistence;

namespace SkillSwap.Api.DevTools;

/// <summary>
/// <c>POST /dev/seed-demo</c> (только Development): наполняет сайт для показа. Восемь пользователей с реальными именами, навыками и описанием,
/// у каждого четыре завершённых обмена и опубликованные взаимные отзывы, поэтому в поиске партнёров и профилях виден рейтинг.
/// Если уже есть <c>dev-user-1…3</c> (<c>/dev/seed-users</c>), им тоже достаются по три отзыва: рейтинг видно и на своей главной.
/// Заявки, принятие и отзывы идут через настоящие сервисы; урок и закрытие обмена записываются напрямую (иначе пришлось бы ждать настоящих уроков).
/// Повторный вызов ничего не дублирует: существующих людей, обмены и отзывы использует повторно и дозаполняет недостающее (в том числе после прерванного вызова).
/// </summary>
public static class DemoSeedDevTools
{
    /// <param name="Quality">Средняя оценка, которую человек получает в отзывах (из неё строятся четыре критерия).</param>
    private sealed record DemoUser(string Email, string Name, string Bio, string Teach, string Learn, decimal Quality);

    private static readonly DemoUser[] People =
    [
        new("timur.nazarov@example.com", "Тимур Назаров", "Фронтенд-разработчик, пишу на JavaScript пять лет. Учу немецкий для переезда.", "JavaScript", "German", 4.9m),
        new("sabina.yusupova@example.com", "Сабина Юсупова", "Преподаю немецкий, жила в Берлине. Хочу научиться обрабатывать фото в Photoshop.", "German", "Adobe Photoshop", 4.8m),
        new("daniil.kim@example.com", "Даниил Ким", "Фотограф и ретушёр, работаю в Photoshop. Осваиваю SQL, чтобы вести учёт заказов.", "Adobe Photoshop", "SQL and databases", 4.6m),
        new("zarina.olimova@example.com", "Зарина Олимова", "Аналитик данных: SQL, отчёты, базы. Учу турецкий для работы с партнёрами.", "SQL and databases", "Turkish", 4.7m),
        new("behruz.saidov@example.com", "Бехруз Саидов", "Свободно говорю по-турецки, учился в Анкаре. Хочу освоить React.", "Turkish", "React", 4.3m),
        new("alina.sokolova@example.com", "Алина Соколова", "Делаю интерфейсы на React. Хочу научиться монтировать видео для своего блога.", "React", "Video editing", 4.9m),
        new("rustam.hakimov@example.com", "Рустам Хакимов", "Монтирую ролики для YouTube-каналов. Интересуюсь UI/UX-дизайном.", "Video editing", "UI/UX design", 4.1m),
        new("nigina.azizova@example.com", "Нигина Азизова", "UI/UX-дизайнер в стартапе. Хочу писать на JavaScript, чтобы собирать прототипы.", "UI/UX design", "JavaScript", 4.5m),
    ];

    private static readonly string[] GoodReviews =
    [
        "Отличный партнёр! Объясняет понятно, всегда приходит вовремя.",
        "Очень полезные уроки, разобрали всё на практике. Рекомендую.",
        "Терпеливо отвечал на все вопросы, после уроков стало намного понятнее.",
        "Хорошо подготовился к каждому уроку, были примеры и домашние задания.",
        "Приятно заниматься: спокойно, по делу и с юмором.",
        "Помогла разобраться в теме, которую я давно откладывал. Спасибо!",
    ];

    private static readonly string[] OkayReviews =
    [
        "В целом полезно, но пару раз урок начинался с опозданием.",
        "Знает тему хорошо, иногда объясняет слишком быстро.",
        "Нормальный обмен, хотелось бы чуть больше практики.",
    ];

    public static IEndpointRouteBuilder MapDemoSeedDevTools(this IEndpointRouteBuilder app)
    {
        app.MapPost("/dev/seed-demo", SeedAsync).ExcludeFromDescription();
        return app;
    }

    private static async Task<IResult> SeedAsync(
        UserManager<User> users, AppDbContext db, ExchangeRequestService requests, ReviewService reviews, TimeProvider clock, CancellationToken ct)
    {
        var emails = People.Select(p => p.Email.ToUpperInvariant()).ToList();
        var catalog = await db.Skills.AsNoTracking().Where(s => s.IsActive && s.Category!.IsActive).Select(s => new { s.Id, s.NameEn }).ToListAsync(ct);
        Guid SkillId(string nameEn) => catalog.FirstOrDefault(s => s.NameEn == nameEn)?.Id
            ?? throw new InvalidOperationException($"В каталоге нет навыка «{nameEn}».");

        // Пользователи: проще всего через тот же путь, что у остальных наполнителей, затем имя, описание и языки
        var created = new List<(DemoUser Spec, User User, Guid Teach)>();
        foreach (var p in People)
        {
            var existing = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == p.Email.ToUpperInvariant(), ct);
            if (existing is not null)
            {
                created.Add((p, existing, SkillId(p.Teach)));   // уже создан прошлым вызовом: только дозаполняем обмены и отзывы
                continue;
            }

            var user = User.CreateRegular(p.Email, p.Name, new DateOnly(1996, 3, 14), "ru");
            user.UpdateProfile(p.Name, p.Bio, "ru", "Asia/Dushanbe", true);
            user.EmailConfirmed = true;
            var result = await users.CreateAsync(user, $"Demo-{Guid.NewGuid():N}"[..18] + "7a");
            if (!result.Succeeded)
            {
                throw new InvalidOperationException("Не удалось создать демо-пользователя: " + string.Join(", ", result.Errors.Select(e => e.Code)));
            }

            var teach = SkillId(p.Teach);
            db.UserSkills.Add(UserSkill.Create(user.Id, teach, SkillDirection.Teach, SkillLevel.Advanced, null));
            db.UserSkills.Add(UserSkill.Create(user.Id, SkillId(p.Learn), SkillDirection.Learn, SkillLevel.Beginner, null));
            foreach (var language in new[] { "tg", "ru", "en" })
            {
                db.UserLanguages.Add(UserLanguage.Create(user.Id, language));
            }

            await db.SaveChangesAsync(ct);
            created.Add((p, user, teach));
        }

        // Каждый проводит обмены со следующим и с третьим по кругу: у всех по четыре обмена и по четыре отзыва о себе
        var now = clock.GetUtcNow().UtcDateTime;
        var exchanges = 0;
        var index = 0;
        for (var i = 0; i < created.Count; i++)
        {
            foreach (var step in new[] { 1, 3 })
            {
                var a = created[i];
                var b = created[(i + step) % created.Count];
                await CompletedExchangeAsync(db, requests, reviews, (a.User.Id, a.Teach, a.Spec.Quality), (b.User.Id, b.Teach, b.Spec.Quality), LessonDay(now, index), index, ct);
                exchanges++;
                index++;
            }
        }

        // Пользователи для входа (если созданы /dev/seed-users): по три отзыва, чтобы рейтинг был виден и у них
        var loginUsers = await db.Users.AsNoTracking().Where(u => u.Email != null && u.Email.StartsWith("dev-user-")).OrderBy(u => u.Email).Select(u => u.Id).ToListAsync(ct);
        var loginQuality = new[] { 4.8m, 4.6m, 4.7m };
        for (var k = 0; k < loginUsers.Count && k < loginQuality.Length; k++)
        {
            var teach = await db.UserSkills.AsNoTracking().Where(s => s.UserId == loginUsers[k] && s.Direction == SkillDirection.Teach).Select(s => s.SkillId).FirstOrDefaultAsync(ct);
            if (teach == Guid.Empty)
            {
                continue;
            }

            for (var j = 0; j < 3; j++)
            {
                var author = created[(k * 3 + j) % created.Count];
                await CompletedExchangeAsync(db, requests, reviews, (author.User.Id, author.Teach, author.Spec.Quality), (loginUsers[k], teach, loginQuality[k]), LessonDay(now, index), index, ct);
                exchanges++;
                index++;
            }
        }

        var ratings = await db.Users.AsNoTracking()
            .Where(u => u.RatingCount > 0 && (emails.Contains(u.NormalizedEmail!) || loginUsers.Contains(u.Id)))
            .OrderByDescending(u => u.RatingAvg)
            .Select(u => new { u.Name, rating = u.RatingAvg, reviews = u.RatingCount })
            .ToListAsync(ct);

        return Results.Ok(new { users = created.Count, exchanges, ratings });
    }

    /// <summary>
    /// Заявка от <paramref name="a"/> к <paramref name="b"/>, принятие, один проведённый урок в прошлом, закрытие обмена и два отзыва:
    /// каждый оценивает другого по его «качеству». Оба отзыва написаны, поэтому публикуются сразу и входят в рейтинг.
    /// </summary>
    /// <summary>День урока: последние 12 дней, чтобы обмен закрылся не раньше чем 13 дней назад (отзыв можно оставить 14 дней после закрытия).</summary>
    private static DateTime LessonDay(DateTime now, int index) => now.AddDays(-2 - index % 11).AddHours(-(index % 5));

    private static async Task CompletedExchangeAsync(
        AppDbContext db, ExchangeRequestService requests, ReviewService reviews,
        (Guid Id, Guid Teach, decimal Quality) a, (Guid Id, Guid Teach, decimal Quality) b, DateTime lessonAt, int seed, CancellationToken ct)
    {
        // Обмен этой пары от прошлого вызова (в том числе прерванного) используется повторно
        var exchangeId = await db.Exchanges.AsNoTracking()
            .Where(e => (e.UserAId == a.Id && e.UserBId == b.Id) || (e.UserAId == b.Id && e.UserBId == a.Id))
            .Where(e => e.Status == ExchangeStatus.Completed)
            .Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);

        if (exchangeId is null)
        {
            var request = await requests.CreateAsync(a.Id, new CreateExchangeRequestRequest(b.Id, b.Teach, a.Teach, 30, null), ct);
            exchangeId = (await requests.AcceptAsync(b.Id, request.Id, null, ct)).ExchangeId
                ?? throw new InvalidOperationException("Принятая заявка не вернула обмен.");

            var now = DateTime.UtcNow;
            var lesson = LessonSession.Propose(exchangeId.Value, a.Id, a.Id, now.AddHours(5), null, now, now.AddDays(30));
            db.Sessions.Add(lesson);
            await db.SaveChangesAsync(ct);
            await db.Sessions.Where(s => s.Id == lesson.Id).ExecuteUpdateAsync(s => s
                .SetProperty(v => v.StartAt, lessonAt).SetProperty(v => v.EndAt, lessonAt.AddMinutes(45)).SetProperty(v => v.Status, SessionStatus.Completed), ct);
        }

        // Дата закрытия — всегда в окне отзыва (прерванный прошлый вызов мог записать слишком старую)
        await db.Exchanges.Where(e => e.Id == exchangeId).ExecuteUpdateAsync(s => s
            .SetProperty(e => e.Status, ExchangeStatus.Completed).SetProperty(e => e.ClosedAt, lessonAt.AddDays(1)), ct);

        var written = await db.Reviews.AsNoTracking().Where(r => r.ExchangeId == exchangeId).Select(r => r.AuthorId).ToListAsync(ct);
        if (!written.Contains(a.Id))
        {
            await reviews.CreateAsync(a.Id, exchangeId.Value, Review(b.Quality, seed), ct);
        }

        if (!written.Contains(b.Id))
        {
            await reviews.CreateAsync(b.Id, exchangeId.Value, Review(a.Quality, seed + 1), ct);
        }
    }

    /// <summary>Четыре критерия вокруг средней оценки и подходящий текст.</summary>
    private static ReviewRequest Review(decimal quality, int seed)
    {
        // Сколько из четырёх критериев «пятёрки», остальные — четвёрки (у оценки ниже 4,4 одна тройка)
        var fives = (int)Math.Round((quality - 4m) * 4m, MidpointRounding.AwayFromZero);
        var scores = Enumerable.Range(0, 4).Select(i => i < fives ? 5 : 4).ToArray();
        if (quality < 4.4m && seed % 2 == 0)
        {
            scores[3] = 3;
        }

        // Сдвиг, чтобы у разных отзывов «четвёрка» стояла в разных критериях
        var shift = seed % 4;
        var s = Enumerable.Range(0, 4).Select(i => scores[(i + shift) % 4]).ToArray();
        var text = quality >= 4.5m ? GoodReviews[seed % GoodReviews.Length] : OkayReviews[seed % OkayReviews.Length];
        return new ReviewRequest(s[0], s[1], s[2], s[3], text);
    }
}
