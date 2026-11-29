import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  embedTx3gSubtitles,
  iso6392Code,
  mp4Boxes,
  parseVtt,
  parseSrt,
  parseTtml,
  parseAss,
  parseSubtitles,
  shiftCues,
  mergeBilingualCues,
  formatSubtitles,
  formatBilingualSubtitles,
} from "../src/index.js";

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function decodeIso6392(packed) {
  return String.fromCharCode(
    ((packed >> 10) & 31) + 96,
    ((packed >> 5) & 31) + 96,
    (packed & 31) + 96,
  );
}

test("iso6392Code encodes 2-letter, BCP-47, 3-letter, and fallback codes", () => {
  assert.equal(decodeIso6392(iso6392Code("en")), "eng");
  assert.equal(decodeIso6392(iso6392Code("zh-CN")), "zho");
  assert.equal(decodeIso6392(iso6392Code("ja_JP")), "jpn");
  assert.equal(decodeIso6392(iso6392Code("fra")), "fra");
  assert.equal(decodeIso6392(iso6392Code("")), "und");
  assert.equal(decodeIso6392(iso6392Code("xx-invalid")), "und");
});

test("subtitle parsers handle WebVTT, SRT, ASS, TTML, and auto-detection", () => {
  const vtt = [
    "\uFEFFWEBVTT",
    "X-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:90000",
    "",
    "NOTE ignored comment",
    "",
    "00:00:01.000 --> 00:00:02.500 align:center",
    "<i>Hello &amp; welcome</i>",
    "",
    "00:00:03.000 --> 00:00:04.500",
    "Line 1<br/>Line 2",
  ].join("\n");

  const parsedVtt = parseVtt(vtt);
  assert.equal(parsedVtt.cues.length, 2);
  assert.equal(parsedVtt.timestampMap.pts, 1);
  assert.equal(parsedVtt.cues[0].text, "Hello & welcome");
  assert.equal(parsedVtt.cues[1].text, "Line 1\nLine 2");

  const srt = [
    "1",
    "00:00:01,000 --> 00:00:02,500",
    "你好，世界",
    "",
    "2",
    "00:00:03,000 --> 00:00:04,500",
    "第二行 &#x1F3AC;",
  ].join("\r\n");

  const parsedSrt = parseSrt(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].text, "你好，世界");
  assert.equal(parsedSrt[1].text, "第二行 🎬");

  const ass = [
    "[Script Info]",
    "Title: Test",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\b1}Bold\\NLine",
  ].join("\n");

  const parsedAss = parseAss(ass);
  assert.equal(parsedAss.length, 1);
  assert.equal(parsedAss[0].text, "Bold\nLine");

  const ttml = `<?xml version="1.0" encoding="utf-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" ttp:tickRate="1000">
  <body><div>
    <p begin="00:00:01.000" end="00:00:02.500">TTML Cue 1</p>
    <p begin="3000t" dur="1500t">TTML Cue 2</p>
  </div></body>
</tt>`;

  const parsedTtml = parseTtml(ttml);
  assert.equal(parsedTtml.length, 2);
  assert.equal(parsedTtml[0].text, "TTML Cue 1");
  assert.equal(parsedTtml[1].start, 3);
  assert.equal(parsedTtml[1].end, 4.5);

  // Auto-detection
  assert.equal(parseSubtitles(vtt).length, 2);
  assert.equal(parseSubtitles(srt).length, 2);
  assert.equal(parseSubtitles(ass).length, 1);
  assert.equal(parseSubtitles(ttml).length, 2);
});

