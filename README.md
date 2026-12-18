# BeignetRCD Windows downloads

**[Controlled PC — download the EXE](https://github.com/nguyenlnicole/Beignet/releases/download/v1.0.1-preview.1/BeignetRCD-Controlled-PC.exe)** · For the person sharing their screen. Open the app and select **Start sharing**. Give the code privately to the person you trust.

**[Remote Controller — download the ZIP](https://github.com/nguyenlnicole/Beignet/releases/download/v1.0.1-preview.1/BeignetRCD-Remote-Controller-video-fix.zip)** · For the person controlling the other computer. Extract all files, run BeignetRCD.exe, enter the code and select **Connect**.

[All preview downloads](https://github.com/nguyenlnicole/Beignet/releases/tag/v1.0.1-preview.1) require repository access. Windows x64 only. The preview is unsigned and two-PC operation remains unverified. Respect Windows security warnings. Stop sharing and revoke the code when finished.

Both builds default to the Render signaling service. TURN credentials require manual setup. Keep secrets and access files outside Git. See [build notes](VALIDATION.md).

---


# BeignetRCD — Windows preview

A JavaScript remote desktop app for 64-bit Windows 10/11, including Windows Home. Electron captures the primary monitor; WebRTC carries video and mouse/keyboard input. It does not use Microsoft Remote Desktop.

## What you have

- A borderless full-screen viewer with no BeignetRCD toolbar, banner, tray icon, or taskbar button during a connected session.
- Mouse movement, three mouse buttons, dragging, vertical scrolling, and keyboard input.
- Exit by pressing **Ctrl + Esc together twice within 1.1 seconds**. Release Esc between presses. A single press does not exit; holding the keys does not count twice. The app checks that it can reserve this shortcut before permitting a viewer session.
- A private pairing code saved with Windows secure storage for 31 days from creation. Viewer disconnects do not rotate it. Revoke it from the host to invalidate it early. Restarting the host still requires starting sharing again.
- Optional system audio and bidirectional text clipboard synchronization (32 KB maximum), requiring real Windows validation.
- A 48-pixel transparent cat-logo indicator on the host with plain **BeignetRCD** and **Remote control active** text, without a background panel or green dot. Left-click the logo and choose **Disconnect** to stop sharing (right-click also works). Closing or crashing the indicator also stops sharing.
- WebRTC encryption for video/control, plus AES-256-GCM authenticated signaling so the signaling server does not receive the pairing secret or readable session descriptions.
- An included JavaScript signaling server, HTTPS deployment files, and optional Cloudflare TURN credential helper.

This is an unsigned preview, not a production remote-support product. Cross-country performance must be measured on your two connections. A 60 fps target is a cap, not a guarantee.

Read `VALIDATION.md` for the checks performed and the environment restriction that prevented a live Electron launch here.

## Run the portable Windows app

Extract **the entire BeignetRCD Windows ZIP** on both PCs. Run `BeignetRCD.exe` inside its extracted folder. Keep its DLLs and `resources` folder beside it. No Node.js installation is needed for the packaged app.

Before connecting across countries, deploy the included signaling server and obtain temporary TURN credentials if your networks need relay connectivity. The preview uses the Render signaling service.

1. On the PC being controlled, choose **Share this computer**.
2. Enter your signaling address, such as `wss://desk.your-domain.example/signal`.
3. Under **Connection settings**, enter the STUN/TURN JSON array. Start sharing.
4. Copy the private code to your other laptop through a trusted channel. Anyone holding it can control the shared desktop during that session.
5. On the other laptop, choose **Connect to a computer**, enter the same signaling address, its TURN settings, and the pairing code. Connect.
6. Exit with double Ctrl + Esc. The host also has a **Stop session** button.

The host must be awake, logged into the Windows desktop, and running BeignetRCD. Start sharing before leaving it. The setup window minimizes when connected; a small cat-logo indicator stays visible near the top-right of the primary screen. Left-click it to open Disconnect. There is no startup service or Windows sign-in/unlock support. Viewer disconnects release input and leave the host waiting for a new connection with the same unexpired code. Closing the host stops sharing. Losing viewer focus releases input; return to the viewer to resume.

Version 0.2 requires the matching version 0.2 signaling server and clients; upgrade both PCs and the server together. It does not interoperate with version 0.1.

## Run from JavaScript source

Install Node.js 22 or newer, then in this folder:

```powershell
npm ci
npm test
npm start
```

Koffi supplies the JavaScript binding to Windows' native input API. Its Windows x64 binary uses Node-API; no C# code or RDP is involved. Electron downloads its runtime on first launch if needed. To create a fresh portable folder, run `npm run package` (the output folder must not already exist).

## Connect across different countries

You need a publicly reachable signaling server. TURN is additionally needed when a direct WebRTC path is unavailable. The app prefers a direct peer connection when possible; relayed video remains encrypted.

### Signaling deployment

On a Linux server with Docker Compose and a domain pointing to its public IP:

1. Upload this source folder.
2. Copy `deploy/.env.example` to `deploy/.env`; set `DOMAIN` to your real domain.
3. Allow inbound TCP 80 and 443 on that server.
4. From this folder run `docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build`.
5. Open `https://YOUR_DOMAIN/health` to confirm the server is available.
6. Enter `wss://YOUR_DOMAIN/signal` on both PCs.

Caddy obtains and renews HTTPS certificates. The Node server is only exposed through Caddy, not through a public port 8080. For personal use, the server limits connection counts, packet sizes, message rates, room membership, and join time. It is not a multi-tenant commercial service and has not undergone an external security audit.

### TURN relay

Use a TURN service of your choice or your own coturn deployment. The app accepts standard `iceServers` entries:

```json
[
  {"urls":"stun:stun.cloudflare.com:3478"},
  {
    "urls":["turn:YOUR_RELAY:3478?transport=udp","turns:YOUR_RELAY:443?transport=tcp"],
    "username":"TEMPORARY_USERNAME",
    "credential":"TEMPORARY_PASSWORD"
  }
]
```

These are placeholders. Generate real temporary credentials for each laptop, long enough to cover the intended session. For Cloudflare Realtime TURN, create a TURN key in your account and use the optional `scripts/turn-credentials.js` helper on a trusted administration computer. Set `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN` in that process's environment, then run `node scripts/turn-credentials.js`. Paste the resulting array into **Connection settings**. Never put the account API token in the app or source control. The helper generates credentials valid for 24 hours; the app does not refresh credentials mid-session. Provider bandwidth charges may apply.

Check **Force TURN relay** on both computers to verify the relay works. Uncheck it for normal use. Test from two different networks before travel.

Official references: [TURN service](https://developers.cloudflare.com/realtime/turn/), [temporary credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/).

## Local development

Run `npm run signal` and use `ws://localhost:8080/signal` in two app instances on the same computer. Plain `ws://` is intentionally allowed only for localhost. This is a loopback development test, not the cross-country configuration. Do not point a remote laptop at `localhost`.

## Current limits

- Shares the primary display only. Video preserves aspect ratio; differing screen shapes may have black margins, but no window border is added.
- Hardware/network conditions determine resolution, frame rate, and latency. Start with the 720p profile on slower connections. No zero-latency claim.
- The host has a visible sharing status and Stop control. The app does not conceal remote access from the host or remove Windows capture/security indicators.
- Standard desktop apps are supported. Windows secure desktop, UAC elevation prompts, lock/login screens, Ctrl + Alt + Delete, protected video, and some system-reserved shortcuts cannot be controlled like normal apps. Windows may handle Alt + Tab and Windows-key combinations locally.
- Keyboard input uses the host's Windows keyboard layout. Set matching layouts for predictable text. Full IME composition is not implemented.
- No file transfer, multiple viewers, multi-monitor switching, reconnect after reboot, or code signing in this version. Audio and clipboard are implemented but not validated on two real Windows PCs.
- A 31-day pairing code does not extend TURN credentials: the included helper produces 24-hour credentials and there is no automatic renewal. Signaling must stay online throughout the session.
- Ctrl + Alt + L in a focused viewer offers to lock the host and disconnect. **Unlock it locally afterward**; remote Windows sign-in is not implemented.

Windows input restrictions: [Microsoft SendInput documentation](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput).

## Checks

`npm test` covers authenticated signaling, persistent code expiry, reconnects, clipboard logic, exit gestures, input packet layouts, WebSocket pairing, renderer lifecycle with mocks, and indicator disconnect behavior with mocks. Run `Run-Local-Checks.cmd` in the Windows package for interactive local diagnostics, including screen/audio capture, WebRTC, secure storage, and typing a fixed test phrase into the diagnostic window. These diagnostics have not run successfully in this managed environment. Cross-country testing requires the deployed server and your two PCs.

