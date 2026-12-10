# RK Beach startup weight (10 December 2026)

Measured from the local GitHub Pages-format export. These are raw file bytes or HTTP requests from the test run, not CDN transfer totals. No physical-device FPS or memory improvement is claimed.

| Item | Measured size / count | Notes |
| --- | --- | --- |
| Primary beach scene | 284 mapped building footprints, 99 roads, 17 areas, 31 POIs | Buildings and road ribbons already batch into merged geometry; this is not a draw-call count. |
| Checked-in material images | 3 JPEGs, 167,605 bytes | Each 512 × 512. Runtime-generated sand and foam are separate. |
| Exported model folder | 26 files, 6,700,897 bytes | Includes credit file; not all files are requested on startup. |
| Local mobile software-WebGL test, before moving people to placeholders on the title screen | 10 GLBs requested, 4,538,196 bytes | Removing the global preload alone did not prevent these 10 requests. |
| Same local mobile test after moving people to placeholders on the title screen, `?lite=1` | 1 GLB, 441,120 bytes; 14 JS files, 2,676,601 bytes; 0 city tile requests | Same loader script and viewport. CTA was visible at ~15.3 s after DOMContentLoaded in this run. Browser still stalled before the next bounding-box query; no successful playthrough. |
| Exported city tile directory | 3,578 files, 10,435,496 bytes | Data is streamed on entering the city; 0 requested on RK Beach in the sampled run. |

City traffic, trees, signals and lamps already reuse geometry through instancing. CityWorld, HSR, Koramangala and the generic district renderer now load only when selected. The city minimap reads a small separate road registry so it no longer loads the city renderer on RK Beach. The standard title screen uses cheap placeholders; full avatars start after entering. Explicit lite mode and the automatic fallback keep the placeholders and disable shadows, clouds, post-processing and the reflection bake.

The fallback counts frames in visible windows of at least 1.8 s. Below 28 FPS it steps down, and below 12 FPS it immediately enters the emergency profile. The guard cannot run while the browser is completely blocked. Explicit quality settings pin the selected mode. Unit tests cover both thresholds and the tester's one-frame-per-three-seconds example.

Next measurement: script a normal laptop and a physical phone at the same viewport and spawn; log first usable control, frame timing, draw calls and memory on default and lite. Keep the current build unchanged until the new build can complete that check.