test("shiftCues, mergeBilingualCues, and formatSubtitles work end-to-end", () => {
  const en = [
    { start: 1.0, end: 2.5, text: "Hello world" },
    { start: 3.0, end: 4.5, text: "Second line" },
  ];
  const zh = [
    { start: 1.1, end: 2.6, text: "你好，世界" },
    { start: 3.2, end: 4.4, text: "第二行" },
  ];

  const shifted = shiftCues(en, 500);
  assert.equal(shifted[0].start, 1.5);
  assert.equal(shifted[0].end, 3.0);

  const merged = mergeBilingualCues(en, zh);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, "Hello world\n你好，世界");
  assert.equal(merged[1].text, "Second line\n第二行");

  const secondaryFirst = mergeBilingualCues(en, zh, { secondaryFirst: true });
  assert.equal(secondaryFirst[0].text, "你好，世界\nHello world");

  const srtOut = formatBilingualSubtitles(en, zh, "srt");
  assert.equal(srtOut.count, 2);
  assert.match(srtOut.text, /00:00:01,000 --> 00:00:02,600\nHello world\n你好，世界/);

  const vttOut = formatSubtitles(merged, "vtt");
  assert.ok(vttOut.text.startsWith("WEBVTT\n\n"));

  const txtOut = formatSubtitles(merged, "txt");
  assert.ok(txtOut.text.includes("Hello world\n你好，世界"));
});

test("embedTx3gSubtitles validates invalid inputs cleanly", () => {
  assert.throws(() => embedTx3gSubtitles(new Uint8Array([0, 0, 0, 8, 102, 116, 121, 112]), [
    { start: 0, end: 1, text: "Hi" },
  ]), /missing moov/i);

  assert.throws(() => mp4Boxes(new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112])), /Invalid MP4 box size/);
});

const ffmpegAvailable = hasFfmpeg();

