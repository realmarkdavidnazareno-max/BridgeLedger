import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canServeRawVideoExt,
  clampByteRangeChunk,
  classifyFfprobeFailure,
  formatUploadHttpError,
  formatVideoInvalidReason,
  normalizeVideoUploadMime,
  parseFfprobeJsonOutput,
  planVideoNormalization,
  selectPrimaryAvStreams,
  SUPPORTED_VIDEO_EXT_RE,
  SUPPORTED_VIDEO_MIMES,
  VIDEO_RANGE_CHUNK_BYTES,
} from './videoUpload';

test('normalizeVideoUploadMime handles aliases, uppercase, empty types, and extension fallback', () => {
  assert.equal(normalizeVideoUploadMime('video/quicktime', 'clip.MOV'), 'video/quicktime');
  assert.equal(normalizeVideoUploadMime('video/x-quicktime', 'IMG_1234.mov'), 'video/quicktime');
  assert.equal(normalizeVideoUploadMime('application/mp4', 'video.mp4'), 'video/mp4');
  assert.equal(normalizeVideoUploadMime('video/mp4v-es', 'phone.mp4'), 'video/mp4');
  assert.equal(normalizeVideoUploadMime('video/hevc', 'iphone.mov'), 'video/mp4');
  assert.equal(normalizeVideoUploadMime('video/avi', 'cam.avi'), 'video/x-msvideo');
  assert.equal(normalizeVideoUploadMime('video/msvideo', 'cam.avi'), 'video/x-msvideo');
  assert.equal(normalizeVideoUploadMime('video/x-3gpp', 'mms.3gp'), 'video/3gpp');
  assert.equal(normalizeVideoUploadMime('video/x-mpeg', 'clip.mpg'), 'video/mpeg');
  assert.equal(normalizeVideoUploadMime('video/ogv', 'clip.ogv'), 'video/ogg');
  assert.equal(normalizeVideoUploadMime('video/flv', 'clip.flv'), 'video/x-flv');
  assert.equal(normalizeVideoUploadMime('video/ts', 'clip.ts'), 'video/mp2t');
  assert.equal(normalizeVideoUploadMime('video/wmv', 'clip.wmv'), 'video/x-ms-wmv');
  assert.equal(normalizeVideoUploadMime('application/octet-stream', 'clip.mkv'), 'video/x-matroska');
  assert.equal(normalizeVideoUploadMime('', 'clip.m4v'), 'video/x-m4v');
  assert.equal(normalizeVideoUploadMime('application/x-unknown', 'vacation.mov'), 'video/quicktime');
  assert.equal(normalizeVideoUploadMime('image/jpeg', 'photo.jpg'), '');
  assert.equal(normalizeVideoUploadMime('application/pdf', 'doc.pdf'), '');

  assert.equal(SUPPORTED_VIDEO_MIMES.has('video/mp4'), true);
  assert.equal(SUPPORTED_VIDEO_MIMES.has('video/x-msvideo'), true);
  assert.equal(SUPPORTED_VIDEO_MIMES.has('video/mp2t'), true);
  assert.equal(SUPPORTED_VIDEO_EXT_RE.test('clip.AVI'), true);
  assert.equal(SUPPORTED_VIDEO_EXT_RE.test('clip.m2ts'), true);
  assert.equal(SUPPORTED_VIDEO_EXT_RE.test('clip.wmv'), true);
  assert.equal(SUPPORTED_VIDEO_EXT_RE.test('photo.jpg'), false);
});

test('planVideoNormalization chooses fastest safe tier across phone video codecs and containers', () => {
  // Fast remux copy
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuv420p', audioCodec: 'aac', hasAudio: true },
      'mp4'
    ),
    'copy'
  );
  // Android full-range yuvj420p H.264 is still copy-safe
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuvj420p', audioCodec: 'aac', hasAudio: true },
      'mov'
    ),
    'copy'
  );
  // Silent H.264 m4v is copy-safe
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: '', audioCodec: '', hasAudio: false },
      'm4v'
    ),
    'copy'
  );
  // H.264 video with PCM/ALAC/Opus/AC3 audio uses fast audio-only transcode
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuv420p', audioCodec: 'pcm_s16le', hasAudio: true },
      'mov'
    ),
    'copy-video-transcode-audio'
  );
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuvj420p', audioCodec: 'alac', hasAudio: true },
      'mov'
    ),
    'copy-video-transcode-audio'
  );
  // Non-H.264, 10-bit HDR, or non-MP4 container uses full transcode
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'hevc', pixFmt: 'yuv420p', audioCodec: 'aac', hasAudio: true },
      'mov'
    ),
    'full-transcode'
  );
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuv420p10le', audioCodec: 'aac', hasAudio: true },
      'mp4'
    ),
    'full-transcode'
  );
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'h264', pixFmt: 'yuv420p', audioCodec: 'aac', hasAudio: true },
      'mkv'
    ),
    'full-transcode'
  );
  assert.equal(
    planVideoNormalization(
      { videoCodec: 'vp9', pixFmt: 'yuv420p', audioCodec: 'opus', hasAudio: true },
      'webm'
    ),
    'full-transcode'
  );
});

