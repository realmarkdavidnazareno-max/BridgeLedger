export type VideoNormalizationMode = 'copy' | 'copy-video-transcode-audio' | 'full-transcode';

export interface VideoProbeInfo {
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string;
  pixFmt: string;
  audioCodec: string;
  videoIndex?: number;
  audioIndex?: number;
}

const VIDEO_MIME_ALIASES: Record<string, string> = {
  'video/mp4': 'video/mp4',
  'video/mp4v-es': 'video/mp4',
  'video/h264': 'video/mp4',
  'video/x-h264': 'video/mp4',
  'video/avc': 'video/mp4',
  'video/hevc': 'video/mp4',
  'video/x-hevc': 'video/mp4',
  'video/h265': 'video/mp4',
  'video/x-h265': 'video/mp4',
  'application/mp4': 'video/mp4',
  'video/webm': 'video/webm',
  'video/x-webm': 'video/webm',
  'video/quicktime': 'video/quicktime',
  'video/x-quicktime': 'video/quicktime',
  'video/mov': 'video/quicktime',
  'video/m4v': 'video/x-m4v',
  'video/x-m4v': 'video/x-m4v',
  'video/3gp': 'video/3gpp',
  'video/3gpp': 'video/3gpp',
  'video/x-3gpp': 'video/3gpp',
  'video/3gpp2': 'video/3gpp2',
  'video/x-3gpp2': 'video/3gpp2',
  'video/mkv': 'video/x-matroska',
  'video/matroska': 'video/x-matroska',
  'video/x-matroska': 'video/x-matroska',
  'video/avi': 'video/x-msvideo',
  'video/msvideo': 'video/x-msvideo',
  'video/x-msvideo': 'video/x-msvideo',
  'video/x-ms-avi': 'video/x-msvideo',
  'video/mpeg': 'video/mpeg',
  'video/mpg': 'video/mpeg',
  'video/x-mpeg': 'video/mpeg',
  'video/x-mpg': 'video/mpeg',
  'video/ogg': 'video/ogg',
  'video/ogv': 'video/ogg',
  'application/ogg': 'video/ogg',
  'video/x-flv': 'video/x-flv',
  'video/flv': 'video/x-flv',
  'video/x-flash-video': 'video/x-flv',
  'video/mp2t': 'video/mp2t',
  'video/ts': 'video/mp2t',
  'video/x-m2ts': 'video/mp2t',
  'video/vnd.dlna.mpeg-tts': 'video/mp2t',
  'video/x-ms-wmv': 'video/x-ms-wmv',
  'video/wmv': 'video/x-ms-wmv',
  'video/x-ms-asf': 'video/x-ms-wmv',
  'video/asf': 'video/x-ms-wmv',
};

const VIDEO_EXT_TO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  f4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
  '3gpp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  ogv: 'video/ogg',
  flv: 'video/x-flv',
  ts: 'video/mp2t',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  wmv: 'video/x-ms-wmv',
  asf: 'video/x-ms-wmv',
};

export const SUPPORTED_VIDEO_MIMES: ReadonlySet<string> = new Set(Object.values(VIDEO_MIME_ALIASES));

export const SUPPORTED_VIDEO_EXT_RE = /\.(mp4|f4v|webm|mov|qt|m4v|3gp|3gpp|3g2|mkv|avi|mpg|mpeg|ogv|flv|ts|mts|m2ts|wmv|asf)$/i;

export const VIDEO_FILE_INPUT_ACCEPT =
  'video/*,video/mp4,video/webm,video/quicktime,video/x-m4v,video/3gpp,video/3gpp2,video/x-matroska,video/x-msvideo,video/mpeg,video/ogg,video/x-flv,video/mp2t,video/x-ms-wmv,.mp4,.mov,.webm,.m4v,.3gp,.3g2,.mkv,.avi,.mpg,.mpeg,.ogv,.flv,.ts,.mts,.m2ts,.wmv';

export function extractLowerFileExt(fileName: string): string {
  const clean = (fileName || '').trim().toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot < 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1);
}

/**
 * Normalizes any browser/phone-reported video MIME alias or falls back to file extension
 * when the browser reports an empty, generic, or non-standard MIME type.
 */
