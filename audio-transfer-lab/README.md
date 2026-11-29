# Audio transfer recovery candidate

This branch is NOT the live Unified release. It adds an isolated test lab, the preload player, one uploaded byte-verified WAV (radio_knob.wav), and the complete 31-sample Git blob manifest. The other 30 WAVs are not yet in GitHub; import Unified_Audio_Bank.json into the test lab to exercise the exact source recordings locally. Engine/APU, locked assets, and the production cockpit are unchanged.

Root causes: direct Git DNS failure in the execution environment; the main Pages build also overlays a pinned standalone runtime. Publishing requires transferring the remaining WAVs and integrating/validating the event bridge against that pinned runtime, not force pushing main.

Run node panel-mosaic-lab/cockpit/audio-sounds-v1/test-player.cjs. Serve repository locally and open audio-transfer-lab/index.html for browser verification. Existing production warning owners remain untouched.
