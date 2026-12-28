# Sources

The invariant list, the "count every case" rule, the plant-a-bug rule, the order of work, the reference matching order and the playtest note are choices of this skill; no source states them.

- fast-check, "What is Property-Based Testing?" - https://fast-check.dev/docs/introduction/what-is-property-based-testing/ - supports: properties over generated inputs, shrinking - checked 2026-12-28
- fast-check, "Model based testing" - https://fast-check.dev/docs/advanced/model-based-testing/ - supports: commands with check and run, fc.commands, modelRun, replayPath with seed and path - checked 2026-12-28
- fast-check, "Read test reports" - https://fast-check.dev/docs/tutorials/quick-start/read-test-reports/ - supports: seed and path printed on failure and passed back to replay - checked 2026-12-28
- fast-check, "Runners" (website/docs/reference/runners.md) - https://github.com/dubzzz/fast-check/blob/main/website/docs/reference/runners.md - supports: fc.assert, fc.statistics - checked 2026-12-28
- fast-check, published types of 5.0.1 - https://unpkg.com/fast-check@5.0.1/lib/fast-check.d.ts - supports: current major 5; assert, property, record, array, integer, jsonValue, modelRun, commands signatures - checked 2026-12-28
- Git, "git-bisect documentation" - https://git-scm.com/docs/git-bisect - supports: bisect run exit codes, 125 to skip - checked 2026-12-28
- Playwright, "Visual comparisons" - https://playwright.dev/docs/test-snapshots - supports: toHaveScreenshot, first run writes the reference, two equal captures, per browser and platform names, threshold default 0.2, maxDiffPixels, update-snapshots, host differences - checked 2026-12-28
- Playwright, "PageAssertions" - https://playwright.dev/docs/api/class-pageassertions - supports: screenshot options mask, animations, maxDiffPixelRatio - checked 2026-12-28
- Playwright, "Clock" - https://playwright.dev/docs/clock - supports: page.clock.setFixedTime - checked 2026-12-28
- Chromium, "Using Chromium with SwiftShader" - https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md - supports: the flags for SwiftShader WebGL; automatic fallback is deprecated - checked 2026-12-28
- Godot docs, "Using Viewports" - https://docs.godotengine.org/en/stable/tutorials/rendering/viewports.html - supports: get_image, frame_post_draw - checked 2026-12-28
- Godot docs, "Command line tutorial" - https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html - supports: --headless, --fixed-fps - checked 2026-12-28
- Godot, Image class reference source - https://github.com/godotengine/godot/blob/master/doc/classes/Image.xml - supports: compute_image_metrics - checked 2026-12-28
- Unity, "Graphics Test Framework" 9.0 manual - https://docs.unity3d.com/Packages/com.unity.testframework.graphics@9.0/manual/index.html - supports: test images against references, version 9.0.0-pre.43 - checked 2026-12-28
- Unity Manual, "Editor command line arguments" - https://docs.unity3d.com/6000.3/Documentation/Manual/EditorCommandLineArguments.html - supports: -nographics does not initialise the graphics device - checked 2026-12-28
- three.js docs, "RoomEnvironment" - https://threejs.org/docs/pages/RoomEnvironment.html - supports: neutral environment through PMREMGenerator.fromScene - checked 2026-12-28
- CAVE Academy, "Setting your mid grey value" - https://caveacademy.com/wiki/post-production-assets/surfacing/surfacing-training/setting-your-mid-grey-value/ - supports: 0.18 grey ball base colour as a common studio value - checked 2026-12-28
- CAVE Academy, "Using the Macbeth chart, grey and chrome balls" - https://caveacademy.com/using-the-macbeth-chart-grey-and-chrome-balls-for-look-dev-and-lighting/ - supports: chart and balls as look development references - checked 2026-12-28
- Wang et al., "Large Language Models are not Fair Evaluators" - https://arxiv.org/abs/2305.17926 - supports: model judges are affected by answer order - checked 2026-12-28
- Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena" - https://arxiv.org/abs/2306.05685 - supports: position bias in model judges - checked 2026-12-28
- Bun docs, "Bundler" - https://bun.com/docs/bundler - supports: Bun.build and its outputs - checked 2026-12-28
