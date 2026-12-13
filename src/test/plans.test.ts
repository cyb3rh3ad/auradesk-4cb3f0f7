import { describe, expect, it } from 'vitest';
import { aiAllowanceLabel, formatAllowance, storageLabel, STORAGE_BYTES_UNTIL_LOADED } from '@/lib/plans';
import { weeklyAiLimit } from '../../supabase/functions/_shared/rules';
import { uploadProblem } from '@/lib/fileNames';

const GB = 1024 ** 3;

describe('weekly AI allowance shown to people', () => {
  it('is the number the backend enforces, counted in AI actions', () => {
    expect(aiAllowanceLabel('free')).toBe(`${weeklyAiLimit('free')} AI actions per week`);
    expect(aiAllowanceLabel('advanced')).toBe(`${weeklyAiLimit('advanced')} AI actions per week`);
    expect(aiAllowanceLabel('free')).toBe('15 AI actions per week');
    expect(aiAllowanceLabel('advanced')).toBe('20 AI actions per week');
    expect(aiAllowanceLabel('professional')).toBe('Unlimited AI actions');
  });
});

describe('storage allowance', () => {
  it('reads as 100 GB, 1 TB and 10 TB', () => {
    expect(storageLabel(STORAGE_BYTES_UNTIL_LOADED.free)).toBe('100 GB file storage');
    expect(formatAllowance(STORAGE_BYTES_UNTIL_LOADED.advanced)).toBe('1 TB');
    expect(formatAllowance(STORAGE_BYTES_UNTIL_LOADED.professional)).toBe('10 TB');
  });

  it('lets a file in while it fits the allowance and refuses it once it does not', () => {
    expect(uploadProblem(1 * GB, 99 * GB, 100 * GB)).toBeNull();
    expect(uploadProblem(2 * GB, 99 * GB, 100 * GB)).toMatch(/Not enough storage left/);
  });
});
