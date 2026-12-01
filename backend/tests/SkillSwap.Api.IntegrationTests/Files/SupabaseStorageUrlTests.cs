using Microsoft.Extensions.Options;
using SkillSwap.Application.Options;
using SkillSwap.Infrastructure.Storage;

namespace SkillSwap.Api.IntegrationTests.Files;

/// <summary>
/// Supabase Storage отдаёт S3 API не в корне домена, а по пути <c>/storage/v1/s3</c>. Подписанные ссылки должны сохранять этот путь
/// (<c>/storage/v1/s3/&lt;бакет&gt;/&lt;ключ&gt;</c>, path-style): иначе подпись не сойдётся, и файлы не откроются. Без сети, только построение ссылки.
/// Полная проверка (запись, чтение, список, удаление, ссылки) прогонялась вручную на сервере Supabase storage-api, см. docs/DEPLOY.md.
/// </summary>
public class SupabaseStorageUrlTests
{
    private static S3FileStorage Storage(string endpoint) => new(Options.Create(new StorageOptions
    {
        Endpoint = endpoint, AccessKey = "key-id", SecretKey = "key-secret", Bucket = "skillswap-files", Region = "eu-west-1", ForcePathStyle = true,
    }));

    [Theory]
    [InlineData("https://abcdefghijklmnop.storage.supabase.co/storage/v1/s3")]
    [InlineData("https://abcdefghijklmnop.supabase.co/storage/v1/s3/")]
    public void Signed_links_keep_the_storage_path_and_the_region(string endpoint)
    {
        var url = new Uri(Storage(endpoint).CreateDownloadUrl("attachments/1/file.pdf", "Отчёт.pdf", "application/pdf", TimeSpan.FromMinutes(5)));

        Assert.Equal("https", url.Scheme);
        Assert.Equal(new Uri(endpoint).Host, url.Host);
        Assert.Equal("/storage/v1/s3/skillswap-files/attachments/1/file.pdf", url.AbsolutePath);
        Assert.Contains("X-Amz-Signature=", url.Query);
        Assert.Contains("%2Feu-west-1%2Fs3%2Faws4_request", url.Query);   // регион проекта в области подписи
    }
}
