# mp4-tx3g-muxer

Zero-dependency, pure-JavaScript **ISO BMFF (`tx3g` / `mov_text`) MP4 soft-subtitle track muxer** and **SRT / WebVTT / ASS / TTML bilingual cue toolkit** for browsers, service workers, and Node.js.

Embed switchable soft subtitles directly into MP4 files **without FFmpeg, WASM, native binaries, or video re-encoding**.

- **Try it live in your browser (zero-upload web tool):** [OneTap Save Subtitle Converter & Bilingual Merge](https://onetapsave.com/subtitle-converter-bilingual-merge)
- **Built for:** [OneTap Save](https://onetapsave.com) — local-first browser extension & free client-side media toolkit

---

## Why `mp4-tx3g-muxer`?

Most browser-side subtitle embedding solutions ship `FFmpeg.wasm` (~30 MB download + SharedArrayBuffer/COOP/COEP headers) or upload user videos to a server.

`mp4-tx3g-muxer` operates directly on ISO BMFF boxes (`moov`, `mvhd`, `trak`, `stco`/`co64`, `mdat`) in pure JavaScript:

| Metric | `mp4-tx3g-muxer` (Pure JS) | `FFmpeg.wasm` (`-c:s mov_text`) | Cloud Upload API |
| --- | --- | --- | --- |
| **Runtime payload** | **~5.6 KB gzipped** muxer / **~9.3 KB gzipped** full toolkit (0 deps) | ~25–32 MB WASM binary | Server required |
| **Video/Audio re-encoding** | **0** (lossless container edit) | 0 (`-c copy`), slow WASM I/O | Varies |
| **Mux 19.77 MB 720p MP4** | **~7.6 ms** (`+1.1 KB` overhead) | Seconds (load + memfs copy) | Upload + queue time |
| **Merge 500 EN + 500 ZH cues** | **~6.1 ms** | External script needed | Network roundtrip |
| **COOP / COEP headers required** | **No** (works in any page / extension) | Usually yes (pthreads) | No |
| **`+faststart` preserved** | **Yes** (`moov` stays before `mdat`) | Needs `-movflags +faststart` | Varies |
| **Fragmented fMP4 (`mvex`)** | **Yes** (single & multi-track) | Re-muxes container | Varies |

---

## Features

- **Pure-JS ISO BMFF `tx3g` (`mov_text`) muxer:** Appends a spec-compliant `sbtl` / `tx3g` subtitle track (`tkhd`, `mdhd`, `hdlr`, `nmhd`, `dinf`, `stsd`/`tx3g`/`ftab`, `stts`, `stsc`, `stsz`, `co64`) and an extended 64-bit `mdat` payload at EOF.
- **Preserves `+faststart` & shifts offsets safely:** Automatically shifts `stco` / `co64` chunk offsets pointing past the original `moov` end, supporting:
  - Progressive `+faststart` MP4 (`moov` before `mdat`)
  - Progressive non-faststart MP4 (`mdat` before `moov`)
  - Fragmented fMP4 (`moov` + `mvex` + `moof`/`mdat`)
  - **Chained multi-track embedding** (e.g., English track + Chinese track in the same MP4)
- **Built-in subtitle parsers & bilingual merger:** Parse WebVTT, SRT, ASS/SSA, and TTML; shift timestamps; time-align and merge two tracks into bilingual cues; export SRT, WebVTT, or TXT.
- **Overlap flattening & full UTF-8:** Automatically flattens overlapping cues (required by sequential `tx3g` sample tables) and encodes CJK, RTL, and emoji cleanly in UTF-8.
- **Zero dependencies & full TypeScript types:** Works in browsers, Chrome/Firefox extensions (MV3), Cloudflare Workers, Deno, Bun, and Node.js 18+.

---

## Installation

```bash
npm install mp4-tx3g-muxer
```

Or import directly from source (`src/index.js`) with no build step required.

---

## Quick Start

### 1. Embed an SRT or WebVTT file into an MP4 (Node.js)

```js
import fs from "node:fs";
import { parseSubtitles, embedTx3gSubtitles } from "mp4-tx3g-muxer";

const mp4Bytes = fs.readFileSync("input.mp4");
const srtText = fs.readFileSync("subtitles.srt", "utf8");

const cues = parseSubtitles(srtText);
const muxed = embedTx3gSubtitles(mp4Bytes, cues, {
  language: "en",
  trackName: "English",
});

fs.writeFileSync("output-with-subtitles.mp4", muxed);
```

### 2. Merge English + Chinese cues into a bilingual soft-subtitle MP4 (Browser)

```js
import {
  parseSubtitles,
  mergeBilingualCues,
  embedTx3gSubtitles,
} from "mp4-tx3g-muxer";

const mp4Buffer = new Uint8Array(await mp4File.arrayBuffer());
const enCues = parseSubtitles(await enVttFile.text());
const zhCues = parseSubtitles(await zhVttFile.text());

const bilingualCues = mergeBilingualCues(enCues, zhCues, {
  toleranceSec: 1.2,
  secondaryFirst: false, // English on top, Chinese below
});

const outputBytes = embedTx3gSubtitles(mp4Buffer, bilingualCues, {
  language: "en",
  trackName: "English + 中文",
});

const blob = new Blob([outputBytes], { type: "video/mp4" });
```

### 3. Add multiple selectable subtitle tracks (Chained)

```js
import { embedTx3gSubtitles } from "mp4-tx3g-muxer";

let mp4 = originalMp4Bytes;
mp4 = embedTx3gSubtitles(mp4, enCues, { language: "en", trackName: "English" });
mp4 = embedTx3gSubtitles(mp4, zhCues, { language: "zh-CN", trackName: "中文" });
mp4 = embedTx3gSubtitles(mp4, jaCues, { language: "ja", trackName: "日本語" });
```

Players like QuickTime, VLC, IINA, and mpv will list all three tracks in their Subtitle menu.

---

## Player Compatibility

`tx3g` (also reported by FFmpeg/FFprobe as `mov_text`) is the native ISO/IEC 14496-12 / 3GPP Timed Text subtitle codec for MP4 containers:

| Player / Tool | Toggleable Soft Subtitles | Multi-track Selection | UTF-8 (CJK / Emoji) |
| --- | :---: | :---: | :---: |
| **Apple QuickTime / macOS Finder / iOS Files** | Yes | Yes | Yes |
| **VLC Media Player** | Yes | Yes | Yes |
| **IINA / mpv** | Yes | Yes | Yes |
| **PotPlayer / MPC-HC** | Yes | Yes | Yes |
| **FFmpeg / FFprobe** (`mov_text`) | Yes | Yes | Yes |

---

## How It Works (ISO BMFF Layout)

```text
Input MP4 (+faststart):
  [ ftyp ] [ moov (mvhd + video trak + audio trak) ] [ mdat (video/audio) ]

Output MP4 (+faststart preserved):
  [ ftyp ] [ moov (mvhd + video trak* + audio trak* + NEW tx3g trak) ] [ mdat ] [ mdat64 (tx3g samples) ]
                            └─ stco/co64 shifted by Δmoov ─┘                       ▲
                                                           └─ co64 points here ────┘
```

1. Parses top-level ISO BMFF boxes (`mp4Boxes`) and reads `mvhd` timescale, duration, video dimensions, and `next_track_ID`.
2. Converts subtitle cues into sequential length-prefixed UTF-8 `tx3g` samples (`uint16 byteLength + UTF-8 bytes`), inserting empty `[0x00, 0x00]` samples for silent gaps and flattening overlapping intervals.
3. Builds a complete `trak` (`tkhd` + `mdia` → `mdhd`, `hdlr("sbtl")`, `nmhd`, `dinf`, `stsd("tx3g" + "ftab")`, `stts`, `stsc`, `stsz`, `co64`).
4. Shifts any existing `stco` / `co64` chunk offsets pointing at or after the original `moov` end by `Δmoov` (so `+faststart` video/audio tracks and previously embedded `tx3g` tracks remain byte-accurate, while `mdat`-before-`moov` and fragmented `moof`/`mdat` offsets remain untouched).
5. Appends the subtitle payload in a 64-bit `mdat` box at EOF and points the new track's `co64` directly to its byte offset.

---

## API Reference

### Container Muxer (`mp4-tx3g-muxer` / `mp4-tx3g-muxer/muxer`)

- `embedTx3gSubtitles(mp4Bytes, cues, options?) => Uint8Array`
  - `mp4Bytes`: `Uint8Array | ArrayBuffer`
  - `cues`: `Array<{ start: number, end: number, text: string }>` (timestamps in seconds)
  - `options`:
    - `language?: string` — BCP-47, ISO 639-1, or ISO 639-2 code (e.g. `"en"`, `"zh-CN"`, `"ja"`, `"fra"`). Default: `"und"`.
    - `trackName?: string` — Track handler label shown in players. Default: `"Subtitles"`.
    - `fontSize?: number` — Default `tx3g` font size (`8..255`). Default: `24`.
    - `fontName?: string` — Default `ftab` font name. Default: `"Sans-Serif"`.
- `iso6392Code(lang?) => number` — Packs a language code into the 15-bit `mdhd` ISO 639-2/T integer.
- `mp4Boxes(bytes, start?, end?) => Mp4Box[]` — Lightweight ISO BMFF box scanner supporting 32-bit, 64-bit (`size === 1`), and EOF (`size === 0`) boxes.

### Subtitle Toolkit (`mp4-tx3g-muxer` / `mp4-tx3g-muxer/subtitles`)

- `parseVtt(input) => { cues, timestampMap }`
- `parseSrt(input) => SubtitleCue[]`
- `parseAss(input) => SubtitleCue[]`
- `parseTtml(xml) => SubtitleCue[]`
- `parseSubtitles(input, hint?) => SubtitleCue[]` — Auto-detects WebVTT, SRT, ASS/SSA, or TTML.
- `shiftCues(cues, offsetMs) => SubtitleCue[]`
- `mergeBilingualCues(primaryCues, secondaryCues, { toleranceSec?, secondaryFirst? }) => SubtitleCue[]`
- `formatSubtitles(cues, format?) => { count, text }` (`"srt" | "vtt" | "txt"`)
- `formatBilingualSubtitles(primaryCues, secondaryCues, format?, options?) => { count, text }`

---

## Testing

The test suite verifies parsers, bilingual merging, and **real `ffmpeg` / `ffprobe` container roundtrips** across progressive `+faststart`, non-faststart, fragmented fMP4, and chained multi-track MP4 files:

```bash
npm test
```

*(Requires Node.js >= 18; `ffmpeg` & `ffprobe` enable the container roundtrip tests.)*

---

## Related Guides & Local Tools (OneTap Save)

`mp4-tx3g-muxer` powers the zero-upload subtitle engine inside [OneTap Save](https://onetapsave.com) (6-in-1 cross-platform media suite: Chrome/Edge/Firefox/Whale extensions, Windows/macOS/Linux Desktop App with built-in FFmpeg, and Android APK):

- [Online Zero-Upload Subtitle Converter & Bilingual MP4 `tx3g` Muxer](https://onetapsave.com/subtitle-converter-bilingual-merge)
- [Free Offline Video-to-Text & AI Summary with Ollama, LM Studio, or Claude Code (No API Key)](https://onetapsave.com/blog/local-ai-video-to-text-ollama-claude-code)
- [Why Downloaded Videos Have No Sound (DASH Split Audio) & How to Fix It Locally](https://onetapsave.com/blog/fix-downloaded-video-no-sound-dash-split-audio)
- [How to Download Only a Clip from a Long M3U8 Video (0.1s Lossless Trim)](https://onetapsave.com/blog/download-clip-from-long-m3u8-video-lossless-trim)
- [Direct Browser-to-Cloud & NAS Auto-Backup (Google Drive, OneDrive, Synology WebDAV & S3/R2)](https://onetapsave.com/blog/save-web-videos-to-google-drive-onedrive-nas-webdav-s3)

---

## Credits & License

Extracted from the local-first subtitle engine powering [OneTap Save](https://onetapsave.com) and its free browser-side [Subtitle Converter & Bilingual Merge](https://onetapsave.com/subtitle-converter-bilingual-merge) tool.

MIT License © 2026 [OneTap Save](https://onetapsave.com).
