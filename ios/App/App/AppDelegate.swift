import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

import AVFoundation

class StudioController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RadioPlugin())
    }
}

@objc(RadioPlugin)
public class RadioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RadioPlugin"
    public let jsName = "Radio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "volume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]
    private let audio = AVAudioSession.sharedInstance()
    private var player: AVPlayer?
    private var playback: NSKeyValueObservation?
    private var itemStatus: NSKeyValueObservation?
    private var retry: DispatchWorkItem?

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)),
            name: AVAudioSession.interruptionNotification, object: audio)
    }

    @objc private func interrupted(_ notice: Notification) {
        guard let type = notice.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              type == AVAudioSession.InterruptionType.ended.rawValue,
              let raw = notice.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt,
              AVAudioSession.InterruptionOptions(rawValue: raw).contains(.shouldResume),
              player != nil else { return }
        do {
            try audio.setActive(true)
            player?.play()
        } catch { report("Audio interrumpido · pulsa reanudar") }
    }

    private func report(_ text: String) {
        notifyListeners("state", data: ["message": text])
    }

    private func open(_ url: URL, volume: Float) {
        retry?.cancel()
        playback = nil
        itemStatus = nil
        player?.pause()
        let next = AVPlayer(url: url)
        player = next
        next.volume = volume
        next.currentItem?.preferredForwardBufferDuration = 1
        playback = next.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
            self?.report(player.timeControlStatus == .playing ? "Audio activo" : "En pausa o cargando")
        }
        itemStatus = next.currentItem?.observe(\.status, options: [.initial, .new]) { [weak self, weak next] item, _ in
            guard item.status == .failed else { return }
            DispatchQueue.main.async {
                guard let self = self, let next = next, self.player === next else { return }
                self.report("Audio interrumpido · reintentando")
                let job = DispatchWorkItem { [weak self, weak next] in
                    guard let self = self, let next = next, self.player === next else { return }
                    self.open(url, volume: next.volume)
                }
                self.retry = job
                DispatchQueue.main.asyncAfter(deadline: .now() + 4, execute: job)
            }
        }
        next.play()
    }

    @objc func play(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https" else { call.reject("HTTPS requerido"); return }
        DispatchQueue.main.async {
            do {
                try self.audio.setCategory(.playback, mode: .default, options: [.mixWithOthers])
                try self.audio.setActive(true)
                self.open(url, volume: call.getFloat("value") ?? 0.8)
                call.resolve()
            } catch { call.reject("No se pudo activar el audio") }
        }
    }

    @objc func volume(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.player?.volume = call.getFloat("value") ?? 0.8
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.retry?.cancel()
            self.playback = nil
            self.itemStatus = nil
            self.player?.pause()
            self.player = nil
            try? self.audio.setActive(false, options: [.notifyOthersOnDeactivation])
            call.resolve()
        }
    }
}
