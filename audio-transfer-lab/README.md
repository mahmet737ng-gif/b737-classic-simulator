# Non-propulsion audio candidate

All 31 initial adapter WAV assets are staged and verified against their Git blob hashes. The release overlay mounts the independent audio bank into the pinned GitHub-only Unified release, preserves all existing warning and propulsion owners, and fails closed on asset or source-hook drift. The four TCAS recordings are loaded but not enabled until the actual owner is confirmed. Other warning/contract samples remain outside this release.

Tests: `node panel-mosaic-lab/cockpit/audio-sounds-v1/test-player.cjs` and `node tools/audio-release/test-overlay.cjs`. The test lab is isolated; full browser cockpit verification is still required.
