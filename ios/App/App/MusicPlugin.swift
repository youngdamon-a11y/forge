import Capacitor
import MediaPlayer
import UIKit

/// Controls the Music app, so whatever is playing there carries on when you leave Forge.
@objc(MusicPlugin)
public class MusicPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MusicPlugin"
    public let jsName = "ForgeMusic"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "toggle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "next", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "previous", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playlists", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playPlaylist", returnType: CAPPluginReturnPromise)
    ]

    /// Created on first use, after you've agreed, because touching it is what triggers Apple's question.
    private var player: MPMusicPlayerController?
    private var artworkFor: MPMediaEntityPersistentID?

    private var authorized: Bool { MPMediaLibrary.authorizationStatus() == .authorized }

    @objc func requestAccess(_ call: CAPPluginCall) {
        MPMediaLibrary.requestAuthorization { status in
            call.resolve(["authorized": status == .authorized])
        }
    }

    @objc func state(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // A screen has just opened, so it needs the artwork even if the track is the same.
            self.artworkFor = nil
            call.resolve(self.nowPlaying())
        }
    }

    @objc func toggle(_ call: CAPPluginCall) {
        control(call) { $0.playbackState == .playing ? $0.pause() : $0.play() }
    }

    @objc func next(_ call: CAPPluginCall) {
        control(call) { $0.skipToNextItem() }
    }

    @objc func previous(_ call: CAPPluginCall) {
        // Like the Music app: back to the start first, then to the track before.
        control(call) { $0.currentPlaybackTime > 3 ? $0.skipToBeginning() : $0.skipToPreviousItem() }
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: "music://") else { return call.reject("Couldn't open Music.") }
            UIApplication.shared.open(url) { opened in
                opened ? call.resolve() : call.reject("The Music app isn't installed.")
            }
        }
    }

    @objc func playlists(_ call: CAPPluginCall) {
        guard authorized else { return call.reject("Forge isn't allowed to use Apple Music.") }
        let found = MPMediaQuery.playlists().collections ?? []
        let rows: [[String: Any]] = found.compactMap { item in
            guard let list = item as? MPMediaPlaylist, list.count > 0 else { return nil }
            return ["id": String(list.persistentID), "name": list.name ?? "Playlist", "count": list.count]
        }
        call.resolve(["playlists": rows])
    }

    @objc func playPlaylist(_ call: CAPPluginCall) {
        guard let id = call.getString("id").flatMap({ UInt64($0) }) else { return call.reject("That playlist is gone.") }
        control(call) { player in
            let query = MPMediaQuery.playlists()
            query.addFilterPredicate(MPMediaPropertyPredicate(value: NSNumber(value: id), forProperty: MPMediaPlaylistPropertyPersistentID))
            player.setQueue(with: query)
            player.play()
        }
    }

    // MARK: Plumbing

    private func control(_ call: CAPPluginCall, _ action: @escaping (MPMusicPlayerController) -> Void) {
        DispatchQueue.main.async {
            guard let player = self.ready() else { return call.reject("Forge isn't allowed to use Apple Music.") }
            action(player)
            call.resolve()
        }
    }

    private func ready() -> MPMusicPlayerController? {
        guard authorized else { return nil }
        if let player { return player }
        let system = MPMusicPlayerController.systemMusicPlayer
        player = system
        for name in [Notification.Name.MPMusicPlayerControllerNowPlayingItemDidChange, .MPMusicPlayerControllerPlaybackStateDidChange] {
            NotificationCenter.default.addObserver(self, selector: #selector(changed), name: name, object: system)
        }
        system.beginGeneratingPlaybackNotifications()
        return system
    }

    @objc private func changed() {
        DispatchQueue.main.async { self.notifyListeners("change", data: self.nowPlaying()) }
    }

    private func nowPlaying() -> [String: Any] {
        guard let player = ready() else { return ["authorized": false, "playing": false] }
        var out: [String: Any] = ["authorized": true, "playing": player.playbackState == .playing]
        guard let item = player.nowPlayingItem else { return out }
        out["title"] = item.title ?? "Unknown track"
        if let artist = item.artist { out["artist"] = artist }
        // Pictures are big, so send one only when the track changes.
        if artworkFor != item.persistentID || item.persistentID == 0 {
            artworkFor = item.persistentID
            if let jpeg = item.artwork?.image(at: CGSize(width: 120, height: 120))?.jpegData(compressionQuality: 0.8) {
                out["artwork"] = "data:image/jpeg;base64," + jpeg.base64EncodedString()
            }
        }
        return out
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        player?.endGeneratingPlaybackNotifications()
    }
}
