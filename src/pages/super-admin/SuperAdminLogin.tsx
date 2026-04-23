import React, { useState } from 'react';
import { Box, Typography, TextField, Button, CircularProgress, Alert, InputAdornment, IconButton } from '@mui/material';
import { ShieldCheck, Eye, EyeOff, KeyRound, Crown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

type Step = 'password' | '2fa' | 'change-password';

const GOLD = '#D4AF37';
const GOLD_SOFT = 'rgba(212,175,55,0.16)';
const GOLD_LINE = 'rgba(212,175,55,0.45)';
const INK = '#0A0A0B';
const INK_2 = '#111114';
const INK_3 = '#1A1A1F';

export default function SuperAdminLogin() {
  const navigate = useNavigate();
  const { login, verify2Fa, changeInitialPassword } = useAuth();

  const [step, setStep] = useState<Step>('password');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode]         = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [tempToken, setTempToken]     = useState('');
  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await login(email.trim(), password);
      if (res.ok) {
        navigate('/', { replace: true });
        return;
      }
      if ((res as any).requirePasswordChange) {
        setTempToken((res as any).tempToken);
        setStep('change-password');
      } else if ((res as any).requires2Fa) {
        setTempToken((res as any).tempToken);
        setStep('2fa');
      }
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed');
    } finally { setLoading(false); }
  };

  const submit2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await verify2Fa(tempToken, code.trim());
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Invalid 2FA code');
    } finally { setLoading(false); }
  };

  const submitChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) { setError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      const res = await changeInitialPassword(tempToken, newPassword);
      if (res.ok) { navigate('/', { replace: true }); return; }
      if ((res as any).requires2Fa) {
        setTempToken((res as any).tempToken);
        setStep('2fa');
      }
    } catch (err: any) {
      setError(err?.message || 'Password change failed');
    } finally { setLoading(false); }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: INK,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
        position: 'relative',
        overflow: 'hidden',
        // Subtle gold radial vignette
        background: `radial-gradient(1200px 600px at 50% -10%, ${GOLD_SOFT} 0%, transparent 60%), radial-gradient(800px 400px at 50% 110%, rgba(212,175,55,0.08) 0%, transparent 60%), ${INK}`,
      }}
    >
      {/* Faint grid background */}
      <Box
        aria-hidden
        sx={{
          position: 'absolute', inset: 0,
          backgroundImage: `linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
          maskImage: 'radial-gradient(ellipse at center, black 50%, transparent 90%)',
          pointerEvents: 'none',
        }}
      />

      <Box
        sx={{
          position: 'relative',
          width: '100%',
          maxWidth: 460,
          bgcolor: INK_2,
          border: `1px solid ${GOLD_LINE}`,
          borderRadius: 3,
          p: { xs: 3, sm: 4 },
          boxShadow: `0 0 0 1px rgba(212,175,55,0.08), 0 25px 50px -12px rgba(0,0,0,0.8), 0 0 80px ${GOLD_SOFT}`,
        }}
      >
        {/* Crest */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 3 }}>
          <Box
            sx={{
              width: 64, height: 64, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: `linear-gradient(135deg, ${GOLD} 0%, #8a6b1c 100%)`,
              boxShadow: `0 0 30px ${GOLD_SOFT}`,
              mb: 1.5,
            }}
          >
            <Crown size={30} color={INK} strokeWidth={2.4} />
          </Box>
          <Typography sx={{ fontSize: 11, letterSpacing: 3, color: GOLD, fontWeight: 700, textTransform: 'uppercase' }}>
            High Q · Master Access
          </Typography>
          <Typography sx={{ fontSize: 22, fontWeight: 700, mt: 0.5, color: '#fff' }}>
            Super Admin Portal
          </Typography>
          <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', mt: 0.5 }}>
            Restricted entry · activity is logged
          </Typography>
        </Box>

        {error && (
          <Alert
            severity="error"
            sx={{
              mb: 2, bgcolor: 'rgba(220,38,38,0.12)', color: '#fecaca',
              border: '1px solid rgba(220,38,38,0.35)',
              '& .MuiAlert-icon': { color: '#fca5a5' },
            }}
          >
            {error}
          </Alert>
        )}

        {step === 'password' && (
          <Box component="form" onSubmit={submitPassword} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <DarkField
              label="Email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoFocus
              required
            />
            <DarkField
              label="Password"
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              endAdornment={
                <InputAdornment position="end">
                  <IconButton onClick={() => setShowPwd(v => !v)} edge="end" sx={{ color: 'rgba(255,255,255,0.5)' }}>
                    {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                  </IconButton>
                </InputAdornment>
              }
            />
            <GoldButton type="submit" disabled={loading} icon={<ShieldCheck size={18} />}>
              {loading ? <CircularProgress size={20} sx={{ color: INK }} /> : 'Authenticate'}
            </GoldButton>
          </Box>
        )}

        {step === '2fa' && (
          <Box component="form" onSubmit={submit2fa} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography sx={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', mb: 0.5 }}>
              Enter the 6-digit code from your authenticator app.
            </Typography>
            <DarkField
              label="Verification Code"
              value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
              required
              inputProps={{ maxLength: 6, inputMode: 'numeric', style: { textAlign: 'center', letterSpacing: 8, fontSize: 22, fontWeight: 600 } }}
            />
            <GoldButton type="submit" disabled={loading || code.length !== 6} icon={<KeyRound size={18} />}>
              {loading ? <CircularProgress size={20} sx={{ color: INK }} /> : 'Verify & Enter'}
            </GoldButton>
          </Box>
        )}

        {step === 'change-password' && (
          <Box component="form" onSubmit={submitChange} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography sx={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', mb: 0.5 }}>
              You must set a new password before continuing.
            </Typography>
            <DarkField
              label="New Password (min 8 chars)"
              type={showPwd ? 'text' : 'password'}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              autoFocus
              required
              endAdornment={
                <InputAdornment position="end">
                  <IconButton onClick={() => setShowPwd(v => !v)} edge="end" sx={{ color: 'rgba(255,255,255,0.5)' }}>
                    {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                  </IconButton>
                </InputAdornment>
              }
            />
            <GoldButton type="submit" disabled={loading || newPassword.length < 8} icon={<KeyRound size={18} />}>
              {loading ? <CircularProgress size={20} sx={{ color: INK }} /> : 'Set Password & Continue'}
            </GoldButton>
          </Box>
        )}

        <Typography sx={{ mt: 3, fontSize: 11, color: 'rgba(255,255,255,0.35)', textAlign: 'center' }}>
          For staff and HR sign-in use the standard portal at{' '}
          <Box component="a" href="/login" sx={{ color: GOLD, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
            /login
          </Box>
        </Typography>
      </Box>
    </Box>
  );
}

// ── Dark/gold themed input wrapper ─────────────────────────────────────────────
function DarkField({ endAdornment, ...props }: any) {
  return (
    <TextField
      {...props}
      fullWidth
      variant="outlined"
      InputLabelProps={{ sx: { color: 'rgba(255,255,255,0.55)', '&.Mui-focused': { color: GOLD } } }}
      InputProps={{
        ...(props.InputProps || {}),
        endAdornment,
        sx: {
          color: '#fff',
          bgcolor: INK_3,
          '& fieldset':                        { borderColor: 'rgba(255,255,255,0.12)' },
          '&:hover fieldset':                  { borderColor: 'rgba(212,175,55,0.4)' },
          '&.Mui-focused fieldset':            { borderColor: `${GOLD} !important`, boxShadow: `0 0 0 3px ${GOLD_SOFT}` },
        },
      }}
    />
  );
}

function GoldButton({ children, icon, ...props }: any) {
  return (
    <Button
      {...props}
      fullWidth
      variant="contained"
      startIcon={icon}
      sx={{
        mt: 1,
        py: 1.4,
        textTransform: 'none',
        fontSize: 15,
        fontWeight: 700,
        color: INK,
        background: `linear-gradient(135deg, ${GOLD} 0%, #b8941f 100%)`,
        boxShadow: `0 8px 24px ${GOLD_SOFT}`,
        '&:hover': { background: `linear-gradient(135deg, #e6c247 0%, #cc9f1f 100%)` },
        '&.Mui-disabled': { background: 'rgba(212,175,55,0.25)', color: 'rgba(0,0,0,0.45)' },
      }}
    >
      {children}
    </Button>
  );
}
