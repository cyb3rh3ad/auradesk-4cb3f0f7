import { describe, it, expect } from 'vitest';
import { shouldSplit, packFrom, opensInApp, PACK_FROM_BYTES, SINGLE_FILE_BYTES, COMPRESS_FROM_BYTES, PART_BYTES, partCount, partRange, partName, isPartsPath, manifestPath, partsFolderName, parsePartsFolder } from '@/lib/fileParts';

const MB = 1024 * 1024;
const GB = 1024 * MB;

describe('massive files in parts', () => {
  it('always splits a file over 5 GB, whatever it contains', () => {
    expect(shouldSplit(SINGLE_FILE_BYTES + 1, null)).toBe(true);
    expect(shouldSplit(20 * GB, 1)).toBe(true);
  });

  it('keeps videos and other already-packed files whole up to 5 GB', () => {
    expect(shouldSplit(3 * GB, 0.99)).toBe(false);
    expect(shouldSplit(SINGLE_FILE_BYTES, 0.99)).toBe(false);
    expect(shouldSplit(3 * GB, null)).toBe(false);
  });

  it('packs a big file only when packing really shrinks it', () => {
    expect(shouldSplit(COMPRESS_FROM_BYTES, 0.4)).toBe(true);
    expect(shouldSplit(COMPRESS_FROM_BYTES - 1, 0.1)).toBe(false);
    expect(shouldSplit(1 * GB, 0.95)).toBe(false);
  });

  it('packs documents and data from 8 MB, but keeps photos, videos, sound and PDFs whole so they still open in the app', () => {
    const doc = { name: 'export.csv', type: 'text/csv' };
    const video = { name: 'holiday.MOV', type: '' };
    expect(PACK_FROM_BYTES).toBe(8 * MB);
    expect(packFrom(doc)).toBe(8 * MB);
    expect(shouldSplit(8 * MB, 0.3, packFrom(doc))).toBe(true);
    expect(shouldSplit(8 * MB - 1, 0.3, packFrom(doc))).toBe(false);
    expect(shouldSplit(50 * MB, 0.95, packFrom(doc))).toBe(false);
    expect(opensInApp(video)).toBe(true);
    expect(opensInApp({ name: 'scan', type: 'application/pdf' })).toBe(true);
    expect(packFrom(video)).toBe(COMPRESS_FROM_BYTES);
    expect(shouldSplit(100 * MB, 0.3, packFrom(video))).toBe(false);
  });

  it('cuts a file into 32 MB pieces that cover it exactly', () => {
    const size = 100 * MB + 5;
    expect(PART_BYTES).toBe(32 * MB);
    expect(partCount(size)).toBe(4);
    expect(partRange(0, size)).toEqual([0, 32 * MB]);
    expect(partRange(3, size)).toEqual([96 * MB, size]);
    expect(partCount(0)).toBe(1);
    expect(partName(7)).toBe('000007');
  });

  it('recognises a file stored in parts and reads its size from the folder name', () => {
    const folder = partsFolderName('1797160866959-backup.sql', 7 * GB);
    expect(isPartsPath(manifestPath(`user/${folder}`))).toBe(true);
    expect(isPartsPath('user/1797160866959-photo.png')).toBe(false);
    expect(parsePartsFolder(folder)).toEqual({ stored: '1797160866959-backup.sql', size: 7 * GB, createdMs: 1797160866959 });
    expect(parsePartsFolder('1797160866959-photo.png')).toBeNull();
  });
});
