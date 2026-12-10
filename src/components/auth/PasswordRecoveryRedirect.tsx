import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { PASSWORD_RECOVERY_KEY } from '@/lib/passwordRecovery';

/** Sends someone who opened a password reset email to the "choose a new password" page. */
export const PasswordRecoveryRedirect = () => {
  const navigate = useNavigate();

  useEffect(() => {
    const pending = () => {
      try { return sessionStorage.getItem(PASSWORD_RECOVERY_KEY) === 'true'; } catch { return false; }
    };
    const go = () => {
      try { sessionStorage.removeItem(PASSWORD_RECOVERY_KEY); } catch {}
      navigate('/reset-password', { replace: true });
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && pending())) go();
    });
    // The link may already have been read before this component mounted.
    if (pending()) {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session && pending()) go();
      });
    }
    return () => subscription.unsubscribe();
  }, [navigate]);

  return null;
};
