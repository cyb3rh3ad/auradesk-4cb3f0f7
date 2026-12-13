import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PLANS, STORAGE_BYTES_UNTIL_LOADED, type Plan } from '@/lib/plans';

export interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
}

/** The signed-in person's space used and allowance, as the upload rule sees them. */
export async function fetchStorageUsage(): Promise<StorageUsage> {
  const { data, error } = await supabase.rpc('my_storage_allowance');
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error('Could not read your storage allowance.');
  return { usedBytes: Number(row.used_bytes) || 0, limitBytes: Number(row.limit_bytes) };
}

export const storageUsageKey = (userId: string | undefined) => ['storage-usage', userId];

export function useStorageUsage(userId: string | undefined) {
  return useQuery({ queryKey: storageUsageKey(userId), enabled: !!userId, queryFn: fetchStorageUsage });
}

/** Every plan's storage allowance in bytes, read from the database. */
export function usePlanStorage(): Record<Plan, number> {
  const { data } = useQuery({
    queryKey: ['plan-storage'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plan_storage_allowances');
      if (error) throw error;
      const found = { ...STORAGE_BYTES_UNTIL_LOADED };
      for (const row of data || []) {
        if ((PLANS as string[]).includes(row.plan)) found[row.plan as Plan] = Number(row.storage_bytes);
      }
      return found;
    },
  });
  return data ?? STORAGE_BYTES_UNTIL_LOADED;
}
