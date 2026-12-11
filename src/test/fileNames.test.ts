import { describe, it, expect } from 'vitest';
import { storedFileName, displayFileName, fileKind, canPreview, formatFileSize, uploadProblem, MAX_UPLOAD_BYTES } from '@/lib/fileNames';

const GB = 1024 ** 3;
// What the storage service accepts in a file's address.
const ACCEPTED = /^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/;

describe('file names on the Files page', () => {
  it('stores any name in characters storage accepts and shows the real name again', () => {
    for (const name of ['Poročilo čšž (1).pdf', 'notes #1 & [draft] 😀.txt', '100% = done?.docx', 'plain-file_2.png']) {
      const stored = storedFileName(name, 1796997715411);
      expect(stored).toMatch(ACCEPTED);
      expect(stored).not.toMatch(/[#?&%+]/);
      expect(displayFileName(stored)).toBe(name);
    }
  });

  it('shows files stored before this scheme without their time stamp', () => {
    expect(displayFileName('1764942432497-COW.docx')).toBe('COW.docx');
    expect(displayFileName('no-stamp.txt')).toBe('no-stamp.txt');
  });

  it('shortens very long names but keeps the ending', () => {
    const stored = storedFileName('č'.repeat(300) + '.pdf', 1796997715411);
    expect(stored.length).toBeLessThanOrEqual(420);
    expect(displayFileName(stored).endsWith('.pdf')).toBe(true);
  });

  it('recognises file kinds whatever the letter case', () => {
    expect(fileKind('Photo.PNG')).toBe('image');
    expect(fileKind('Report.PDF')).toBe('pdf');
    expect(canPreview('Report.PDF')).toBe(true);
    expect(canPreview('archive.zip')).toBe(false);
  });

  it('refuses a file over 5 GB or one that does not fit the plan', () => {
    expect(uploadProblem(MAX_UPLOAD_BYTES + 1, 0, 100 * GB)).toMatch(/5 GB/);
    expect(uploadProblem(2 * GB, 99 * GB, 100 * GB)).toMatch(/Not enough storage/);
    expect(uploadProblem(1 * GB, 99 * GB, 100 * GB)).toBeNull();
  });

  it('writes sizes in the nearest unit', () => {
    expect(formatFileSize(5)).toBe('5 B');
    expect(formatFileSize(60 * 1024 * 1024)).toBe('60.0 MB');
    expect(formatFileSize(10240 * GB)).toBe('10.0 TB');
  });
});
