# Деплой: фронтенд на Vercel, бэкенд на Render

Пошаговая инструкция для первого выкладывания SkillSwap на бесплатные тарифы. Всё делается в панелях сервисов, код уже готов.
Секретов в репозитории нет и быть не должно: все ключи вводятся только в панелях Render и Vercel.

```
Браузер ──https──► Vercel (сайт + прокси /api, /hubs) ──https + секретный заголовок──► Render (Docker, ASP.NET) ──► Neon (PostgreSQL)
                                                                                        ├─► Supabase Storage (файлы)
                                                                                        ├─► LiveKit Cloud (видео)
                                                                                        └─► Brevo (письма)
cron-job.org ──каждые 10 минут──► Render /health (чтобы сервер не засыпал)
```

Для браузера это **один сайт** (адрес Vercel): запросы к `/api` и `/hubs` Vercel пересылает на Render. Поэтому cookie с refresh-токеном работает как обычно, а CORS не нужен.

---

## 1. Аккаунты

Заведите (везде есть бесплатный тариф):

| Сервис | Зачем | Что понадобится потом |
|---|---|---|
| [Render](https://render.com) | бэкенд в Docker | вход через GitHub, доступ к репозиторию |
| [Vercel](https://vercel.com) | фронтенд и прокси | вход через GitHub |
| [Neon](https://neon.tech) | PostgreSQL | строка подключения |
| [Supabase](https://supabase.com) | Storage (файлы) | адрес S3, регион, ключи доступа S3 |
| [Cloudflare](https://dash.cloudflare.com) | Turnstile (капча) | ключи Turnstile |
| [LiveKit Cloud](https://cloud.livekit.io) | видеоуроки | URL, API key, API secret |
| [Brevo](https://www.brevo.com) | письма | API-ключ, подтверждённый адрес отправителя |
| [cron-job.org](https://cron-job.org) | будильник для Render | только адрес `/health` |

---

## 2. Сгенерируйте секреты (один раз, на своём компьютере)

Ничего из этого не сохраняйте в репозиторий. Держите в менеджере паролей.

```bash
openssl rand -base64 48
```
→ это `Jwt__SigningKey` (подпись токенов входа; не короче 32 символов, своя для боевой среды, не та же, что в разработке).

```bash
openssl rand -hex 32
```
→ это **секрет прокси**: одно и то же значение пойдёт в Render (`ForwardedHeaders__OriginSecret`) и в Vercel (`ORIGIN_SECRET`).

```bash
openssl rand -hex 32
```
→ `Telegram__WebhookSecret`, только если включаете Telegram-бота.

### Сертификат Data Protection

Им шифруются ключи, которыми приложение защищает переписку и токены в письмах. **Потеря сертификата = потеря доступа к зашифрованным данным**, поэтому сделайте его один раз и сохраните в двух местах (файл отдельно от пароля).

```bash
mkdir -p ~/.skillswap/prod && cd ~/.skillswap/prod
openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 -nodes -subj "/CN=SkillSwap DataProtection" -keyout dp.key -out dp.crt
openssl pkcs12 -export -inkey dp.key -in dp.crt -out dataprotection.pfx -passout pass:'ПРИДУМАЙТЕ_ДЛИННЫЙ_ПАРОЛЬ'
rm dp.key dp.crt
```

Получится `dataprotection.pfx` и пароль к нему (`DataProtection__CertificatePassword`). Эти команды проверены: образ бэкенда с таким сертификатом запускается.

---

## 3. База данных: Neon

1. Создайте проект (регион поближе к Render, например Frankfurt / `eu-central-1`).
2. **Connection string** → выключите «Connection pooling» (нужен адрес **без** `-pooler`): миграции при старте держат блокировку на всё время сеанса, а пулер в режиме transaction её теряет.
3. Переведите строку из вида `postgresql://user:password@host/dbname?sslmode=require` в формат .NET:

```
Host=ep-xxxx.eu-central-1.aws.neon.tech;Database=neondb;Username=neondb_owner;Password=...;SSL Mode=Require
```

Это `ConnectionStrings__Default`.

> **Внимание, лимиты Neon.** Фоновые задачи (Hangfire) опрашивают базу каждые несколько секунд, а будильник cron-job.org не даёт серверу уснуть. Значит, база тоже почти не засыпает, и бесплатные часы вычислений Neon могут закончиться до конца месяца. Проверьте текущий лимит на странице тарифов Neon и расход в панели (Usage) через несколько дней после запуска. Если не хватает: платный тариф Neon или другой PostgreSQL (например, Supabase; там используйте адрес Session pooler, порт 5432, не Transaction pooler).

Отдельная роль приложения без права менять схему (`backend/scripts/create-app-role.sql`, `docs/RELEASE-CHECKLIST.md` п. 7) на бесплатном старте не обязательна. Если сделаете: `ConnectionStrings__Default` под ролью приложения, а `ConnectionStrings__Migrations` под владельцем: миграции пойдут через неё.

---

## 4. Файлы: Supabase Storage

Файлы (аватары, вложения и голосовые сообщения чата) лежат в Supabase Storage, приложение работает с ним по протоколу S3. Код хранилища тот же, что для Garage локально: меняются только настройки `Storage__*`.

1. [supabase.com](https://supabase.com) → New project, регион **West EU (Ireland), `eu-west-1`**. База данных этого проекта приложению не нужна (база в Neon, раздел 3): проект используется только ради Storage.
2. **Storage** → New bucket: имя `skillswap-files`, **Public bucket выключен** (бакет приватный: файлы отдаются подписанными ссылками на 5 минут). Ограничения размера и типов файлов в бакете можно не задавать: приложение само проверяет тип и размер (до 20 МБ, голосовые до 4 МБ). На бесплатном тарифе Supabase не больше 50 МБ на файл и 1 ГБ всего.
3. **Storage → Settings → S3 Connection** (Project Settings → Storage): включите **S3 protocol connection** (без него не работают и подписанные ссылки). Там же:
   - **Endpoint** вида `https://<project_ref>.storage.supabase.co/storage/v1/s3` → `Storage__Endpoint`. Подойдёт и `https://<project_ref>.supabase.co/storage/v1/s3`, но Supabase советует адрес с `.storage.`: он идёт прямо в хранилище, это быстрее для больших файлов. Путь `/storage/v1/s3` обязателен.
   - **Region** `eu-west-1` → `Storage__Region` (именно регион проекта: он входит в подпись запроса).
4. Там же → **Access keys** → New access key: сохраните **Access key ID** и **Secret access key** (секрет показывается один раз) → `Storage__AccessKey`, `Storage__SecretKey`.
   Эти ключи дают полный доступ ко всем бакетам проекта в обход RLS, поэтому они только в переменных Render и нигде больше (не во фронтенде, не в репозитории).

**Адреса path-style.** Supabase принимает только адреса вида `…/storage/v1/s3/<бакет>/<ключ>`. Приложение так и делает по умолчанию (`Storage__ForcePathStyle=true`), задавать отдельно не нужно.

**CORS.** Настроить CORS бакета в Supabase нельзя: в S3 API операции `PutBucketCors` нет (ответ `NotImplemented`), в панели такой настройки тоже нет. **Делать ничего не нужно:** сайт открывает файлы как `<img>`, `<audio>` и ссылки на скачивание, а браузер требует CORS только для чтения через `fetch`/XHR, которого во фронтенде для файлов нет. При старте приложение пробует задать CORS и, получив `NotImplemented`, пишет в журнал информационную строку «Хранилище не поддерживает настройку CORS через S3 API… пропущено» — это нормально. Если когда-нибудь фронтенду понадобится читать файл через `fetch` (например, рисовать картинку на canvas), это нужно будет делать через бэкенд, а не прямой ссылкой на Supabase.

**Что проверено.** Наш `S3FileStorage` прогнан на сервере хранилища Supabase (`supabase/storage-api` 1.101, тот же, что работает в облаке Supabase) с адресом `/storage/v1/s3`, приватным бакетом `skillswap-files` и регионом `eu-west-1`:
- запись (3 МБ), чтение, список по префиксу, удаление (и удаление несуществующего);
- подписанная ссылка на скачивание: имя файла с кириллицей, `Content-Type` из ссылки;
- ссылка для показа аватара (`inline`);
- просроченная ссылка, испорченная подпись и запрос без подписи отклоняются;
- приложение целиком: загрузка аватара через `PUT /api/v1/me/avatar` и открытие его по подписанной ссылке.

Тест `SupabaseStorageUrlTests` следит, чтобы подписанные ссылки сохраняли путь `/storage/v1/s3` и регион.

---

## 5. Видео: LiveKit Cloud

1. Создайте проект. Settings → **Keys** → Create key: сохраните **API Key** и **API Secret**.
2. URL проекта вида `wss://ваш-проект-xxxx.livekit.cloud` → `LiveKit__Url`.
3. Settings → **Webhooks** → Add: адрес `https://ВАШ-ПРОЕКТ.vercel.app/api/v1/webhooks/livekit`, ключ подписи — тот же API Key.
   Адрес именно Vercel, а не Render: напрямую Render ответит 403 (нет секрета прокси, см. раздел 9).

`LiveKit__ApiUrl` задавать не нужно: берётся из `LiveKit__Url` (`wss://` → `https://`).

---

## 6. Письма: Brevo

На бесплатном Render исходящие SMTP-порты закрыты, поэтому письма идут через HTTP-API Brevo (`Email__Provider=Brevo`). Локально по-прежнему SMTP (Mailpit или Gmail): ничего не меняется, пока `Email__Provider` не задан.

1. Brevo → **Senders, domains & dedicated IPs** → добавьте и подтвердите адрес отправителя (лучше на своём домене с SPF/DKIM, иначе письма чаще попадают в спам).
2. **SMTP & API** → API Keys → Generate: это `Brevo__ApiKey`.
3. Бесплатно около 300 писем в день: для кодов подтверждения и уведомлений на старте хватает.

---

## 7. Капча: Cloudflare Turnstile

Cloudflare → **Turnstile** → Add widget, домен — ваш адрес Vercel (`ВАШ-ПРОЕКТ.vercel.app`). Получите **Site key** (для Vercel, `VITE_TURNSTILE_SITE_KEY`) и **Secret key** (для Render, `Turnstile__SecretKey`). Тестовые ключи `1x000…` в Production приложение не примет.

---

## 8. Бэкенд: Render

1. New → **Web Service** → репозиторий SkillSwap.
2. **Root Directory:** `backend`. **Runtime / Language:** Docker (Render найдёт `backend/Dockerfile`). **Instance type:** Free. Регион тот же, что у Neon.
3. **Health Check Path:** `/health`.
4. **Environment** → переменные из таблицы ниже.
5. **Сертификат Data Protection — обычной переменной в base64.** В Secret Files Render содержимое вставляется как текст, а PFX — двоичный файл, поэтому Secret File для него не подходит. Переведите файл в одну строку base64 и вставьте её в переменную `DataProtection__CertificateBase64`:
   ```bash
   base64 -i ~/.skillswap/prod/dataprotection.pfx | tr -d '\n' | pbcopy
   ```
   (строка сразу попадает в буфер обмена, на экран не выводится; около 4200 символов). `DataProtection__CertificatePath` при этом **не задавайте**: оба способа сразу приложение не примет.
6. Deploy. В журнале должно быть: «Production: применены миграции (N)…», «Режим прокси Vercel…», «Now listening on: http://0.0.0.0:10000».
   Строки `fail: … Failed executing DbCommand … __EFMigrationsHistory` при **самом первом** запуске — это EF проверяет, есть ли таблица истории миграций; на пустой базе её ещё нет. Это не ошибка.
7. Адрес сервиса вида `https://skillswap-api-xxxx.onrender.com` понадобится для Vercel и cron-job.org.

### Переменные окружения Render

| Переменная | Где взять | Пример (не настоящий) |
|---|---|---|
| `ConnectionStrings__Default` | Neon, раздел 3 | `Host=ep-xxx.eu-central-1.aws.neon.tech;Database=neondb;Username=neondb_owner;Password=***;SSL Mode=Require` |
| `Database__MigrateOnStartup` | — | `true` |
| `Jwt__SigningKey` | `openssl rand -base64 48` | `q8Vd…` (64 символа) |
| `DataProtection__CertificateBase64` | PFX из раздела 2 в base64, шаг 5 | `MIIM…` (одна строка, ~4200 символов) |
| `DataProtection__CertificatePassword` | пароль из раздела 2 | `***` |
| `ForwardedHeaders__OriginSecret` | `openssl rand -hex 32` (то же, что `ORIGIN_SECRET` в Vercel) | `3f9a…` (64 символа) |
| `Frontend__BaseUrl` | адрес Vercel | `https://skillswap.vercel.app` |
| `Superadmin__Email` | ваш адрес | `admin@example.com` |
| `Superadmin__Password` | придумайте (суперадмин создаётся при первом старте) | `***` |
| `Email__Provider` | — | `Brevo` |
| `Brevo__ApiKey` | Brevo, раздел 6 | `xkeysib-…` |
| `Brevo__FromAddress` | подтверждённый отправитель | `no-reply@your-domain.tj` |
| `Brevo__FromName` | по желанию | `SkillSwap` |
| `Storage__Endpoint` | Supabase → Storage → Settings → S3 Connection, раздел 4 | `https://abcdefghijklmnop.storage.supabase.co/storage/v1/s3` |
| `Storage__AccessKey` | Supabase → S3 Connection → Access keys | `***` |
| `Storage__SecretKey` | Supabase → S3 Connection → Access keys | `***` |
| `Storage__Bucket` | имя бакета | `skillswap-files` |
| `Storage__Region` | регион проекта Supabase | `eu-west-1` |
| `LiveKit__Url` | LiveKit Cloud | `wss://skillswap-xxxx.livekit.cloud` |
| `LiveKit__ApiKey` | LiveKit Cloud | `APIxxxx` |
| `LiveKit__ApiSecret` | LiveKit Cloud | `***` (не короче 32 символов) |
| `Turnstile__SecretKey` | Cloudflare Turnstile | `0x4AAA…` |
| `Telegram__BotToken`, `Telegram__BotUsername`, `Telegram__WebhookSecret` | только если нужен бот (`RELEASE-CHECKLIST.md` п. 15) | `123:ABC…`, `skillswap_bot`, `openssl rand -hex 32` |

`PORT` и `ASPNETCORE_ENVIRONMENT=Production` задавать не нужно: порт сообщает Render, окружение задано в образе. `Storage__PublicEndpoint` и `Storage__ForcePathStyle` не задавайте: ссылки на файлы строятся на адрес Supabase, path-style включён по умолчанию.

После того как суперадмин создан, `Superadmin__Email` и `Superadmin__Password` можно убрать (обе сразу).

---

## 9. Фронтенд: Vercel

1. В **`frontend/vercel.json`** укажите адрес своего сервиса Render (сейчас `https://skillswap-yt6o.onrender.com`) (два места: маршруты `/api` и `/hubs`). Это единственное место в коде, где записан адрес бэкенда. Закоммитьте.
2. Vercel → Add New → **Project** → репозиторий SkillSwap. **Root Directory:** `frontend`. Framework определится как Vite (сборка `npm run build`, папка `dist`).
3. **Environment Variables** (Production):

| Переменная | Где взять | Пример |
|---|---|---|
| `ORIGIN_SECRET` | то же значение, что `ForwardedHeaders__OriginSecret` в Render | `3f9a…` |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile, Site key | `0x4AAA…` |

`VITE_API_URL` не нужен (по умолчанию `/api/v1`, тот же сайт). `VITE_USE_MOCKS` не нужен: в сборке для сайта заглушки выключены, пока явно не задано `VITE_USE_MOCKS=true`.

4. Deploy. После изменения переменных — Redeploy (переменные читаются при сборке).

Что делает `vercel.json`:
- `/api/*` и `/hubs/*` пересылаются на Render, к каждому запросу добавляется заголовок `x-origin-secret` из переменной `ORIGIN_SECRET` (операция `set`: значение, присланное посетителем, заменяется). Кэш Vercel для этих ответов выключен (`x-vercel-enable-rewrite-caching: 0`), а бэкенд дополнительно помечает ответы API `Cache-Control: no-store`.
- `/dev/*` отвечает 404 (панель разработчика и её маршруты в сборку не попадают — это проверяет тест `DevStaffPanel.prod.test.ts`; бэкенд в Production этих маршрутов не имеет).
- Остальные адреса без файла отдают `index.html` (React сам решает, какую страницу показать), поэтому обновление страницы на `/exchanges/…` не даёт 404.

### Realtime (SignalR) через прокси

Клиент пробует WebSocket, при неудаче переходит на **long polling** (обычные HTTP-запросы, работают через любой прокси). Поддержка WebSocket во внешних rewrite Vercel не описана, поэтому рассчитывать стоит на long polling. Один «долгий» запрос держится 20 секунд (а не 90 по умолчанию), чтобы прокси не оборвал его как зависший. Проверено локально через прокси: соединение long polling устанавливается и живёт дольше одного цикла опроса. Server-Sent Events отключены: через прокси поток может буферизоваться, и сообщения приходили бы пачками.

---

## 10. Будильник: cron-job.org

Бесплатный Render усыпляет сервис после ~15 минут без входящих запросов. Пока он спит, не работают фоновые задачи Hangfire (письма, напоминания об уроках, сроки обращений), а первый запрос ждёт пробуждения ~1 минуту.

cron-job.org → Create cronjob:
- URL: `https://skillswap-api-xxxx.onrender.com/health` (напрямую на Render: `/health` открыт без секрета прокси);
- расписание: каждые **10 минут**;
- метод GET, ответ должен быть `200` и текст `Healthy`.

Бесплатных часов Render в месяце (750) хватает на один сервис, работающий без сна. Помните про лимит Neon (раздел 3).

`/health` отвечает только `Healthy` (200) или `Unhealthy` (503, база недоступна), без версий, адресов и текста ошибок; без входа и без лимита запросов.

---

## 11. Почему адрес клиента и лимиты защищены именно так

Лимиты запросов, сеансы входа и журнал аудита смотрят на адрес клиента. За прокси сервер видит адрес прокси, а настоящий адрес приходит в заголовке, который клиент может подделать. Обычное решение — доверять заголовку только от известных адресов прокси (`ForwardedHeaders__KnownProxies`), но **у Vercel и Render нет постоянных адресов**, а Render дописывает в `X-Forwarded-For` всё подряд без фильтра.

Поэтому выбран способ, который Vercel описывает в документации («Restricting your origin to Vercel traffic»):
- Vercel ставит к каждому проксируемому запросу секретный заголовок (`x-origin-secret`), посетитель его подменить не может;
- бэкенд (`OriginSecretMiddleware`) обслуживает **только** запросы с верным секретом (сравнение за постоянное время), адрес посетителя берёт из `X-Vercel-Forwarded-For` — его Vercel ставит сам;
- запрос напрямую на `*.onrender.com` без секрета получает 403 (кроме `/health`). Значит, подделать адрес в обход Vercel нельзя: такой запрос просто не обслуживается, а через Vercel заголовок с адресом перезаписывается.

Секрет короче 32 символов или вместе с `KnownProxies` приложение не примет при старте. Для своего сервера (VPS + nginx) остаётся прежний способ: `KnownProxies` (`RELEASE-CHECKLIST.md` п. 10).

---

## 12. Миграции при старте

С `Database__MigrateOnStartup=true` приложение при запуске применяет недостающие миграции, **до** сидеров и фоновых задач. Безопасность:
- миграции идут под блокировкой PostgreSQL (`pg_advisory_lock`): если одновременно стартуют две копии (например, при перезапуске во время деплоя), вторая ждёт первую и видит, что применять нечего. Это проверено тестом;
- без этой настройки в Production схема сама не меняется (как раньше для своего сервера);
- если миграция упала, приложение не запускается и не отвечает на `/health`; Render переключает трафик на новую версию только после успешной проверки `/health`, так что работающая версия остаётся.

---

## 13. Проверка после деплоя

1. `https://…onrender.com/health` → `Healthy`; `https://…onrender.com/api/v1/skills` → `403` (напрямую нельзя).
2. Сайт Vercel открывается, регистрация присылает письмо с кодом (Brevo → Transactional → Logs, если не пришло).
3. Вход, обновление страницы на любой внутренней странице — сессия сохраняется (refresh-cookie).
4. Чат между двумя аккаунтами: сообщения приходят без перезагрузки (DevTools → Network: запросы `/hubs/chat?id=…`).
5. Загрузка аватара и вложения в чат открываются (Supabase → Storage → бакет `skillswap-files`: файлы появляются в папках `avatars/` и `attachments/`).
6. Видеоурок подключается (LiveKit), после урока в журнале Render нет ошибок webhook.
7. Вход суперадмином и настройка 2FA (`RELEASE-CHECKLIST.md` п. 6).
8. У входов видны адреса посетителей, а не адреса Vercel (`/superadmin/audit` или «Сеансы входа» в профиле).

## Проверка образа локально

```bash
cd backend
docker build -t skillswap-api .
```

Запуск с теми же переменными, что на Render (через `--env-file` с вашими значениями, сертификат в `DataProtection__CertificateBase64`, и `-e PORT=10000 -p 10000:10000`), затем `curl http://localhost:10000/health`. Файл с переменными держите вне репозитория.
