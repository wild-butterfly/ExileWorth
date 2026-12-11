import Foundation
import React

/// JS access to `UpdateController`: the Settings → Updates section and the
/// update banner. Status changes arrive as the `vl:update-status` event.
@objc(VLUpdates)
final class VLUpdatesModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func getStatus(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { resolve(UpdateController.shared.status) }
  }

  @objc func checkForUpdates() {
    DispatchQueue.main.async { UpdateController.shared.checkForUpdates() }
  }

  @objc func installUpdate() {
    DispatchQueue.main.async { UpdateController.shared.installUpdate() }
  }

  @objc func setAutomaticChecks(
    _ enabled: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      UpdateController.shared.automaticChecks = enabled
      resolve(UpdateController.shared.status)
    }
  }
}
