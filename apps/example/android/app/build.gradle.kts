plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.margelo.nitroui")
}

val otaProofPort = providers.gradleProperty("nitroOtaProofPort")
if (otaProofPort.isPresent) {
  providers.gradleProperty("nitroOtaProofBuildDir").orNull?.let {
    layout.buildDirectory.set(file(it))
  }
}

// Contributors build as com.example.nitroui. Set NITROUI_APP_ID (or the Gradle property
// nitroui.appId) to build under your own registered application ID.
val appIdOverride = System.getenv("NITROUI_APP_ID")?.takeIf { it.isNotBlank() }
  ?: providers.gradleProperty("nitroui.appId").orNull

android {
  namespace = "com.example.nitroui"
  compileSdk = 36
  ndkVersion = "29.0.14206865"
  defaultConfig {
    applicationId = "com.example.nitroui"
    minSdk = 26
    targetSdk = 36
    versionCode = 10
    versionName = "1.0"
  }
  buildTypes {
    // Debug builds use the Android Gradle Plugin's default debug keystore (~/.android/debug.keystore),
    // which the plugin generates on first build.
    getByName("release") {
      // NitroUI 0.3.0 template: R8 shrinks release code and resources. The SDK's consumer rules keep
      // the JNI-resolved classes.
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
      // Caution! In production, you need to generate your own keystore file.
      // See https://developer.android.com/studio/publish/app-signing.
      signingConfig = signingConfigs.getByName("debug")
    }
  }
  if (otaProofPort.isPresent) {
    sourceSets.getByName("release") {
      manifest.srcFile("../../ota/android-proof/AndroidManifest.xml")
      res.srcDir("../../ota/android-proof/res")
    }
  }
}

// Applied after defaultConfig so the literal above stays the committed default.
appIdOverride?.let { android.defaultConfig.applicationId = it }

dependencies {
  val runtime = project(":runtime")
  implementation(runtime)
}

// The runtime task owns the split and HBC. Package the descriptor alongside its assets.
abstract class GenerateOtaDescriptor : Exec() {
  @get:OutputDirectory
  abstract val assetDirectory: DirectoryProperty
}

// Generates the NitroObserve resource from local configuration or the emulator test override.
abstract class GenerateObserveResource : Exec() {
  @get:OutputDirectory
  abstract val assetDirectory: DirectoryProperty
}

val observeTestEndpoint = providers.environmentVariable("NITRO_OBSERVE_ANDROID_TEST_ENDPOINT")
val observeTestKey = providers.environmentVariable("NITRO_OBSERVE_ANDROID_TEST_KEY")

androidComponents.onVariants(androidComponents.selector().withBuildType("release")) { variant ->
  val runtime = project(":runtime")
  val name = variant.name
  val bundleTask = ":runtime:bundle${name.replaceFirstChar { it.uppercase() }}JavaScript"
  val example = rootProject.projectDir.parentFile
  val generated = runtime.layout.buildDirectory.dir("generated/nitroUI")
  val descriptor = tasks.register<GenerateOtaDescriptor>("generate${name.replaceFirstChar { it.uppercase() }}OtaDescriptor") {
    dependsOn(bundleTask)
    assetDirectory.set(layout.buildDirectory.dir("generated/nitroOTA/$name"))
    // The fingerprint covers resolved native inputs outside the app project and Gradle's JS task.
    outputs.upToDateWhen { false }
    doFirst {
      val prepared = groovy.json.JsonSlurper().parse(example.resolve(".nitro/android/packages.json")) as Map<*, *>
      val assets = assetDirectory.get().asFile
      assets.mkdirs()
      val bundle = generated.get().asFile
      environment("NITRO_OTA_ANDROID_TEST_PORT", otaProofPort.getOrElse(""))
      commandLine(
        requireNotNull(prepared["bun"]), example.resolve("ota/descriptor.ts"), "android",
        bundle.resolve("assets/$name/main.js"), bundle.resolve("framework/$name/NitroUIFramework.c"),
        bundle.resolve("images/$name"), assets.resolve("nitro-ota.json"), variant.applicationId.get(),
      )
    }
  }
  variant.sources.assets?.addGeneratedSourceDirectory(descriptor, GenerateOtaDescriptor::assetDirectory)
  val observe = tasks.register<GenerateObserveResource>("generate${name.replaceFirstChar { it.uppercase() }}ObserveResource") {
    assetDirectory.set(layout.buildDirectory.dir("generated/nitroObserve/$name"))
    outputs.upToDateWhen { false }
    doFirst {
      val prepared = groovy.json.JsonSlurper().parse(example.resolve(".nitro/android/packages.json")) as Map<*, *>
      val assets = assetDirectory.get().asFile
      assets.mkdirs()
      environment("NITRO_OBSERVE_ANDROID_TEST_ENDPOINT", observeTestEndpoint.getOrElse(""))
      environment("NITRO_OBSERVE_ANDROID_TEST_KEY", observeTestKey.getOrElse(""))
      commandLine(
        requireNotNull(prepared["bun"]), example.resolve("observe/resource.ts"), "android",
        assets.resolve("nitro-observe.json"),
      )
    }
  }
  variant.sources.assets?.addGeneratedSourceDirectory(observe, GenerateObserveResource::assetDirectory)
}
