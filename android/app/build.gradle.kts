import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The app shows the device's own web interface (web/index.html, the source of include/PortalPage.h)
// and carries the firmware version it was built with.
val repo = rootProject.projectDir.parentFile
val versions = Properties().apply { repo.resolve("versions.properties").inputStream().use { load(it) } }
val firmwareVersion = versions.getProperty("firmware")
val androidVersion = versions.getProperty("android")
require(listOf(firmwareVersion, androidVersion).all { it.matches(Regex("(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)")) })
// CI numbers each published build (pages.yml: MM_VERSION_CODE) so that the app can update itself from the site.
val buildNumber = System.getenv("MM_VERSION_CODE")?.let { it.toInt().also { code -> require(code in 1..2100000000) } }
val webAssets = layout.buildDirectory.dir("generated/webAssets")
// The apps are called Manymesh; the shared page, host.js and texts say MeshMesh (windows/lib/brand.js does the same).
fun brand(text: String) = text.replace(Regex("""MeshMesh(?!WebDict|Lang|\\s)"""), "Manymesh").replace("MESHMESH", "MANYMESH")
    .replace(Regex("""([`'])meshmesh-(?=wigle|wardrive|area|private|maps|backup-\$|\$\{g)"""), "$1manymesh-")
val copyWeb by tasks.registering(Copy::class) {
    filteringCharset = "UTF-8"
    from(repo.resolve("web/index.html")) { filter { line -> brand(line) } }
    from(repo.resolve("android/app/src/main/host/host.js")) { filter { line -> brand(line) } }
    // The networks catalogue the page offers without internet (site/networks.json, tools/networks.py).
    from(repo.resolve("site/networks.json"))
    into(webAssets.map { it.dir("web") })
}
// The page's languages (i18n/web/<lang>.json) as it loads them: web/i18n/<lang>.js; the app's own texts use them too (I18n).
val webDicts by tasks.registering {
    val source = repo.resolve("i18n/web")
    val target = webAssets.map { it.dir("web/i18n") }
    inputs.dir(source)
    outputs.dir(target)
    doLast {
        val dir = target.get().asFile.apply { mkdirs() }
        source.listFiles { f -> f.extension == "json" }!!.forEach { f ->
            dir.resolve(f.nameWithoutExtension + ".js").writeText("globalThis.MeshMeshWebDict=" + brand(f.readText()) + ";\n")
        }
    }
}

android {
    namespace = "org.meshmesh.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.meshmesh.app"
        minSdk = 29
        targetSdk = 35
        versionCode = buildNumber ?: 1000000
        versionName = "$androidVersion+${buildNumber ?: "local"}"
        buildConfigField("String", "FIRMWARE", "\"$firmwareVersion\"")
        // Updates from the site install only over a build signed with the same project key.
        buildConfigField("boolean", "UPDATES", (System.getenv("MM_KEYSTORE") != null).toString())
    }
    buildFeatures { buildConfig = true }
    sourceSets["main"].assets.srcDir(webAssets)
    // The published APK is signed with the project key (MM_KEYSTORE, MM_KEYSTORE_PASSWORD) so that
    // it updates in place; local builds fall back to the debug key and install as is.
    val keystore = System.getenv("MM_KEYSTORE")?.let(::file)
    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = keystore
            storePassword = System.getenv("MM_KEYSTORE_PASSWORD")
            keyAlias = "meshmesh"
            keyPassword = System.getenv("MM_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    testOptions { unitTests.isReturnDefaultValues = true }
}

tasks.named("preBuild") { dependsOn(copyWeb, webDicts) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.github.mik3y:usb-serial-for-android:3.8.1")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0") // QR codes of MeshCore channels
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
}
