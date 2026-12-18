# Controlled PC source 0.2.1
This app folder is copied from the Controlled PC Windows preview. Both roles share the same code. The renderer selects host on launch. Sharing requires clicking Start sharing.
On Windows x64 with Node.js 24 and npm, run npm ci, then npm start. Use npm test for the automated checks. Use npm run package for the unpacked desktop build.
Portable.cs is the optional single-file launcher. It expects the packaged folder in a ZIP embedded as the resource named payload. The desktop app can run without this wrapper.
The server folder contains the updated signaling service, run separately. The desktop defaults to the existing Render service. Automatic TURN retrieval is not built into this preview. Private access keys are excluded.
The tests do not verify an internet desktop session. Use only with permission and revoke the pairing code after use.
The main branch starts in viewer mode. Build with npm run package -- host for Controlled PC or npm run package -- viewer for Remote Controller. The two outputs are separate. The GitHub release tag predates these packaging updates.
