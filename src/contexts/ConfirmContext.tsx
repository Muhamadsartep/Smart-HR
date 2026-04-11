import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import {
  Dialog, DialogContent, DialogActions, Button, Typography, Box,
} from '@mui/material';
import { AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ConfirmOptions {
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
  resolve: ((value: boolean) => void) | null;
}

interface ConfirmContextType {
  confirm: (options?: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextType | undefined>(undefined);

const MotionBox = motion.create(Box);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConfirmState>({
    open: false,
    resolve: null,
    title: undefined,
    message: undefined,
    confirmLabel: undefined,
    cancelLabel: undefined,
  });

  const confirm = useCallback((options: ConfirmOptions = {}): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setState({
        open: true,
        resolve,
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel,
        cancelLabel: options.cancelLabel,
      });
    });
  }, []);

  const handleChoice = (choice: boolean) => {
    state.resolve?.(choice);
    setState(s => ({ ...s, open: false, resolve: null }));
  };

  const title = state.title ?? 'ئایا دڵنیایت لە سڕینەوەی ئەم بڕگەیە؟';
  const confirmLabel = state.confirmLabel ?? 'بەڵێ، بسڕەوە';
  const cancelLabel = state.cancelLabel ?? 'نەخێر، پەشیمانم';

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}

      <Dialog
        open={state.open}
        onClose={() => handleChoice(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            fontFamily: 'Vazirmatn, sans-serif',
          },
          component: motion.div,
          initial: { opacity: 0, scale: 0.92, y: 16 },
          animate: { opacity: 1, scale: 1, y: 0 },
          exit:    { opacity: 0, scale: 0.92, y: 8 },
          transition: { duration: 0.2, ease: 'easeOut' },
        } as any}
      >
        <DialogContent sx={{ pt: 3.5, pb: 2, px: 3, textAlign: 'center' }}>
          <Box sx={{
            width: 56, height: 56, borderRadius: '50%',
            bgcolor: '#FEF3C7',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            mx: 'auto', mb: 2.5,
            border: '3px solid #FDE68A',
          }}>
            <AlertTriangle size={26} color="#D97706" strokeWidth={2} />
          </Box>
          <Typography sx={{
            fontWeight: 700,
            fontSize: '1rem',
            color: '#111827',
            fontFamily: 'Vazirmatn, sans-serif',
            lineHeight: 1.6,
            direction: 'rtl',
          }}>
            {title}
          </Typography>
          {state.message && (
            <Typography sx={{
              mt: 1, fontSize: 13, color: '#6B7280',
              fontFamily: 'Vazirmatn, sans-serif',
              direction: 'rtl',
            }}>
              {state.message}
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3, pt: 0.5, gap: 1.5, justifyContent: 'center', flexDirection: 'row-reverse' }}>
          <Button
            variant="outlined"
            onClick={() => handleChoice(false)}
            sx={{
              flex: 1,
              borderRadius: 2,
              fontFamily: 'Vazirmatn, sans-serif',
              fontWeight: 600,
              fontSize: 13,
              color: '#374151',
              borderColor: '#D1D5DB',
              '&:hover': { bgcolor: '#F9FAFB', borderColor: '#9CA3AF' },
              direction: 'rtl',
            }}
          >
            {cancelLabel}
          </Button>
          <Button
            variant="contained"
            onClick={() => handleChoice(true)}
            sx={{
              flex: 1,
              borderRadius: 2,
              fontFamily: 'Vazirmatn, sans-serif',
              fontWeight: 700,
              fontSize: 13,
              bgcolor: '#EF4444',
              boxShadow: 'none',
              '&:hover': { bgcolor: '#DC2626', boxShadow: 'none' },
              direction: 'rtl',
            }}
          >
            {confirmLabel}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx.confirm;
}
