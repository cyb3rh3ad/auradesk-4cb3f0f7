import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export type SubscriptionPlan = 'free' | 'advanced' | 'professional';

interface SubscriptionStatus {
  plan: SubscriptionPlan;
  subscribed: boolean;
  subscriptionEnd: string | null;
  loading: boolean;
}

interface PlanLimits {
  meetingDuration: number; // in minutes, 0 = unlimited
  weeklyTokens: number; // 0 = unlimited
  fileStorageGB: number; // 0 = unlimited
}

const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  free: {
    meetingDuration: 45,
    weeklyTokens: 15,
    fileStorageGB: 100,
  },
  advanced: {
    meetingDuration: 90,
    weeklyTokens: 20,
    fileStorageGB: 1024, // 1TB
  },
  professional: {
    meetingDuration: 0, // unlimited
    weeklyTokens: 0, // unlimited
    fileStorageGB: 10240, // 10TB
  },
};

const SUBSCRIPTION_TIERS = {
  advanced: {
    priceId: 'price_1SSf8QAQiewycKy71UNE3OZC',
    productId: 'prod_TPU66nz20lMppo',
    price: '€5',
  },
  professional: {
    priceId: 'price_1SSf8gAQiewycKy7kGwqCWbv',
    productId: 'prod_TPU6bQ0eUriSFl',
    price: '€12',
  },
};

export const useSubscription = () => {
  const { user, session } = useAuth();
  const [status, setStatus] = useState<SubscriptionStatus>({
    plan: 'free',
    subscribed: false,
    subscriptionEnd: null,
    loading: true,
  });

  const checkSubscription = async () => {
    // Require both user AND a valid session with access token
    if (!user || !session?.access_token) {
      setStatus({
        plan: 'free',
        subscribed: false,
        subscriptionEnd: null,
        loading: false,
      });
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('check-subscription');
      
      if (error) throw error;
      
      setStatus({
        plan: data.plan || 'free',
        subscribed: data.subscribed || false,
        subscriptionEnd: data.subscription_end || null,
        loading: false,
      });
    } catch (error) {
      console.error('Error checking subscription:', error);
      setStatus({
        plan: 'free',
        subscribed: false,
        subscriptionEnd: null,
        loading: false,
      });
    }
  };

  useEffect(() => {
    checkSubscription();
    
    // Refresh subscription status periodically
    const interval = setInterval(checkSubscription, 300000); // every 5 minutes
    
    return () => clearInterval(interval);
  }, [user, session?.access_token]);


  const openCustomerPortal = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('customer-portal');
      
      if (error) throw error;
      
      if (data?.url) {
        window.open(data.url, '_blank');
      }
    } catch (error) {
      console.error('Error opening customer portal:', error);
      toast.error('Failed to open customer portal');
    }
  };

  const getPlanLimits = (plan?: SubscriptionPlan): PlanLimits => {
    return PLAN_LIMITS[plan || status.plan];
  };

  const canCreateMeeting = (duration: number): boolean => {
    const limits = getPlanLimits();
    return limits.meetingDuration === 0 || duration <= limits.meetingDuration;
  };

  const canUploadFile = (sizeInBytes: number): boolean => {
    const limits = getPlanLimits();
    const sizeInGB = sizeInBytes / (1024 * 1024 * 1024);
    return limits.fileStorageGB === 0 || sizeInGB <= limits.fileStorageGB;
  };

  return {
    ...status,
    limits: getPlanLimits(),
    checkSubscription,
    openCustomerPortal,
    canCreateMeeting,
    canUploadFile,
    tiers: SUBSCRIPTION_TIERS,
  };
};