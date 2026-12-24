internal static class GameClients
{
    internal static readonly string[] Names =
        ["PathOfExile", "PathOfExile_x64", "PathOfExileSteam", "PathOfExile_x64Steam", "PathOfExile2", "PathOfExile2Steam",
         "PathOfExile2_x64", "PathOfExile2_x64Steam", "PathOfExileSteam_x64", "PathOfExile2Steam_x64"];

    internal static bool IsGame(string name) => Names.Contains(name, StringComparer.OrdinalIgnoreCase);
}
