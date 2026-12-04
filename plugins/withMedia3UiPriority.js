const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// @qyplayer/withMedia3UiPriority';

const GRADLE_SNIPPET = `
${MARKER}
// react-native-video uses androidx.media3:media3-ui while react-native-track-player
// transitively pulls in legacy com.google.android.exoplayer:exoplayer-ui.
// Both libraries ship identically-named XML layouts (exo_player_view.xml, etc.),
// causing ExoPlayer2's AspectRatioFrameLayout to shadow Media3's at runtime.
// Extracting Media3's layout XMLs into an app-level resource dir ensures Media3 always wins.
def media3UiResDir = layout.buildDirectory.dir("generated/media3UiRes")

android {
    sourceSets {
        main {
            res.srcDir(media3UiResDir.get().asFile)
        }
    }
}

tasks.register("prepareMedia3UiResources") {
    outputs.dir(media3UiResDir)
    doLast {
        def outDir = media3UiResDir.get().asFile
        outDir.deleteDir()
        outDir.mkdirs()

        def preferDebug = gradle.startParameter.taskNames.any { it.toLowerCase().contains("debug") }
        def configNames = preferDebug ?
            ["debugRuntimeClasspath", "releaseRuntimeClasspath"] :
            ["releaseRuntimeClasspath", "debugRuntimeClasspath"]
        def candidateConfigs = configNames
            .collect { configurations.findByName(it) }
            .findAll { it != null && it.canBeResolved }

        String media3Version = null
        for (cfg in candidateConfigs) {
            def comp = cfg.incoming.resolutionResult.allComponents.find {
                it.moduleVersion?.group == "androidx.media3" &&
                it.moduleVersion?.name == "media3-ui"
            }
            if (comp != null) {
                media3Version = comp.moduleVersion.version
                break
            }
        }

        if (media3Version == null) {
            media3Version = rootProject.ext.has("media3Version") ?
                rootProject.ext.get("media3Version").toString() :
                "1.8.0"
        }

        def aarConfig = configurations.detachedConfiguration(
            dependencies.create("androidx.media3:media3-ui:\${media3Version}@aar")
        )
        aarConfig.transitive = false
        File media3UiAar = aarConfig.singleFile

        copy {
            from zipTree(media3UiAar)
            include "res/layout/**/*.xml"
            include "res/layout-*/**/*.xml"
            eachFile { fcd ->
                def segments = fcd.relativePath.segments
                if (segments.length > 1) {
                    fcd.relativePath = new org.gradle.api.file.RelativePath(
                        true,
                        java.util.Arrays.copyOfRange(segments, 1, segments.length)
                    )
                }
            }
            includeEmptyDirs = false
            into outDir
        }
    }
}

tasks.configureEach { task ->
    if (
        task.name == "preBuild" ||
        (task.name.startsWith("map") && task.name.endsWith("SourceSetPaths")) ||
        (task.name.startsWith("merge") && task.name.endsWith("Resources")) ||
        (task.name.startsWith("generate") && task.name.endsWith("Resources")) ||
        (task.name.startsWith("parse") && task.name.endsWith("LocalResources"))
    ) {
        task.dependsOn("prepareMedia3UiResources")
    }
}
`;

module.exports = function withMedia3UiPriority(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      throw new Error(
        `withMedia3UiPriority expects groovy app/build.gradle, got ${modConfig.modResults.language}`
      );
    }

    if (!modConfig.modResults.contents.includes(MARKER)) {
      modConfig.modResults.contents = `${modConfig.modResults.contents.trimEnd()}\n${GRADLE_SNIPPET}`;
    }

    return modConfig;
  });
};
