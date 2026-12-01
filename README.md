# ⚡ Quick Transfer

A tiny Blip/AirDrop-style web app for sending photos, files and text between your devices.

- **Nearby** — same Wi‑Fi, straight from device to device, very fast. Needs your computer running a small server.
- **⚡ Direct** — when both devices have the site open, files go device-to-device at Wi‑Fi speed (WebRTC). No `.bat` needed.
- **Inbox** — send to a device that's **asleep or off**. Files are encrypted on your device and wait in **your own free Cloudflare account** until you open the other device and tap **Accept** or **Decline**. Works from anywhere.

Live progress, speed and time left while sending. Auto-accept per device, auto-save, notifications. After receiving: **Open, Save, Share, Print, Copy**.

## 👉 [Step-by-step setup guide](SETUP.md)

New here? Start with **[SETUP.md](SETUP.md)** — it walks through GitHub Pages, the Cloudflare Inbox and the optional iPhone Share-button Shortcut, one click at a time. The app also has the same guide built in (⚙️ Settings) with Copy buttons for every value.

## Privacy

- **No keys or secrets live in this repo.** Each person sets up their own Cloudflare Worker; their keys are stored only on their own devices (browser storage).
- Inbox files are encrypted on the sending device with AES‑256‑GCM. The key never leaves your devices — Cloudflare only stores scrambled bytes.
- Files are deleted from the inbox as soon as they're accepted or declined, and automatically after 7 days if nobody does either.
- Devices are linked by scanning a QR code; its data sits after the `#` in the link, so it's never sent to any server.

## What's in here

| Path | What it is |
|---|---|
| `public/` | The website (what GitHub Pages serves) |
| `public/worker.js` | The Cloudflare Worker you paste into your account for the Inbox |
| `server.js` | Tiny local server for Nearby mode (no dependencies) |
| `Start Quick Transfer.bat` | Double-click on Windows to start Nearby mode |
| `worker/wrangler.toml` | Optional: deploy the Worker from the command line |
| `index.html` | Sends GitHub Pages visitors to the app in `public/` |

QR codes by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), bundled in `public/vendor`.
