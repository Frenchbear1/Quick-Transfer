# Quick Transfer — Setup guide (beginner friendly)

Quick Transfer has two ways to send:

| | **Nearby** | **Inbox** |
|---|---|---|
| Works when | Both devices are on the same Wi‑Fi and open | The other device can be **asleep, off, or anywhere** |
| Needs | Your computer running `Start Quick Transfer.bat` | A free Cloudflare account (one-time setup, ~10 min) |
| Where files go | Straight from one device to the other | Encrypted on your device, waits in **your own** Cloudflare storage until you accept it |

You can use one or both. Nothing secret is stored in this repo — every person who uses it puts in **their own** Cloudflare details, and those stay on their own devices.

---

## Part 1 — Put the website online (GitHub Pages)

You only do this once. If you're using someone else's copy of Quick Transfer, skip to Part 2.

1. On GitHub, open your copy of this repository (or click **Fork** first to make your own copy).
2. Click **Settings** (top of the repo page).
3. In the left menu click **Pages**.
4. Under **Build and deployment → Source**, choose **Deploy from a branch**.
5. Under **Branch**, pick **main** and **/ (root)**, then click **Save**.
6. Wait a minute or two, then refresh the page. It will say **Your site is live at**
   `https://YOUR-GITHUB-NAME.github.io/REPO-NAME/`
   (for example `https://frenchbear1.github.io/Quick-Transfer/`). Bookmark it on your computer and phone.

> **Tip:** On iPhone, open the link in Safari → Share → **Add to Home Screen** so it opens like an app.

---

## Part 2 — Set up the Inbox (Cloudflare)

> **Do this part on a laptop or computer, not your phone.** It involves copying and pasting code into Cloudflare, which is very fiddly on a phone. When you're done, the laptop shows a QR code — scan it with your phone's camera and the phone is set up instantly (Step 7).

Open your Quick Transfer site **on your computer**, tap **Inbox** → **Set up Inbox** (or the ⚙️ gear). The app walks you through the same steps below, with **Copy** buttons for everything. Follow along in whichever is easier.

### Step 1 — Make a free Cloudflare account
1. Go to <https://dash.cloudflare.com/sign-up>.
2. Enter your email and a password, then confirm your email.
3. You don't need a website or a domain — skip anything that asks you to add one.

### Step 2 — Create a storage bucket
1. In the Cloudflare dashboard, click **R2 Object Storage** in the left menu (it may be inside **Storage & databases**).
2. The first time, Cloudflare asks you to turn R2 on. Pick the free plan. It may ask for a card — **you are not charged** unless you store more than the free 10 GB. Quick Transfer deletes files once they're accepted, and caps the inbox below 10 GB, so you shouldn't get anywhere near that.
3. Click **Create bucket**.
4. Name it `quick-transfer-inbox`. Leave everything else as is.
5. Click **Create bucket**.

### Step 3 — Create the Worker (the little program that guards your inbox)
1. In the left menu, open **Workers & Pages** (it may be inside **Compute**).
2. Click **Create**.
3. Choose **Start with Hello World**.
4. Name it `quick-transfer` and click **Deploy**.
5. Click **Edit code**.
6. Click inside the code, press **Ctrl+A** (select all), then **Delete**.
7. In Quick Transfer's setup page, click **Copy Worker code**. (Or open [`public/worker.js`](public/worker.js) in this repo, click **Raw**, and copy everything.)
8. Paste into the Cloudflare editor with **Ctrl+V**.
9. Click **Deploy**.

