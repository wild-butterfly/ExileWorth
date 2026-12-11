using System.Net.Http;
using System.Text;
using System.Text.Json;

namespace ExileWorth.Windows;

/// <summary>
/// The anonymous usage count: while ExileWorth is open it tells the counter (services/usage-counter)
/// "a copy is open" every ten minutes, so the maintainer can see how many people use the app on Mac
/// and Windows. Each ping holds a random id made on first launch (no link to the person or the PC),
/// "windows", the selected game and the app version. Nothing else is sent, the counter keeps no IP
/// address, and Settings → Privacy turns it off.
/// </summary>
internal sealed class UsageCounter : IDisposable
{
    /// <summary>Where pings go. Until the counter is deployed this holds a placeholder and nothing is sent.</summary>
    public const string Endpoint = "https://exileworth-usage.REPLACE_WITH_SUBDOMAIN.workers.dev/ping";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(15) };
    private readonly System.Windows.Forms.Timer first = new() { Interval = 20_000 };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 600_000 };
    private readonly Func<DesktopPreferences> preferences;

    public UsageCounter(Func<DesktopPreferences> preferences)
    {
        this.preferences = preferences;
        first.Tick += (_, _) => { first.Stop(); _ = PingAsync(); };
        timer.Tick += (_, _) => _ = PingAsync();
        first.Start();
        timer.Start();
    }

    private static string IdPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Vaaluation", "usage-id");

    private static string InstallId()
    {
        try
        {
            if (File.Exists(IdPath) && Guid.TryParse(File.ReadAllText(IdPath).Trim(), out var saved))
                return saved.ToString("D");
            var id = Guid.NewGuid().ToString("D");
            Directory.CreateDirectory(Path.GetDirectoryName(IdPath)!);
            File.WriteAllText(IdPath, id);
            return id;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Guid.NewGuid().ToString("D");
        }
    }

    private async Task PingAsync()
    {
        var current = preferences();
        if (!current.SharesUsageCount || Endpoint.Contains("REPLACE_WITH", StringComparison.Ordinal)) return;
        var body = JsonSerializer.Serialize(new
        {
            id = InstallId(),
            platform = "windows",
            game = current.GameId,
            version = Program.Version,
        });
        try
        {
            using var content = new StringContent(body, Encoding.UTF8, "application/json");
            using var response = await Http.PostAsync(Endpoint, content);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException) { }
    }

    public void Dispose()
    {
        first.Dispose();
        timer.Dispose();
    }
}
