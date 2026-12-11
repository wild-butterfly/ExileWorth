import AppKit
import Foundation

/// Finds the running Path of Exile process using supported APIs only.
enum GameLocator {
  /// Bundle identifiers for the macOS Path of Exile 1 client. `com.GGG.PathOfExile`
  /// is the identifier shipped by both the Steam and standalone builds; compared
  /// case-insensitively because the casing is not guaranteed stable.
  private static let bundleIdentifiers: Set<String> = [
    "com.ggg.pathofexile"
  ]

  private static let processNames: Set<String> = [
    "Path of Exile",
    "PathOfExile",
    "Path of Exile 2",
    "PathOfExile2",
  ]

  /// "poe2" for a Path of Exile 2 client, else "poe1". The two games ship
  /// alike-named apps, so the bundle identifier, name and install folder
  /// ("Path of Exile 2") are all checked.
  static func game(of app: NSRunningApplication) -> String {
    let id = app.bundleIdentifier?.lowercased() ?? ""
    let name = app.localizedName ?? ""
    let path = app.bundleURL?.path ?? ""
    if id.contains("pathofexile2") || name.hasSuffix("2") || path.contains("Path of Exile 2") {
      return "poe2"
    }
    return "poe1"
  }

  /// The running client of one game, if any.
  static func runningGame(for game: String) -> NSRunningApplication? {
    NSWorkspace.shared.runningApplications.first { app in
      isGame(app) && Self.game(of: app) == game
    }
  }

  /// The running game client, preferring the one in front: with both games
  /// open, the copy keystroke and chat go to the one the user is playing.
  static func runningGame() -> NSRunningApplication? {
    if let front = NSWorkspace.shared.frontmostApplication, isGame(front) {
      return front
    }
    return NSWorkspace.shared.runningApplications.first(where: isGame)
  }

  private static func isGame(_ app: NSRunningApplication) -> Bool {
    if let bundleID = app.bundleIdentifier?.lowercased(),
      bundleIdentifiers.contains(bundleID) || bundleID.contains("pathofexile")
    {
      return true
    }
    if let name = app.localizedName, processNames.contains(name) {
      return true
    }
    return false
  }

  static var isGameRunning: Bool {
    runningGame() != nil
  }
}