export function normalizeVideoUploadMime(fileType: string, fileName: string): string {
  const raw = (fileType || '').split(';')[0].trim().toLowerCase();
  const mapped = VIDEO_MIME_ALIASES[raw];
  if (mapped) return mapped;
  const ext = extractLowerFileExt(fileName);
  if (ext && VIDEO_EXT_TO_MIME[ext]) {
    return VIDEO_EXT_TO_MIME[ext];
  }
  return '';
}

/**
 * Decides the fastest safe ffmpeg normalization tier:
 * - 'copy': already H.264 (yuv420p/yuvj420p) + AAC/MP3/silent in MP4/MOV/M4V (<0.5s).
 * - 'copy-video-transcode-audio': already H.264 video, only audio needs AAC (<1-2s).
 * - 'full-transcode': HEVC/VP8/VP9/AV1/MPEG-4/10-bit/other containers (runs async in job queue).
 */
export function planVideoNormalization(
  probe: Pick<VideoProbeInfo, 'videoCodec' | 'pixFmt' | 'audioCodec' | 'hasAudio'>,
  sourceExt: string
): VideoNormalizationMode {
  const ext = (sourceExt || '').trim().toLowerCase().replace(/^\./, '');
  const isMp4Family = ext === 'mp4' || ext === 'mov' || ext === 'm4v';
  const vCodec = (probe.videoCodec || '').trim().toLowerCase();
  const pixFmt = (probe.pixFmt || '').trim().toLowerCase();
  const aCodec = (probe.audioCodec || '').trim().toLowerCase();

  const videoCopySafe =
    isMp4Family &&
    vCodec === 'h264' &&
    (pixFmt === 'yuv420p' || pixFmt === 'yuvj420p' || pixFmt === '');

  if (!videoCopySafe) {
    return 'full-transcode';
  }
  if (!probe.hasAudio || aCodec === 'aac' || aCodec === 'mp3') {
    return 'copy';
  }
  return 'copy-video-transcode-audio';
}

/**
 * Selects the primary playable video and audio stream indices while skipping
 * embedded cover-art tracks (disposition.attached_pic === 1).
 */
export function selectPrimaryAvStreams(
  streams: ReadonlyArray<{
    index?: number;
    codec_type?: string;
    codec_name?: string;
    pix_fmt?: string;
    disposition?: { attached_pic?: number };
  }>
): VideoProbeInfo {
  const videoCandidates = streams.filter((s) => s.codec_type === 'video');
  const video =
    videoCandidates.find((s) => s.disposition?.attached_pic !== 1) || videoCandidates[0];
  const audio = streams.find((s) => s.codec_type === 'audio');
  return {
    hasVideo: Boolean(video),
    hasAudio: Boolean(audio),
    videoCodec: String(video?.codec_name || '').toLowerCase(),
    pixFmt: String(video?.pix_fmt || '').toLowerCase(),
    audioCodec: String(audio?.codec_name || '').toLowerCase(),
    videoIndex: typeof video?.index === 'number' ? video.index : undefined,
    audioIndex: typeof audio?.index === 'number' ? audio.index : undefined,
  };
}

export interface FfprobeStreamLike {
  index?: number;
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  disposition?: { attached_pic?: number };
}

/**
 * Parses ffprobe JSON stream output, tolerating any leading/trailing warning lines.
 * Returns null if no valid JSON object with a streams array is present.
 */
