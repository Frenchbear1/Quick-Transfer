# ⚡ Quick Transfer

A tiny Blip/AirDrop-style web app for sending files, photos and text between devices on the same Wi‑Fi. No accounts, no cloud — files go straight from one device to the other through your computer, and nothing is saved to disk along the way.

## Start it (Windows)

1. Install [Node.js](https://nodejs.org) if you don't have it (any recent LTS).
2. Double‑click **`Start Quick Transfer.bat`**.
   - The first time, Windows Firewall will ask about Node.js — tick **Private networks** and click **Allow**.
3. Your browser opens to `http://localhost:4747`.
4. On your phone, tap **Add device** on the computer and scan the QR code (or type the address shown in the black window, like `http://192.168.1.23:4747`).

Keep the black window open while you're sharing. Close it (or press Ctrl+C) to stop.

Mac/Linux: `node server.js`

## Using it

- Every device that opens the page shows up on the radar.
- **Tap a device** → choose **Photos**, **Files** or **Text**.
- On a computer you can also **drag files onto a device**, or **paste** (Ctrl+V) when only one other device is around.
- While sending you'll see live progress, speed, bytes and time left on both sides.
- When something arrives you get **Open, Save, Share, Print** and **Copy** buttons (whichever fit the file type). Print works for photos, PDFs and text.
- Tap your own name in the middle to rename your device.

## Notes

- Files are received automatically — anyone on your Wi‑Fi who opens the page can send to you, so use it on networks you trust.
- The **Share** button needs a secure page, so it shows on the computer (`localhost`) but not on phones opening the `http://192.168…` address. Phones can still Save.
- Keep your phone's screen on during big transfers; iOS may pause uploads when it locks.
- Change the port with `PORT=5000 node server.js` (or `set PORT=5000` on Windows).
- Zero dependencies. QR codes by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), bundled in `public/vendor`.
