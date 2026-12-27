import Capacitor
import UIKit

/// The web view that shows the app, with Forge's own native features added.
class ForgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthPlugin())
        bridge?.registerPluginInstance(MusicPlugin())
        bridge?.registerPluginInstance(BackupPlugin())
    }
}
