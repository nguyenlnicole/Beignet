# Validation — 8 October 2026

Completed here:

- Version 0.2.1: 20 automated tests passed, including pairing encryption and expiry, replay rejection, reconnects over real local WebSockets, clipboard synchronization logic, renderer lifecycle with mocks, input packet layout, exit gesture, indicator menu/disconnect behavior with mocks, and rejection of untrusted menu IPC callers.
- The supplied logo has transparency (corner alpha is zero); the indicator uses it unchanged at 48 pixels in a transparent window, with an explicit active-session label and a left-click Disconnect menu. There is no background panel or green dot; right-click remains available too.
- JavaScript syntax checks passed for the main process, renderer, packaging script, and TURN helper.
- The Koffi native library loaded `user32.dll` and successfully called `GetAsyncKeyState` on this Windows machine.
- `npm audit --omit=dev --audit-level=high` reported zero known vulnerabilities at the time of checking. This is not a security audit of the application.
- Electron 44.7.0's Windows x64 download matched the SHA-256 digest in its npm package: `eee30dc8fa1f5ea95490e59f44e46ea68dd24c6e93d22facf70fe5c2d4c2665c`.

Not yet verified:

- Launching Electron was blocked by this managed workspace's Windows AppContainer ACLs. The runtime refused to start because its sandbox could not read its installation directory. Electron's sandbox has not been disabled to work around this.
- Consequently, screen capture, audio, live clipboard transfer, secure storage round trips, rendered app/indicator appearance, native context-menu interaction, the live WebRTC video path, native mouse/typing behavior, shortcut reservation, and the complete two-app flow have not been runtime-verified here. Interactive local diagnostics are included for a normal Windows installation.
- No public signaling server is deployed. No paid API was purchased or configured. TURN relay behavior and real cross-country latency require the user's server/accounts and two machines on different networks.

Treat this as a development preview requiring a local trial before depending on it for travel or unattended access. Extract the portable build to a normal Windows folder rather than running it inside this managed workspace. If a normal installation also fails, preserve the error and diagnose it; do not disable the application sandbox.