test("ffmpeg/ffprobe roundtrip on progressive (+faststart), non-faststart, fragmented fMP4, and multi-track", { skip: !ffmpegAvailable }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mp4-tx3g-muxer-"));
  try {
    const faststartPath = path.join(tmpDir, "progressive-faststart.mp4");
    const tailMoovPath = path.join(tmpDir, "progressive-tail-moov.mp4");
    const fmp4Path = path.join(tmpDir, "fragmented.mp4");

    // Generate tiny 5-second H.264 + AAC fixtures
    const baseArgs = [
      "-y", "-v", "error",
      "-f", "lavfi", "-i", "testsrc=duration=5:size=320x180:rate=24",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=5",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast",
      "-c:a", "aac", "-b:a", "64k",
    ];

    execFileSync("ffmpeg", [...baseArgs, "-movflags", "+faststart", faststartPath]);
    execFileSync("ffmpeg", [...baseArgs, tailMoovPath]);
    execFileSync("ffmpeg", [
      ...baseArgs,
      "-movflags", "frag_keyframe+empty_moov+default_base_moof",
      fmp4Path,
    ]);

    const enCues = [
      { start: 0.5, end: 2.0, text: "Hello from pure-JS tx3g!" },
      { start: 1.8, end: 3.5, text: "Overlapping cue trimmed cleanly" },
      { start: 3.5, end: 4.5, text: "Same-start & UTF-8: 你好 🎬" },
    ];
    const zhCues = [
      { start: 0.6, end: 2.1, text: "纯 JS 零依赖软字幕封装" },
      { start: 3.5, end: 4.5, text: "双语多轨测试通过" },
    ];
    const bilingualCues = mergeBilingualCues(enCues, zhCues);

    const probe = (filePath) =>
      JSON.parse(
        execFileSync("ffprobe", [
          "-v", "error",
          "-show_streams",
          "-of", "json",
          filePath,
        ], { encoding: "utf8" }),
      ).streams;

    const extractSrt = (filePath, subIdx = 0) =>
      execFileSync("ffmpeg", [
        "-v", "error",
        "-i", filePath,
        "-map", `0:s:${subIdx}`,
        "-f", "srt",
        "-",
      ], { encoding: "utf8" });

    const verifyFullDecode = (filePath) => {
      execFileSync("ffmpeg", ["-v", "error", "-i", filePath, "-f", "null", "-"]);
    };

    // 1. Progressive +faststart (moov before mdat) with bilingual cues
    const fastBytes = fs.readFileSync(faststartPath);
    const fastSnapshot = Buffer.from(fastBytes);
    const fastOutBytes = embedTx3gSubtitles(fastBytes, bilingualCues, {
      language: "en",
      trackName: "Bilingual EN+ZH",
    });
    assert.deepEqual(fastBytes, fastSnapshot, "embedTx3gSubtitles must not mutate input Buffer");
    const fastOutPath = path.join(tmpDir, "out-faststart.mp4");
    fs.writeFileSync(fastOutPath, fastOutBytes);

    // Verify +faststart preserved (moov still precedes primary mdat)
    const fastTop = mp4Boxes(fastOutBytes).map((b) => b.type);
    assert.ok(fastTop.indexOf("moov") < fastTop.indexOf("mdat"), "moov must stay before primary mdat");

    const fastStreams = probe(fastOutPath);
    assert.deepEqual(fastStreams.map((s) => s.codec_name), ["h264", "aac", "mov_text"]);
    assert.equal(fastStreams[2].tags.language, "eng");
    assert.equal(fastStreams[2].tags.handler_name, "Bilingual EN+ZH");
    verifyFullDecode(fastOutPath);
    const fastSrt = extractSrt(fastOutPath, 0);
    assert.ok(fastSrt.includes("Hello from pure-JS tx3g!"));
    assert.ok(fastSrt.includes("纯 JS 零依赖软字幕封装"));
    assert.ok(fastSrt.includes("你好 🎬"));

    // 2. Progressive non-faststart (mdat before moov)
    const tailBytes = fs.readFileSync(tailMoovPath);
    const tailOutBytes = embedTx3gSubtitles(tailBytes, enCues, {
      language: "en-US",
      trackName: "English",
    });
    const tailOutPath = path.join(tmpDir, "out-tail-moov.mp4");
    fs.writeFileSync(tailOutPath, tailOutBytes);

    const tailStreams = probe(tailOutPath);
    assert.deepEqual(tailStreams.map((s) => s.codec_name), ["h264", "aac", "mov_text"]);
    verifyFullDecode(tailOutPath);
    assert.ok(extractSrt(tailOutPath, 0).includes("Overlapping cue trimmed cleanly"));

    // 3. Chained multi-track progressive MP4 (EN + ZH selectable tracks)
    const multiProgBytes = embedTx3gSubtitles(
      embedTx3gSubtitles(fastBytes, enCues, { language: "en", trackName: "English" }),
      zhCues,
      { language: "zh-CN", trackName: "Chinese" },
    );
    const multiProgPath = path.join(tmpDir, "out-multi-progressive.mp4");
    fs.writeFileSync(multiProgPath, multiProgBytes);

    const multiProgStreams = probe(multiProgPath);
    assert.deepEqual(multiProgStreams.map((s) => s.codec_name), ["h264", "aac", "mov_text", "mov_text"]);
    assert.equal(multiProgStreams[2].tags.language, "eng");
    assert.equal(multiProgStreams[3].tags.language, "zho");
    verifyFullDecode(multiProgPath);
    assert.ok(extractSrt(multiProgPath, 0).includes("Hello from pure-JS tx3g!"));
    assert.ok(extractSrt(multiProgPath, 1).includes("双语多轨测试通过"));

    // 4. Fragmented fMP4 (mvex + moof/mdat) with chained multi-track (EN + ZH)
    const fmp4Bytes = fs.readFileSync(fmp4Path);
    const multiFmp4Bytes = embedTx3gSubtitles(
      embedTx3gSubtitles(fmp4Bytes, enCues, { language: "en", trackName: "English" }),
      zhCues,
      { language: "zh", trackName: "Chinese" },
    );
    const multiFmp4Path = path.join(tmpDir, "out-multi-fmp4.mp4");
    fs.writeFileSync(multiFmp4Path, multiFmp4Bytes);

    const fmp4Streams = probe(multiFmp4Path);
    assert.deepEqual(fmp4Streams.map((s) => s.codec_name), ["h264", "aac", "mov_text", "mov_text"]);
    assert.equal(fmp4Streams[2].tags.language, "eng");
    assert.equal(fmp4Streams[3].tags.language, "zho");
    verifyFullDecode(multiFmp4Path);
    assert.ok(extractSrt(multiFmp4Path, 0).includes("Hello from pure-JS tx3g!"));
    assert.ok(extractSrt(multiFmp4Path, 1).includes("双语多轨测试通过"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
