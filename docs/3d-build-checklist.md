# People of Vizag: 3D build checks

Use free tools and keep geometry, scripts, assets with clear reuse rights, and material/lighting settings versioned. Use the same camera, time of day and viewport to compare each pass. Save a screenshot and list defects after each layer. Fix defects before adding the next layer.

| Layer | Check before moving on |
| --- | --- |
| Blockout | Street layout, scale, sight lines, paths, landmark positions and walkable bounds |
| Geometry | Silhouettes, crossings, collision, shopfronts, clipped parts and repeated shapes |
| Colour | Readable street signs, Telugu spelling, distinct landmarks and repeatable palette |
| Materials | Texture scale, repeats, contrast and attribution |
| Lighting | Day/night readability, shadows, landmark visibility and mobile cost |
| Effects | Weather, water, traffic, sound and measured device performance |

## Caught while checking RK Beach Walk

- A phone preview placed the mission card partly over the move area. Move the card above the touch controls in portrait and recheck both orientations.
- The phone HUD's existing source-credit link overlaps the places button on a narrow viewport. Keep the credit readable and separate in a future HUD pass.
- A screenshot taken before the intro fade hid the mission HUD. Verify settled UI states, not only the first frame after clicking.
- The static Pages export cannot include the server-only API routes. Keep static build inputs separate from the server app.
