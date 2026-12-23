package org.meshmesh.app.flash

import org.meshmesh.app.I18n
import android.content.Context
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.PowerManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.meshmesh.app.link.UsbLink
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Where the board is: the phone's USB port or a computer's (tools/usb_tcp_bridge.py). */
sealed class FlashPort {
    abstract val kind: String
    /** The port of the running firmware (ESP32: the ROM loader answers on the same one). */
    abstract fun open(context: Context): SerialIo
    /** nRF52: the serial DFU bootloader, entered with a 1200-baud touch; [access] asks Android for it. */
    abstract suspend fun nrfBootloader(context: Context, access: suspend (UsbDevice) -> Boolean): SerialIo

    class Usb(device: UsbDevice) : FlashPort() {
        override val kind = "usb"
        private val vid = device.vendorId
        private val pid = device.productId
        private val name = device.deviceName
        private fun devices(context: Context) = context.getSystemService(UsbManager::class.java).deviceList.values

        /** The board's own port: the same USB device, or the one with its IDs after a restart. */
        fun appDevice(context: Context): UsbDevice? =
            devices(context).filter { it.vendorId == vid && it.productId == pid }.let { l -> l.firstOrNull { it.deviceName == name } ?: l.firstOrNull() }

        override fun open(context: Context): SerialIo = UsbSerialIo(context, appDevice(context) ?: throw IOException(I18n.t("Плата по USB не найдена")))

        override suspend fun nrfBootloader(context: Context, access: suspend (UsbDevice) -> Boolean): SerialIo {
            var boot = devices(context).firstOrNull(UsbLink::isNrfBootloader) // already there after a failed update
            if (boot == null) {
                val app = appDevice(context) ?: throw IOException(I18n.t("Плата по USB не найдена"))
                UsbSerialIo(context, app).use { it.setBaud(1200); it.setDtr(true); Thread.sleep(100); it.setDtr(false); Thread.sleep(100) }
                for (i in 0 until 40) { delay(500); boot = devices(context).firstOrNull(UsbLink::isNrfBootloader); if (boot != null) break }
                boot ?: throw IOException(I18n.t("Плата не вошла в загрузчик: дважды быстро нажмите на ней RESET и повторите"))
            }
            if (!access(boot)) throw IOException(I18n.t("Нет доступа к загрузчику платы: разрешите USB в запросе Android"))
            return UsbSerialIo(context, boot).also { it.setDtr(true) }
        }
    }

    class Tcp(val host: String, val port: Int) : FlashPort() {
        override val kind = "tcp"
        override fun open(context: Context): SerialIo = TcpSerialIo(host, port)
        override suspend fun nrfBootloader(context: Context, access: suspend (UsbDevice) -> Boolean): SerialIo =
            TcpSerialIo(host, port).also { io -> runCatching { io.nrfBootloader() }.onFailure { io.close(); throw it } }
    }
}

/**
 * The firmware of the site (firmware/boards.json and the board's manifest.json, as the browser
 * installer writes them, tools/pages.py) written over USB with the ROM loader: bootloader,
 * partition table, boot_app0 and the application at their offsets. NVS (key, settings, contacts)
 * and LittleFS (history) stay; the language stays too (the plain partitions.bin, no language mark).
 */
