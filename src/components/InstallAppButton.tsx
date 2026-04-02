import React, { useState, useEffect } from 'react';
import { Button, Tooltip, Snackbar, Alert } from '@mui/material';
import { Download } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [snack, setSnack] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);

    window.addEventListener('appinstalled', () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setSnack(true);
    });

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setInstalled(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    setDeferredPrompt(null);
  };

  if (installed || !deferredPrompt) return null;

  return (
    <>
      <Tooltip title="Install GMC HR as an app on your device">
        <Button
          size="small"
          variant="outlined"
          onClick={handleInstall}
          startIcon={<Download size={15} />}
          sx={{
            borderRadius: 2,
            fontSize: 11,
            fontWeight: 700,
            px: 1.5,
            py: 0.5,
            borderColor: 'primary.main',
            color: 'primary.main',
            whiteSpace: 'nowrap',
            '&:hover': { bgcolor: 'primary.main', color: 'white' },
          }}
        >
          Install App
        </Button>
      </Tooltip>
      <Snackbar open={snack} autoHideDuration={4000} onClose={() => setSnack(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" sx={{ width: '100%' }}>
          GMC HR installed successfully! You can now open it from your home screen.
        </Alert>
      </Snackbar>
    </>
  );
}
