# Instagram Video Controls

A tiny Chrome extension that gives Instagram web the video controls it hides: **hold to play at 2×**, **keyboard seeking**, and a **timeline aligned to the video** — on Reels, the home feed and Stories.

No third-party userscript manager, no account, no tracking. Everything runs locally in your browser.

## Features

| Action | Result |
|---|---|
| Hold the left mouse button on a video | Plays at 2× while held, returns to the previous speed on release |
| Hold `Space` | Plays at 2× while held |
| Tap `Space` | Play / pause |
| `←` / `→` | Seek back / forward 5 seconds |
| `Shift` + `←` / `→` | Seek back / forward 10 seconds |
| `Home` | Jump to the beginning |
| `[` / `]` | Slower / faster (0.5× to 2×, remembered) |
| `P` | Picture-in-Picture on / off |
| Timeline at the bottom of the video | Click or drag to jump anywhere |
| `1×` button above the timeline | Cycle playback speed; the choice sticks across videos |
| `PiP` button above the timeline | Picture-in-Picture on / off |

- The timeline is attached to the video itself, so it scrolls with it instead of lagging behind.
- Stories: pressing `←` at the very beginning goes to the previous story.
- Keyboard shortcuts are ignored while typing in a comment box or any text field.
- Works on `instagram.com` only, Chrome and Chromium-based browsers (Edge, Brave, Vivaldi, Opera).

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the repository folder.
5. Reload any open Instagram tab.

After updating the files, click the reload icon on the extension card and refresh the Instagram tab.

## How it works

`content.js` is a single content script. It:

- finds the largest visible `<video>` on the page,
- attaches the timeline to that video's own container (so the browser moves it during scrolling),
- manages the 2× hold with pointer and keyboard events, and re-applies the playback rate while held because Instagram resets it,
- swallows the click that follows a long hold so the video does not pause by accident.

Instagram changes its DOM regularly. If something stops working, open an issue with the page type (Reels / feed / Stories) and what happened.

## Privacy

The extension makes no network requests, collects nothing and stores nothing. It only reads the videos already on the page and changes their playback rate and position.

## License

MIT — see [LICENSE](LICENSE).

---

## Türkçe

Instagram web'de Reels, ana akış ve Stories videoları için: **basılı tut 2×**, **klavyeyle sarma** ve **videoya hizalı ilerleme çubuğu**. Üçüncü parti script yöneticisi gerektirmez, hiçbir veri toplamaz.

**Kurulum:** `chrome://extensions` → **Geliştirici modu** → **Paketlenmemiş öğe yükle** → bu klasörü seç → Instagram sekmesini yenile.

| Hareket | Sonuç |
|---|---|
| Video üzerinde sol tuşu basılı tut | Basılı kaldığı sürece 2× |
| `Space` basılı tut | 2× |
| `Space` kısa bas | Oynat / duraklat |
| `←` / `→` | 5 sn geri / ileri |
| `Shift` + `←` / `→` | 10 sn geri / ileri |
| `Home` | Başa dön |
| `[` / `]` | Yavaşlat / hızlandır (0.5× – 2×, hatırlanır) |
| `P` | Resim içinde resim (PiP) aç / kapat |
| Alttaki çubuk | Tıkla veya sürükle |
| Çubuk üstündeki `1×` | Hızı döngüyle değiştir; video değişince korunur |
| Çubuk üstündeki `PiP` | Resim içinde resim aç / kapat |

Stories'te video başındayken `←` bir önceki hikâyeye geçer. Yorum kutusunda kısayollar devre dışıdır.