### Step 4 — Connect the bucket to the Worker
1. Go back to your Worker's page (click **quick-transfer** near the top of the editor, or find it under Workers & Pages).
2. Open **Bindings** (it's a tab, or inside **Settings**).
3. Click **Add binding**. In the list on the left, click **R2 bucket**.
4. You'll see a block of example code — **ignore it**, nothing gets pasted here. Click the blue **Add Binding** button at the bottom right.
5. On the next screen, **Variable name:** `BUCKET` (all capital letters — replace anything already there, like `MY_BUCKET`).
6. **R2 bucket:** pick the bucket you made in Step 2 (any name is fine).
7. Click **Add Binding** (and **Deploy** if it asks).

### Step 5 — Add your secret key
1. On the Worker's page open **Settings → Variables and Secrets**.
2. Click **Add**. An **Add environment variable** box opens.
3. Leave **Production** ticked.
4. **Key:** `AUTH_TOKEN` (exactly like that).
5. **Value:** paste the long code from Quick Transfer's setup page (step 5, **Copy** button), then tick the **Secret** box on the right side of the Value field.
6. Click **Add 1 variable and deploy**.

> That code is created on your computer, just for you. It's like a password — don't post it anywhere. Cloudflare never gets the key that unlocks your files; it only gets this code, which lets your devices in.

### Step 6 — Connect your computer
1. On the Worker's page, find its web address. It ends in **`.workers.dev`** — look for **Visit** or the **Domains & Routes** section. Example: `https://quick-transfer.yourname.workers.dev`
2. Paste it into step 6 in Quick Transfer and click **Connect**.
3. You should see **"You're connected!"** 🎉

If it doesn't connect, the message tells you what's wrong:

| Message | Fix |
|---|---|
| *Can't reach your Worker* | Check the address — it must start with `https://` and end in `.workers.dev`. |
| *Wrong key* | The `AUTH_TOKEN` value doesn't match. Re-copy it from step 5 and redeploy. |
| *the R2 bucket binding named BUCKET is missing* | Redo Step 4 — the name must be `BUCKET`. |
| *the AUTH_TOKEN secret is missing* | Redo Step 5. |

### Step 7 — Link your phone (and any other devices)
1. On your computer, Quick Transfer now shows a **QR code** ("Link another device"). You can always get it again from the ⚙️ gear.
2. Point your iPhone's **Camera** at it and tap the link.
3. Quick Transfer opens on your phone, already connected. Done!

> The QR code contains your inbox key, so only scan it with your own devices.

---

## Using it

**⚡ Direct (fast):** when the other device has Quick Transfer open, files go straight from one device to the other — at Wi‑Fi speed when you're on the same network, like Blip or AirDrop. Your Worker only helps the two devices find each other; the file itself never goes through Cloudflare. If the other device doesn't answer within a few seconds (asleep, closed, or a network that blocks direct connections), Quick Transfer automatically sends it to the inbox instead.

**Settings (⚙️):**
- **Device name** — what your other devices see.
- **Save received files automatically** — downloads each file the moment it arrives.
- **Notify me when something arrives** — a notification while Quick Transfer is in the background.
- **Your devices** — every linked device, whether it's online, an **Auto-accept** switch for each (on by default, so files arrive with no Accept tap), and ✕ to remove one.

### The inbox

- Open Quick Transfer and pick the **Inbox** tab. All your linked devices show up — even ones that are asleep ("Seen 3h ago").
- Tap a device → **Photos**, **Files** or **Text**. You'll see it encrypt and upload with live progress and speed. Once it says **In inbox**, you can close the page.
- Later, open Quick Transfer on the other device. Waiting files appear at the top with **Accept** / **Decline**.
- Accepting downloads and unlocks the file, then gives you **Open, Save, Share, Print, Copy**. It's deleted from the inbox right away.
- The sender's screen changes to **Accepted by …** or **Declined by …**.
- Tap ✕ on something you sent to **take it back** before it's accepted.
- Files nobody accepts are deleted automatically after **7 days**.

---

## Optional — Send from the iPhone Share button (Shortcut)

This lets you share a photo straight from the Photos app, without opening Quick Transfer. Set it up **on the iPhone** — the values to copy are under ⚙️ → **Optional: send from the iPhone Share button**.

1. Open the **Shortcuts** app → tap **+** → name it **Send to Inbox**.
2. Tap **ⓘ** (or the name at the top) → turn on **Show in Share Sheet**. Let it receive **Images, Media, Files, PDFs, Text**.
3. Add the action **Repeat with Each** → set it to **Shortcut Input**.
4. Inside the repeat, add **Get Name** (of **Repeat Item**).
5. Then add **URL Encode** (of **Name**).
6. Then add **Get Contents of URL**:
   - **URL:** paste the URL from Quick Transfer, then tap the very end of it and insert the **URL Encoded Text** variable.
   - Tap the arrow to show more → **Method:** PUT.
   - **Headers:** add one — Key `Authorization`, Value: the Header from Quick Transfer (starts with `Bearer `).
   - **Request Body:** File → **Repeat Item**.
7. Done. In Photos or Files: **Share → Send to Inbox**.

Notes: Shortcuts can't encrypt, so files sent this way are stored unencrypted (still private to your Cloudflare account). Each file is limited to about 100 MB.

---

## Part 3 — Nearby mode (optional, same Wi‑Fi only)

Nearby mode is the fastest way to send when both devices are home. It needs your computer to run a tiny server.

1. Install **Node.js** from <https://nodejs.org> (the LTS button).
2. Download this repo: green **Code** button → **Download ZIP** → unzip it.
3. Double-click **`Start Quick Transfer.bat`**.
4. If Windows Firewall asks about Node.js, tick **Private networks** and click **Allow**.
5. Your browser opens. On your phone, tap **Add device** on the computer and scan the QR code.

Keep the black window open while sharing. Close it to stop.

> The Inbox tab also works on this page on your computer. On your phone, use your GitHub Pages link for the Inbox (phones only allow encryption on `https://` pages).

---

## Optional settings (Cloudflare)

On your Worker → **Settings → Variables and Secrets** you can add plain-text variables:

| Name | Default | What it does |
|---|---|---|
| `TTL_DAYS` | `7` | Delete files nobody accepted after this many days |
| `CAP_GB` | `9.5` | Maximum total size in the inbox. Can be set lower, never higher than 9.5 |

## Storage limit & usage

- The Worker has a **hard limit of 9.5 GB** (9,500,000,000 bytes), safely under Cloudflare's free 10 GB. It's written into the Worker code, so even setting `CAP_GB` higher can't raise it.
- Space is **reserved before each upload starts** and checked against everything already stored *plus* everything still uploading — so several files sent at once can't add up past the limit, and no upload can grow bigger than the space it reserved.
- Uploads someone abandons halfway (closed the tab) are cleaned up after a day.
- In the **Inbox** tab, a meter under the radar shows how much is used. It turns orange at 75% and red near full. Tap it for details.
- If a file won't fit, it's refused before uploading, with a message saying how much room is left.

## Updating the Worker later

If Quick Transfer gets an update that changes `worker.js`, the app tells you (*"Your Worker needs an update"* under the radar and in ⚙️ settings, with a **Copy new Worker code** button). Repeat Step 3's steps 5–9 (Edit code → select all → paste → Deploy). Your bucket, secret and devices stay as they are.

## Advanced: deploy with Wrangler instead

If you're comfortable with a terminal: `cd worker`, run `npx wrangler login`, then `npx wrangler deploy`, then `npx wrangler secret put AUTH_TOKEN` and paste the value from the app.
