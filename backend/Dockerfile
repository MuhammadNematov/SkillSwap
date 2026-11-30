# Образ бэкенда SkillSwap для Render (и любого хостинга с Docker). Сборка из папки backend:
#   docker build -t skillswap-api .
# Секретов в образе нет: все настройки приходят переменными окружения и Secret Files (docs/DEPLOY.md).

# ---------- сборка ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Сначала только файлы проектов: пока зависимости не менялись, слой с restore берётся из кэша
COPY SkillSwap.sln ./
COPY src/SkillSwap.Domain/SkillSwap.Domain.csproj src/SkillSwap.Domain/
COPY src/SkillSwap.Application/SkillSwap.Application.csproj src/SkillSwap.Application/
COPY src/SkillSwap.Infrastructure/SkillSwap.Infrastructure.csproj src/SkillSwap.Infrastructure/
COPY src/SkillSwap.Api/SkillSwap.Api.csproj src/SkillSwap.Api/
RUN dotnet restore src/SkillSwap.Api/SkillSwap.Api.csproj

COPY src/ src/
RUN dotnet publish src/SkillSwap.Api/SkillSwap.Api.csproj -c Release -o /app --no-restore /p:UseAppHost=false

# ---------- запуск ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

# Порт задаёт хостинг переменной PORT (Render: 10000), Program.cs слушает его. ASPNETCORE_HTTP_PORTS из базового образа (8080)
# очищен, иначе он перебил бы PORT. Без PORT приложение слушает 8080.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS= \
    PORT=8080 \
    DOTNET_gcServer=0

COPY --from=build /app ./

# Не root: пользователь app есть в официальном образе
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "SkillSwap.Api.dll"]