export function parseFfprobeJsonOutput(raw: string | undefined): FfprobeStreamLike[] | null {
  const text = (raw || '').trim();
  if (!text) return null;
  const candidates: string[] = [text];
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace && (firstBrace > 0 || lastBrace < text.length - 1)) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { streams?: unknown };
      if (parsed && Array.isArray(parsed.streams)) {
        return parsed.streams as FfprobeStreamLike[];
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const BROWSER_NATIVE_VIDEO_EXTS: ReadonlySet<string> = new Set(['mp4', 'mov', 'm4v', 'webm']);

export function canServeRawVideoExt(ext: string): boolean {
  const clean = (ext || '').trim().toLowerCase().replace(/^\./, '');
  return BROWSER_NATIVE_VIDEO_EXTS.has(clean);
}

export type VideoInvalidReason =
  | 'audio-only'
  | 'missing-moov'
  | 'no-video-track'
  | 'corrupt'
  | 'transcoder-unavailable';

export function classifyFfprobeFailure(params: {
  code?: string;
  killed?: boolean;
  stderr?: string;
  ext: string;
  parsedStreams?: ReadonlyArray<FfprobeStreamLike> | null;
}): 'passthrough' | VideoInvalidReason {
  const code = (params.code || '').toUpperCase();
  const stderr = (params.stderr || '').toLowerCase();
  const rawSafe = canServeRawVideoExt(params.ext);

  // System/binary unavailability or timeout should NEVER be misreported as a corrupt file
  if (
    code === 'ENOENT' ||
    code === 'EACCES' ||
    code === 'ETIMEDOUT' ||
    code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
    params.killed
  ) {
    return rawSafe ? 'passthrough' : 'transcoder-unavailable';
  }

  // If ffprobe parsed valid streams and there is explicitly no video track
  if (Array.isArray(params.parsedStreams)) {
    const info = selectPrimaryAvStreams(params.parsedStreams);
    if (!info.hasVideo && info.hasAudio) {
      return 'audio-only';
    }
    if (!info.hasVideo && params.parsedStreams.length > 0) {
      return 'no-video-track';
    }
    if (!info.hasVideo && params.parsedStreams.length === 0) {
      return rawSafe ? 'passthrough' : 'no-video-track';
    }
  }

  if (stderr.includes('moov atom not found')) {
    return 'missing-moov';
  }

  // For browser-native containers that already passed strict magic-byte validation,
  // avoid falsely deleting/rejecting playable clips on quirky ffprobe metadata errors.
  if (rawSafe) {
    return 'passthrough';
  }

  return 'corrupt';
}

export function formatVideoInvalidReason(kind: VideoInvalidReason): string {
  switch (kind) {
    case 'audio-only':
      return 'This file contains only audio and no playable video track.';
    case 'missing-moov':
      return 'This video file is incomplete or missing its video index. Try re-saving or trimming it in your gallery, then upload again.';
    case 'no-video-track':
      return 'No playable video track was found in this file. Please try re-saving it as MP4 and uploading again.';
    case 'transcoder-unavailable':
      return 'Video conversion is temporarily unavailable. Please upload an MP4, MOV, or WebM clip instead.';
    case 'corrupt':
    default:
      return 'Could not read this video file. Please try re-saving it as MP4 or MOV and uploading again.';
  }
}

/**
 * Builds clear user-facing error text when an upload HTTP response returns a
 * non-JSON proxy error page (e.g., 413 Payload Too Large, 502 Bad Gateway, 504 Timeout).
 */
export function formatUploadHttpError(
  status: number,
  serverError?: string,
  fallback = 'Upload failed. Please try again.'
): string {
  const clean = (serverError || '').trim();
  if (clean) return clean;
  if (status === 413) {
    return 'Upload chunk was rejected as too large by the server proxy (HTTP 413). Please retry.';
  }
  if (status === 502 || status === 503) {
    return `The server is temporarily busy (HTTP ${status}). Please try again in a moment.`;
  }
  if (status === 504) {
    return 'The server timed out while finishing the upload (HTTP 504). Please retry.';
  }
  if (status >= 400) {
    return `${fallback} (HTTP ${status})`;
  }
  return fallback;
}

/** Max bytes returned per HTTP 206 Range response (safely below Cloud Run's 32 MB proxy limit). */
export const VIDEO_RANGE_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * Clamps a valid byte range [start, end] so each HTTP 206 response stays within maxChunkBytes.
 * Browsers automatically issue sequential Range requests to stream the full video.
 */
export function clampByteRangeChunk(
  start: number,
  end: number,
  totalSize: number,
  maxChunkBytes: number = VIDEO_RANGE_CHUNK_BYTES
): { start: number; end: number } {
  const safeStart = Math.max(0, Math.min(Math.trunc(start), Math.max(0, totalSize - 1)));
  const maxEnd = Math.max(0, totalSize - 1);
  const clampedChunkEnd =
    maxChunkBytes > 0 ? Math.min(safeStart + Math.trunc(maxChunkBytes) - 1, maxEnd) : maxEnd;
  const safeEnd = Math.max(safeStart, Math.min(Math.trunc(end), clampedChunkEnd));
  return { start: safeStart, end: safeEnd };
}

