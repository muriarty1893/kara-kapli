package expo.modules.inkreader

import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext
import com.google.mlkit.vision.digitalink.recognition.WritingArea
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** One field of the receipt to read: its strokes as flat [x0, y0, x1, y1, …] lists, and the field's size. */
class InkPiece : Record {
  @Field var strokes: List<List<Double>> = emptyList()
  @Field var width: Double = 0.0
  @Field var height: Double = 0.0
  @Field var preContext: String = ""
}

/**
 * Reads handwriting on the phone with ML Kit Digital Ink. Nothing leaves the phone except the one-time
 * model download from Google; after that it works offline.
 */
class InkReaderModule : Module() {
  private val model: DigitalInkRecognitionModel by lazy {
    val id = DigitalInkRecognitionModelIdentifier.fromLanguageTag("tr-TR")
      ?: throw IllegalStateException("No Turkish handwriting model")
    DigitalInkRecognitionModel.builder(id).build()
  }
  private var recognizer: DigitalInkRecognizer? = null

  private fun client(): DigitalInkRecognizer =
    recognizer ?: DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build()).also { recognizer = it }

  private fun inkOf(piece: InkPiece): Ink {
    val ink = Ink.builder()
    for (points in piece.strokes) {
      if (points.size < 2) continue
      val stroke = Ink.Stroke.builder()
      var i = 0
      while (i + 1 < points.size) {
        stroke.addPoint(Ink.Point.create(points[i].toFloat(), points[i + 1].toFloat()))
        i += 2
      }
      ink.addStroke(stroke.build())
    }
    return ink.build()
  }

  /** Reads the pieces one after another; each gives its candidates, best first (empty when unreadable). */
  private fun readFrom(index: Int, pieces: List<InkPiece>, out: MutableList<List<String>>, promise: Promise) {
    if (index >= pieces.size) {
      promise.resolve(out)
      return
    }
    val piece = pieces[index]
    if (piece.strokes.isEmpty()) {
      out.add(emptyList())
      readFrom(index + 1, pieces, out, promise)
      return
    }
    val context = RecognitionContext.builder()
      .setPreContext(piece.preContext)
      .setWritingArea(WritingArea(piece.width.toFloat(), piece.height.toFloat()))
      .build()
    client().recognize(inkOf(piece), context)
      .addOnSuccessListener { result ->
        out.add(result.candidates.map { it.text })
        readFrom(index + 1, pieces, out, promise)
      }
      .addOnFailureListener { e -> promise.reject("ERR_INK_READ", e.message ?: "Could not read the handwriting", e) }
  }

  override fun definition() = ModuleDefinition {
    Name("InkReader")

    AsyncFunction("isModelReady") { promise: Promise ->
      RemoteModelManager.getInstance().isModelDownloaded(model)
        .addOnSuccessListener { promise.resolve(it) }
        .addOnFailureListener { e -> promise.reject("ERR_INK_MODEL", e.message ?: "Model check failed", e) }
    }

    AsyncFunction("downloadModel") { promise: Promise ->
      RemoteModelManager.getInstance().download(model, DownloadConditions.Builder().build())
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { e -> promise.reject("ERR_INK_DOWNLOAD", e.message ?: "Model download failed", e) }
    }

    AsyncFunction("recognize") { pieces: List<InkPiece>, promise: Promise ->
      readFrom(0, pieces, mutableListOf(), promise)
    }

    OnDestroy {
      recognizer?.close()
      recognizer = null
    }
  }
}
