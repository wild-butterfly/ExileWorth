using ExileWorth.Windows;

static void Check(bool condition, string label)
{
    if (!condition) throw new Exception(label);
    Console.WriteLine("PASS " + label);
}
var watch = new LaunchWatch();
Check(!watch.Observe([], false), "Quiet sign-in");
Check(watch.Observe([], true), "Open Steam");
Check(!watch.Observe([], true), "No repeated reveal");
Check(watch.Observe([(15, 123)], true), "Game launch while Steam remains open");
Check(!watch.Observe([(15, 123)], false), "Closing Steam does not trigger a launch");
Check(watch.Observe([(15, 123)], true), "Restore Steam from tray");
Check(watch.Observe([(15, 456)], true), "Game restarts with recycled PID");
Check(watch.Observe([(15, 456), (20, 0)], true), "Game with unreadable start time");
Check(!watch.Observe([(20, 0)], true), "Exiting one client");
Check(LaunchWatch.IsSteamWindow("SteamWebHelper", "Steam"), "Steam library");
Check(!LaunchWatch.IsSteamWindow("steamwebhelper", "Friends") &&
    !LaunchWatch.IsSteamWindow("other", "Steam"), "Exclude chat and unrelated windows");
Check(GameClients.IsGame("PathOfExile2_x64Steam") && GameClients.IsGame("PathOfExile2_x64")
    && !GameClients.IsGame("steam"), "PoE clients only for hotkeys");
