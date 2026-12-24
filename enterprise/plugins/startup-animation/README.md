# Startup animation

English | [中文](README.zh.md)

Plays a short animated splash when the DeepSeek Harness Plus Web client starts. The splash is registered into the root-scoped `shell.overlay` slot, so it covers the whole app frame without replacing any page.

## Behavior

- Plays once per page load when the Client boots.
- Shows a short "ignition" sequence: converging light streaks, a star-core flash with expanding shockwaves and a spark burst, three tilted 3D orbital rings, a glass orb holding the gradient brand mark with a rotating energy arc and a sweeping glint, the product name with a sheen sweep, a short neutral tagline, and a glowing comet-style progress line.
- Background layers add layered ambient glows, soft rotating light rays, a perspective energy grid, drifting star particles, and a fine grain texture.
- Renders its opaque backdrop at full opacity as soon as the splash mounts, so the app underneath is not briefly visible during an entrance fade.
- Fades away automatically after about 2.5 seconds, with a 0.5 second fade-out; the content scales up slightly and blurs while leaving.
- Is time-based: it does not wait for the app to become ready, then disappear when loading finishes.
- Click anywhere, press `Escape`, or use the **Skip** button to dismiss it early.
- Focus stays inside the splash while it is open: the Skip button holds focus, and focus attempts behind the overlay are redirected back. When the splash closes, the previous focus is restored, or the element the app auto-focused behind the splash is focused so startup input focus is preserved.
- Follows the host theme tokens for light and dark themes; decorative colors are tuned separately for each host theme.
- Uses Client locale dictionaries for its visible copy.
- Respects `prefers-reduced-motion`: motion is removed, the decorative layers (rays, grid, particles, streaks, rings, flash, shockwaves, sparks, progress line, ripples, orb ring and glint) are hidden, and the static splash closes faster (about 0.9 seconds).
