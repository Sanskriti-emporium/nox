import { useState } from 'react';
import { apiFetch, setSessionToken } from '../lib/api.ts';
import type { AuthState } from '../types/machina.ts';
import { X } from 'lucide-react';

interface Props {
  auth: AuthState;
  onClose: () => void;
  onAuthenticated: () => void;
}

export function FounderAuthModal({ auth, onClose, onAuthenticated }: Props) {
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isClaimMode = !auth.isClaimed && !auth.envPasscodeActive;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isClaimMode && passcode !== confirm) {
      setError('Passcodes do not match.');
      return;
    }
    setLoading(true);
    try {
      const endpoint = isClaimMode ? '/api/auth/claim' : '/api/auth/login';
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setSessionToken(res.token);
      onAuthenticated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md border border-[#353944] bg-[#101114] p-7 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#23262E] pb-4">
          <div>
            <h2 className="font-display-serif text-lg text-[#EAE7E0]">
              {isClaimMode ? 'Claim Founder Access' : 'Founder Sign In'}
            </h2>
            <p className="text-xs text-[#8C8E96] mt-1">
              {auth.founderName} · {auth.organization}
            </p>
          </div>
          <button onClick={onClose} className="text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#B8B5AC] leading-relaxed">
          {isClaimMode
            ? 'Set your initial Founder passcode (min. 6 characters). It is hashed server-side with scrypt and locks this one-time setup form immediately.'
            : 'Authenticate to authorize Level 2–4 approval requests, toggle Emergency Stop, verify permanent memories, or restore snapshots.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            required
            autoFocus
            minLength={isClaimMode ? 6 : 1}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={isClaimMode ? 'Choose Founder passcode (6+ chars)' : 'Enter Founder passcode'}
            className="w-full bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm text-[#EAE7E0]"
          />
          {isClaimMode && (
            <input
              type="password"
              required
              minLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm Founder passcode"
              className="w-full bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm text-[#EAE7E0]"
            />
          )}
          {error && <div className="text-xs text-red-300">{error}</div>}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#C5A059] hover:bg-[#DFC080] text-[#09090B] text-xs font-semibold cursor-pointer"
            >
              {loading ? 'Verifying...' : isClaimMode ? 'Claim & Authenticate' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
