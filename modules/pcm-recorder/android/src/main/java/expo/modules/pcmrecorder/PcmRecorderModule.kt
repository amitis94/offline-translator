package expo.modules.pcmrecorder

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.max

class PcmRecorderModule : Module() {
  private var recorder: AudioRecord? = null
  private var thread: Thread? = null
  @Volatile private var running = false
  private val pcm = ByteArrayOutputStream()
  private var rate = 16000

  override fun definition() = ModuleDefinition {
    Name("PcmRecorder")

    // Android 권한은 JS(PermissionsAndroid)에서 요청한다
    AsyncFunction("requestPermission") { true }

    AsyncFunction("start") { sampleRate: Int -> startRecording(sampleRate) }

    AsyncFunction("stop") { path: String -> stopRecording(path) }

    // 앱 프로세스가 실제로 쓰는 메모리(PSS, MB). 모델 비교용으로 화면에 보여 준다
    Function("memoryMB") { (android.os.Debug.getPss() / 1024).toInt() }
  }

  @SuppressLint("MissingPermission")
  private fun startRecording(sampleRate: Int) {
    if (running) return
    rate = sampleRate
    val minBuf = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    if (minBuf <= 0) throw CodedException("ERR_PCM_BUFFER", "이 기기에서 ${sampleRate}Hz 녹음을 지원하지 않습니다", null)
    val rec = try {
      AudioRecord(
        MediaRecorder.AudioSource.VOICE_RECOGNITION,
        sampleRate,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        max(minBuf * 4, sampleRate * 2),
      )
    } catch (e: SecurityException) {
      throw CodedException("ERR_PCM_PERMISSION", "마이크 권한이 없습니다", e)
    }
    if (rec.state != AudioRecord.STATE_INITIALIZED) {
      rec.release()
      throw CodedException("ERR_PCM_INIT", "마이크를 열지 못했습니다 (다른 앱이 사용 중일 수 있음)", null)
    }
    synchronized(pcm) { pcm.reset() }
    recorder = rec
    running = true
    rec.startRecording()
    thread = Thread {
      val chunk = ByteArray(minBuf)
      while (running) {
        val n = rec.read(chunk, 0, chunk.size)
        if (n > 0) synchronized(pcm) { pcm.write(chunk, 0, n) }
      }
    }.also { it.start() }
  }

  private fun stopRecording(path: String): Map<String, Any> {
    running = false
    thread?.join(1500)
    thread = null
    recorder?.let {
      try { it.stop() } catch (_: Exception) {}
      it.release()
    }
    recorder = null
    val data = synchronized(pcm) { pcm.toByteArray() }

    var peak = 0
    val samples = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
    while (samples.hasRemaining()) peak = max(peak, abs(samples.get().toInt()))

    val file = File(path.removePrefix("file://"))
    file.parentFile?.mkdirs()
    FileOutputStream(file).use { out ->
      out.write(wavHeader(data.size, rate))
      out.write(data)
    }
    return mapOf(
      "path" to file.absolutePath,
      "seconds" to data.size / 2.0 / rate,
      "peak" to peak / 32768.0,
    )
  }

  private fun wavHeader(dataLen: Int, sampleRate: Int): ByteArray {
    val b = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray()); b.putInt(36 + dataLen); b.put("WAVE".toByteArray())
    b.put("fmt ".toByteArray()); b.putInt(16); b.putShort(1); b.putShort(1)
    b.putInt(sampleRate); b.putInt(sampleRate * 2); b.putShort(2); b.putShort(16)
    b.put("data".toByteArray()); b.putInt(dataLen)
    return b.array()
  }
}
