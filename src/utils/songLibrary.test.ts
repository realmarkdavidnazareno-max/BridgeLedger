import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  dedupeSongs,
  filterSongCatalog,
  formatCatalogTrackTitle,
  getSongCategoryLabel,
  isSafeSongArtworkUrl,
  mergeCatalogSongs,
  type SongCatalogItem,
} from './songLibrary.ts';
import { isSafeAudioUrl, SOCIAL_LIMITS } from './social.ts';

const SAMPLE_SONGS: SongCatalogItem[] = [
  {
    id: '101',
    title: 'Multo',
    artist: 'Cup of Joe',
    category: 'opm',
    audioUrl: 'https://audio-ssl.itunes.apple.com/preview/multo.m4a',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg',
    durationSec: 230,
  },
  {
    id: '102',
    title: 'Rice Field',
    artist: 'Jay Chou',
    category: 'mandopop',
    audioUrl: 'https://audio-ssl.itunes.apple.com/preview/rice.m4a',
  },
  {
    id: '103',
    title: 'Midnight Study',
    artist: 'Chill Beats',
    category: 'lofi',
    audioUrl: 'https://audio-ssl.itunes.apple.com/preview/study.m4a',
  },
];

test('song library filters by category and search query accurately', () => {
  assert.equal(filterSongCatalog(SAMPLE_SONGS, 'all', '').length, 3);
  assert.deepEqual(
    filterSongCatalog(SAMPLE_SONGS, 'opm', '').map((s) => s.id),
    ['101']
  );
  assert.deepEqual(
    filterSongCatalog(SAMPLE_SONGS, 'all', 'jay chou').map((s) => s.id),
    ['102']
  );
  assert.deepEqual(
    filterSongCatalog(SAMPLE_SONGS, 'all', 'lo-fi').map((s) => s.id),
    ['103']
  );
  assert.equal(filterSongCatalog(SAMPLE_SONGS, 'rock', 'multo').length, 0);
  assert.equal(getSongCategoryLabel('opm'), 'OPM');
  assert.equal(getSongCategoryLabel('unknown'), 'Music');
});

test('formatCatalogTrackTitle clamps to audioTitleMax and validates artwork URLs', () => {
  assert.equal(
    formatCatalogTrackTitle({ title: 'Multo', artist: 'Cup of Joe' }),
    'Multo — Cup of Joe'
  );
  assert.equal(formatCatalogTrackTitle({ title: 'Solo Track', artist: '' }), 'Solo Track');
  const veryLong = formatCatalogTrackTitle({
    title: 'A'.repeat(90),
    artist: 'B'.repeat(50),
  });
  assert.equal(veryLong.length, SOCIAL_LIMITS.audioTitleMax);

  assert.equal(isSafeSongArtworkUrl('https://is1-ssl.mzstatic.com/art.jpg'), true);
  assert.equal(isSafeSongArtworkUrl('http://insecure.example.com/art.jpg'), false);
  assert.equal(isSafeSongArtworkUrl('javascript:alert(1)'), false);
  assert.equal(isSafeSongArtworkUrl(''), false);
});

test('dedupeSongs and mergeCatalogSongs drop duplicates and unsafe URLs', () => {
  const dirty: SongCatalogItem[] = [
    SAMPLE_SONGS[0],
    SAMPLE_SONGS[0],
    {
      id: 'bad1',
      title: 'Unsafe',
      artist: 'X',
      category: 'pop',
      audioUrl: 'http://evil.example.com/song.mp3',
    },
    SAMPLE_SONGS[1],
  ];
  assert.deepEqual(
    dedupeSongs(dirty).map((s) => s.id),
    ['101', '102']
  );
  assert.deepEqual(
    mergeCatalogSongs([SAMPLE_SONGS[0]], [SAMPLE_SONGS[0], SAMPLE_SONGS[2]]).map((s) => s.id),
    ['101', '103']
  );
});

test('bundled community-songs.json contains 1,000+ safe, unique, playable tracks', () => {
  const filePath = path.resolve(process.cwd(), 'public', 'data', 'community-songs.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
    total: number;
    songs: SongCatalogItem[];
  };
  assert.ok(Array.isArray(raw.songs), 'songs should be an array');
  assert.ok(raw.songs.length >= 1000, `Expected 1000+ songs, got ${raw.songs.length}`);
  assert.equal(raw.total, raw.songs.length);

  const ids = new Set<string>();
  for (const song of raw.songs) {
    assert.ok(song.id && !ids.has(song.id), `Duplicate or missing id: ${song.id}`);
    ids.add(song.id);
    assert.ok(song.title.trim().length > 0);
    assert.ok(song.artist.trim().length > 0);
    assert.ok(
      isSafeAudioUrl(song.audioUrl),
      `Unsafe audioUrl for ${song.id}: ${song.audioUrl}`
    );
    if (song.artworkUrl) {
      assert.ok(
        isSafeSongArtworkUrl(song.artworkUrl),
        `Unsafe artworkUrl for ${song.id}: ${song.artworkUrl}`
      );
    }
  }
});
