export interface SubtitleCue {
  /** Cue start time in seconds */
  start: number;
  /** Cue end time in seconds */
  end: number;
  /** Plain UTF-8 cue text (newlines allowed) */
  text: string;
}

export interface Mp4Box {
  /** FourCC box type (e.g. "ftyp", "moov", "mdat") */
  type: string;
  /** Start byte offset inside the buffer */
  start: number;
  /** Exclusive end byte offset inside the buffer */
  end: number;
  /** Payload start offset (after 8-byte or 16-byte header) */
  data: number;
}

export interface EmbedTx3gOptions {
  /** BCP-47, ISO 639-1, or ISO 639-2 language code (e.g. "en", "zh-CN", "eng", "zho"). Default: "und" */
  language?: string;
  /** Track display name stored in the hdlr box. Default: "Subtitles" */
  trackName?: string;
  /** Default tx3g font size in points (8..255). Default: 24 */
  fontSize?: number;
  /** Default tx3g font name in ftab box. Default: "Sans-Serif" */
  fontName?: string;
}

export interface MergeBilingualOptions {
  /** Maximum midpoint gap in seconds for non-overlapping cue matching. Default: 1.2 */
  toleranceSec?: number;
  /** Place secondary cue text above primary cue text when true. Default: false */
  secondaryFirst?: boolean;
}

export interface VttParseResult {
  cues: SubtitleCue[];
  timestampMap: { local: number; pts: number } | null;
}

export interface FormattedSubtitles {
  count: number;
  text: string;
}

export type SubtitleFormat = "srt" | "vtt" | "txt";
export type SubtitleInputHint = "vtt" | "srt" | "ass" | "ttml" | "";

export function mp4Boxes(bytes: Uint8Array, start?: number, end?: number): Mp4Box[];
export function iso6392Code(lang?: string): number;
export function embedTx3gSubtitles(
  mp4Bytes: Uint8Array | ArrayBuffer,
  cues: SubtitleCue[],
  options?: EmbedTx3gOptions,
): Uint8Array;

export function parseVtt(input: string): VttParseResult;
export function parseSrt(input: string): SubtitleCue[];
export function parseTtml(xml: string): SubtitleCue[];
export function parseAss(input: string): SubtitleCue[];
export function parseSubtitles(input: string, hint?: SubtitleInputHint): SubtitleCue[];
export function shiftCues(cues: SubtitleCue[], offsetMs?: number): SubtitleCue[];
export function mergeBilingualCues(
  primaryCues: SubtitleCue[],
  secondaryCues: SubtitleCue[],
  options?: MergeBilingualOptions,
): SubtitleCue[];
export function formatSubtitles(cues: SubtitleCue[], format?: SubtitleFormat): FormattedSubtitles;
export function formatBilingualSubtitles(
  primaryCues: SubtitleCue[],
  secondaryCues: SubtitleCue[],
  format?: SubtitleFormat,
  options?: MergeBilingualOptions,
): FormattedSubtitles;
