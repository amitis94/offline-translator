import AVFoundation
import ExpoModulesCore

public class PcmRecorderModule: Module {
  private var recorder: AVAudioRecorder?
  private var url: URL?

  public func definition() -> ModuleDefinition {
    Name("PcmRecorder")

    // 앱 프로세스의 메모리 사용량(phys_footprint, MB)
    Function("memoryMB") { () -> Int in
      var info = task_vm_info_data_t()
      var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
      let kr = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
          task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
        }
      }
      return kr == KERN_SUCCESS ? Int(info.phys_footprint / 1024 / 1024) : 0
    }

    AsyncFunction("requestPermission") { (promise: Promise) in
      if #available(iOS 17.0, *) {
        AVAudioApplication.requestRecordPermission { granted in promise.resolve(granted) }
      } else {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in promise.resolve(granted) }
      }
    }

    AsyncFunction("start") { (sampleRate: Int) in
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
      try session.setActive(true)
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("rec-\(UUID().uuidString).wav")
      let settings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: sampleRate,
        AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 16,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false,
      ]
      let rec = try AVAudioRecorder(url: tmp, settings: settings)
      rec.isMeteringEnabled = true
      guard rec.record() else {
        throw Exception(name: "ERR_PCM_START", description: "녹음을 시작하지 못했습니다 (마이크 권한 확인)")
      }
      self.recorder = rec
      self.url = tmp
    }

    AsyncFunction("stop") { (path: String) -> [String: Any] in
      guard let rec = self.recorder, let src = self.url else {
        throw Exception(name: "ERR_PCM_NOT_RECORDING", description: "녹음 중이 아닙니다")
      }
      rec.updateMeters()
      let peakDb = rec.peakPower(forChannel: 0)
      let seconds = rec.currentTime
      rec.stop()
      self.recorder = nil
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
      let dest = URL(fileURLWithPath: path.replacingOccurrences(of: "file://", with: ""))
      try? FileManager.default.removeItem(at: dest)
      try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
      try FileManager.default.moveItem(at: src, to: dest)
      return ["path": dest.path, "seconds": seconds, "peak": pow(10, Double(peakDb) / 20)]
    }
  }
}
