import Capacitor
import UIKit

/// Keeps a copy of your data in the Files app (On My iPhone, Forge) and shares copies anywhere you like.
@objc(BackupPlugin)
public class BackupPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BackupPlugin"
    public let jsName = "ForgeBackup"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    @objc func save(_ call: CAPPluginCall) {
        do {
            let folder = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            _ = try write(call, to: folder)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        let file: URL
        do {
            file = try write(call, to: FileManager.default.temporaryDirectory)
        } catch {
            return call.reject(error.localizedDescription, nil, error)
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else { return call.reject("Couldn't open the share sheet.") }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, error in
                try? FileManager.default.removeItem(at: file)
                if let error { return call.reject(error.localizedDescription, nil, error) }
                // The app records the backup date, so closing the sheet must not count as a backup.
                completed ? call.resolve() : call.reject("Cancelled", "CANCELLED")
            }
            self.setCenteredPopover(sheet)
            screen.present(sheet, animated: true)
        }
    }

    private func write(_ call: CAPPluginCall, to folder: URL) throws -> URL {
        guard let name = call.getString("name"), let text = call.getString("text") else {
            throw CocoaError(.fileWriteUnknown)
        }
        // Only the last part of the name, so a file can never land outside its folder.
        let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
        try Data(text.utf8).write(to: file, options: .atomic)
        return file
    }
}