class FirmwareUpdate(private val context: Context, private val port: FlashPort, private val env: String, private val lang: String?,
                     private val access: suspend (UsbDevice) -> Boolean, private val onState: (JSONObject) -> Unit) {
    /** ESP32: [parts] with their offsets; nRF52: [dfu], the application and its init packet (site paths). */
    class Target(val env: String, val name: String, val chip: String, val flashSize: Int, val version: String,
                 val parts: List<Part>, val root: String, val dfu: Pair<String, String>? = null)
    /** [sha256] is empty where the site does not give it. */
    class Part(val path: String, val offset: Int, val sha256: String)
    private class NotFound(message: String) : IOException(message)

    private fun state(message: String, progress: Int? = null) =
        onState(JSONObject().put("state", "flashing").put("kind", port.kind).put("message", message).put("progress", progress ?: JSONObject.NULL))

    /** Downloads, writes and restarts the board; throws with a message for the person on failure. */
    suspend fun run(): Target = withContext(Dispatchers.IO) {
        val lock = context.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "meshmesh:firmware")
        lock.acquire(15 * 60_000L)
        try {
            state(I18n.t("Загрузка прошивки с сайта…"))
            val target = target(env, lang)
            target.dfu?.let { (bin, dat) -> nrf(get(target.root + bin), get(target.root + dat)); return@withContext target }
            val parts = target.parts.mapIndexed { i, p ->
                state(I18n.t("Загрузка {0} ({1}/{2})…", p.path, i + 1, target.parts.size))
                val data = get(target.root + "firmware/${target.env}/${p.path}")
                if (p.sha256.isNotEmpty() && MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) } != p.sha256)
                    throw IOException(I18n.t("Файлы прошивки с сайта не сходятся: обновление отменено"))
                EspLoader.Part(p.offset, data, p.path)
            }
            check(parts)
            state(I18n.t("Перевод платы в загрузчик…"))
            port.open(context).use { io ->
                val loader = EspLoader(io) { state(it) }
                loader.connect()
                if (loader.chip?.title != target.chip) throw IOException(I18n.t("На плате {0}, а прошивка для {1}: обновление отменено", loader.chip?.title, target.chip))
                loader.changeBaud(460800)
                loader.flash(parts, target.flashSize) { what, done, total -> state(what, (done * 100 / total).toInt()) }
                state(I18n.t("Перезапуск платы…"), 100)
                loader.reset()
            }
            target
        } finally {
            if (lock.isHeld) lock.release()
        }
    }

    /** nRF52: the application only, by the bootloader's serial DFU; the language field stays "--" (the setting is kept). */
    private suspend fun nrf(image: ByteArray, init: ByteArray) {
        if (!NrfDfu.initMatches(image, init) || image.size < 100_000 || image.size > 0xC0000)
            throw IOException(I18n.t("Файлы прошивки с сайта не сходятся: обновление отменено"))
        state(I18n.t("Перевод платы в загрузчик…"))
        port.nrfBootloader(context, access).use { io -> NrfDfu.flash(io, image, init) { what, p -> state(what, p) } }
        state(I18n.t("Запуск новой прошивки…"), 100)
    }

    /** The files must be what the site's installer writes: DIO bootloader, partition table, application. */
    private fun check(parts: List<EspLoader.Part>) {
        for (p in parts) {
            val d = p.data
            val ok = when (p.name) {
                "bootloader.bin" -> d.size > 1024 && d[0] == 0xE9.toByte() && d[2].toInt() == 2 // DIO: QIO boot-looped these boards
                "partitions.bin" -> d.size <= 0x1000 && d[0] == 0xAA.toByte() && d[1] == 0x50.toByte()
                "boot_app0.bin" -> d.size == 8192
                "firmware.bin" -> d.size > 100_000 && d[0] == 0xE9.toByte()
                else -> false
            }
            if (!ok) throw IOException(I18n.t("Файл {0} с сайта не похож на прошивку: обновление отменено", p.name))
        }
    }

    companion object {
        /** This fork's builds first (branch "firmware", .github/workflows/firmware.yml), then the original project's site. */
        private val FEEDS = listOf("https://raw.githubusercontent.com/looneyr8/meshmesh/firmware/", "https://ikrasnodymov.github.io/meshmesh/")

        /** The site's build for this board: [env] is status "board"; Heltec V4 R8 reports heltec_v4 too. */
        fun envFor(status: JSONObject): String {
            val board = status.optString("board")
            return if (board == "heltec_v4" && status.optLong("psram") > 3_000_000) "heltec_v4_r8" else board
        }

        /**
         * The screen language whose nRF52 image to install: the one the running image carries besides
         * English and Russian (status "langs"), or for firmware before per-language images its setting.
         */
        suspend fun langFor(status: JSONObject, config: suspend () -> JSONObject): String? {
            if (status.has("langs")) return status.optString("langs").split(' ').firstOrNull { it.isNotEmpty() && it != "en" && it != "ru" }
            return try { config().optString("lang").takeIf { it.isNotEmpty() } } catch (e: Exception) { if (e is kotlinx.coroutines.CancellationException) throw e; null }
        }

        /** [lang]: an nRF52 board gets the image with that screen language (lang_images; en and ru are in every one). */
        fun target(env: String, lang: String? = null): Target {
            for (root in FEEDS) {
                val boards = try { JSONObject(String(get(root + "firmware/boards.json"))) } catch (e: NotFound) { continue } // nothing published there yet
                val list = boards.getJSONArray("boards")
                val b = (0 until list.length()).map { list.getJSONObject(it) }.firstOrNull { it.optString("env") == env } ?: continue
                return target(root, boards.optString("version"), b, lang)
            }
            throw IOException(I18n.t("На сайте нет прошивки для этой платы ({0})", env))
        }

        private fun target(root: String, version: String, b: JSONObject, lang: String?): Target {
            val env = b.getString("env")
            b.optJSONObject("dfu")?.let { base ->
                val d = lang?.let { b.optJSONObject("lang_images")?.optJSONObject(it) } ?: base
                return Target(env, b.optString("name"), b.optString("chip"), 0, version, emptyList(), root, d.getString("bin") to d.getString("dat"))
            }
            val manifest = JSONObject(String(get(root + "firmware/$env/manifest.json")))
            val build = manifest.getJSONArray("builds").getJSONObject(0)
            val parts = build.getJSONArray("parts").let { a -> (0 until a.length()).map { a.getJSONObject(it) }.map { Part(it.getString("path"), it.getInt("offset"), it.optString("sha256")) } }
            if (parts.map { it.path } != listOf("bootloader.bin", "partitions.bin", "boot_app0.bin", "firmware.bin"))
                throw IOException(I18n.t("Неожиданный состав прошивки на сайте"))
            val size = Regex("(\\d+)MB").find(b.optString("flash"))?.groupValues?.get(1)?.toInt() ?: throw IOException(I18n.t("Неизвестный объём flash"))
            return Target(env, b.optString("name"), build.getString("chipFamily"), size shl 20, version, parts, root)
        }

        private fun get(url: String): ByteArray {
            val c = URL(url).openConnection() as HttpURLConnection
            c.connectTimeout = 10_000; c.readTimeout = 30_000; c.useCaches = false
            try {
                if (c.responseCode == 404) throw NotFound(I18n.t("Сайт ответил {0} на {1}", 404, url.substringAfterLast('/')))
                if (c.responseCode != 200) throw IOException(I18n.t("Сайт ответил {0} на {1}", c.responseCode, url.substringAfterLast('/')))
                return c.inputStream.use { it.readBytes() }
            } catch (e: java.net.UnknownHostException) {
                throw IOException(I18n.t("Нет интернета: прошивка скачивается с сайта"))
            } finally { c.disconnect() }
        }
    }
}
