using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace ExileWorth.Windows;

internal sealed class LaunchWatch
{
    private HashSet<(int Id, long Started)> known = [];
    private bool steamVisible;
    private readonly int session = GetSession();

    private static int GetSession()
    {
        using var current = Process.GetCurrentProcess();
        return current.SessionId;
    }

    // Steam may already be running silently at login. Detect its visible library
    // independently so reopening it from the tray counts, but a chat does not.
    internal static bool IsSteamWindow(string process, string title) =>
        (process.Equals("steam", StringComparison.OrdinalIgnoreCase) ||
         process.Equals("steamwebhelper", StringComparison.OrdinalIgnoreCase)) &&
        (title.Equals("Steam", StringComparison.OrdinalIgnoreCase) ||
         title.Equals("Steam Big Picture Mode", StringComparison.OrdinalIgnoreCase));

    internal bool Observe(HashSet<(int Id, long Started)> games, bool library)
    {
        bool launched = !games.IsSubsetOf(known) || (library && !steamVisible);
        known = games;
        steamVisible = library;
        return launched;
    }

    internal bool Poll()
    {
        HashSet<(int Id, long Started)> games = [];
        Dictionary<uint, string> steam = [];
        // One snapshot per poll. A game can be loading or elevated, so neither
        // a main window nor permission to query its start time is required.
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                try
                {
                    string name = process.ProcessName;
                    bool game = GameClients.IsGame(name);
                    if (!game && !name.Equals("steam", StringComparison.OrdinalIgnoreCase) &&
                        !name.Equals("steamwebhelper", StringComparison.OrdinalIgnoreCase)) continue;
                    if (process.SessionId != session) continue;
                    if (!game) { steam[(uint)process.Id] = name; continue; }
                    long started = 0;
                    try { started = process.StartTime.ToUniversalTime().Ticks; }
                    catch (System.ComponentModel.Win32Exception) { }
                    games.Add((process.Id, started));
                }
                catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
                { /* The process exited during the snapshot. */ }
            }
        }

        bool visible = false;
        if (steam.Count != 0)
        {
            var title = new StringBuilder(128);
            EnumWindows((window, _) =>
            {
                if (!IsWindowVisible(window) || IsIconic(window)) return true;
                GetWindowThreadProcessId(window, out uint pid);
                if (!steam.TryGetValue(pid, out var owner)) return true;
                if (GetWindowText(window, title, title.Capacity) > 0 && IsSteamWindow(owner, title.ToString()))
                    visible = true;
                return !visible;
            }, 0);
        }
        return Observe(games, visible);
    }

    private delegate bool Visit(nint window, nint state);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Visit visit, nint state);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint window, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(nint window, StringBuilder title, int size);
}
