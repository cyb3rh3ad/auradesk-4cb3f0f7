import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const MIN_LENGTH = 8;

const ResetPassword = () => {
  const navigate = useNavigate();
  const [ready, setReady] = useState<'checking' | 'yes' | 'no'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  // The reset email signs the person in; without that there is nothing to change.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setReady(data.session ? 'yes' : 'no'));
  }, []);

  const mismatch = confirm.length > 0 && password !== confirm;
  const tooShort = password.length > 0 && password.length < MIN_LENGTH;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_LENGTH || password !== confirm) return;
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      toast.error('Could not change the password', { description: error.message });
      return;
    }
    toast.success('Password changed. You are signed in.');
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Choose a new password</CardTitle>
          <CardDescription>
            {ready === 'no'
              ? 'This reset link has expired or was already used.'
              : 'Pick a password you have not used here before.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {ready === 'checking' && (
            <div className="flex justify-center py-6">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          )}
          {ready === 'no' && (
            <Button asChild className="w-full">
              <Link to="/auth">Back to sign in</Link>
            </Button>
          )}
          {ready === 'yes' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={saving}
                />
                {tooShort && <p className="text-xs text-destructive">Use at least {MIN_LENGTH} characters.</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Repeat new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  disabled={saving}
                />
                {mismatch && <p className="text-xs text-destructive">The passwords don't match.</p>}
              </div>
              <Button type="submit" className="w-full" disabled={saving || tooShort || mismatch || !password || !confirm}>
                {saving ? 'Saving…' : 'Save new password'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ResetPassword;