test('selectPrimaryAvStreams skips embedded attached_pic cover art tracks', () => {
  const result = selectPrimaryAvStreams([
    { index: 0, codec_type: 'video', codec_name: 'mjpeg', pix_fmt: 'yuvj420p', disposition: { attached_pic: 1 } },
    { index: 1, codec_type: 'video', codec_name: 'hevc', pix_fmt: 'yuv420p10le', disposition: { attached_pic: 0 } },
    { index: 2, codec_type: 'audio', codec_name: 'aac' },
  ]);
  assert.equal(result.hasVideo, true);
  assert.equal(result.videoCodec, 'hevc');
  assert.equal(result.videoIndex, 1);
  assert.equal(result.hasAudio, true);
  assert.equal(result.audioCodec, 'aac');
  assert.equal(result.audioIndex, 2);
});

test('parseFfprobeJsonOutput tolerates warning text before or after JSON', () => {
  const clean = parseFfprobeJsonOutput('{"streams":[{"index":0,"codec_type":"video","codec_name":"h264"}]}');
  assert.equal(clean?.length, 1);
  assert.equal(clean?.[0]?.codec_name, 'h264');

  const noisy = parseFfprobeJsonOutput(
    '[mov @ 0x1] warning header\n{"streams":[{"index":0,"codec_type":"video","codec_name":"hevc"}]}\ntrailing note'
  );
  assert.equal(noisy?.length, 1);
  assert.equal(noisy?.[0]?.codec_name, 'hevc');

  assert.equal(parseFfprobeJsonOutput('not json at all'), null);
  assert.equal(parseFfprobeJsonOutput(''), null);
});

test('classifyFfprobeFailure never misreports missing ffprobe or timeouts as corrupt files', () => {
  assert.equal(canServeRawVideoExt('mp4'), true);
  assert.equal(canServeRawVideoExt('.MOV'), true);
  assert.equal(canServeRawVideoExt('webm'), true);
  assert.equal(canServeRawVideoExt('avi'), false);

  assert.equal(classifyFfprobeFailure({ code: 'ENOENT', ext: 'mp4' }), 'passthrough');
  assert.equal(classifyFfprobeFailure({ code: 'ENOENT', ext: 'avi' }), 'transcoder-unavailable');
  assert.equal(classifyFfprobeFailure({ killed: true, ext: 'mov' }), 'passthrough');
  assert.equal(classifyFfprobeFailure({ code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', ext: 'mp4' }), 'passthrough');

  assert.equal(
    classifyFfprobeFailure({
      ext: 'mp4',
      parsedStreams: [{ index: 0, codec_type: 'audio', codec_name: 'aac' }],
    }),
    'audio-only'
  );
  assert.equal(
    classifyFfprobeFailure({
      ext: 'mp4',
      stderr: '[mov,mp4] moov atom not found',
    }),
    'missing-moov'
  );
  assert.equal(
    classifyFfprobeFailure({
      ext: 'mp4',
      stderr: 'minor metadata glitch',
    }),
    'passthrough'
  );
  assert.equal(
    classifyFfprobeFailure({
      ext: 'avi',
      stderr: 'Invalid data found when processing input',
    }),
    'corrupt'
  );

  assert.match(formatVideoInvalidReason('audio-only'), /only audio/i);
  assert.match(formatVideoInvalidReason('missing-moov'), /video index/i);
  assert.match(formatVideoInvalidReason('transcoder-unavailable'), /temporarily unavailable/i);
});

test('formatUploadHttpError preserves server errors and appends HTTP status for proxy failures', () => {
  assert.equal(formatUploadHttpError(400, 'Invalid media file signature.'), 'Invalid media file signature.');
  assert.match(formatUploadHttpError(413), /413/);
  assert.match(formatUploadHttpError(502), /502/);
  assert.match(formatUploadHttpError(504), /504/);
  assert.equal(formatUploadHttpError(500, '', 'Could not finalize upload.'), 'Could not finalize upload. (HTTP 500)');
});

test('clampByteRangeChunk caps large open-ended video ranges to 4 MB chunks safely below proxy limits', () => {
  const size45Mb = Math.round(44.9 * 1024 * 1024);
  assert.equal(VIDEO_RANGE_CHUNK_BYTES, 4 * 1024 * 1024);

  // Open-ended bytes=0- on a 44.9 MB video returns only the first 4 MB
  const first = clampByteRangeChunk(0, size45Mb - 1, size45Mb);
  assert.deepEqual(first, { start: 0, end: 4 * 1024 * 1024 - 1 });

  // Tail range near end of file returns exact remaining bytes
  const tailStart = size45Mb - 512 * 1024;
  assert.deepEqual(clampByteRangeChunk(tailStart, size45Mb - 1, size45Mb), {
    start: tailStart,
    end: size45Mb - 1,
  });

  // Small range (e.g. moov probe or 2-byte health check) stays exact
  assert.deepEqual(clampByteRangeChunk(0, 1, size45Mb), { start: 0, end: 1 });
  assert.deepEqual(clampByteRangeChunk(size45Mb - 1024, size45Mb - 1, size45Mb), {
    start: size45Mb - 1024,
    end: size45Mb - 1,
  });
});

