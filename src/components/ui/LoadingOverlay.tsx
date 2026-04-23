import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Box, CircularProgress, Typography } from '@mui/material';
import { loadingStore } from '../../services/loadingStore';

export default function LoadingOverlay() {
  const [visible, setVisible] = useState(loadingStore.get());

  useEffect(() => loadingStore.subscribe(setVisible), []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="loading-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            backgroundColor: 'rgba(15, 23, 42, 0.35)',
          }}
        >
          <motion.div
            key="loading-card"
            initial={{ scale: 0.88, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.88, y: 16, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
          >
            <Box
              sx={{
                background: 'rgba(255,255,255,0.93)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderRadius: '20px',
                px: 6,
                py: 4,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2.5,
                boxShadow: '0 24px 64px rgba(0,0,0,0.18), 0 0 0 1px rgba(255,255,255,0.7)',
                minWidth: 220,
              }}
            >
              {/* Spinner with a subtle glow ring */}
              <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CircularProgress
                  size={52}
                  thickness={2.8}
                  sx={{
                    color: '#6366F1',
                    filter: 'drop-shadow(0 0 8px rgba(99,102,241,0.45))',
                  }}
                />
                {/* Faint track ring */}
                <CircularProgress
                  variant="determinate"
                  value={100}
                  size={52}
                  thickness={2.8}
                  sx={{
                    color: 'rgba(99,102,241,0.12)',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                  }}
                />
              </Box>

              <Typography
                sx={{
                  fontFamily: 'Vazirmatn, sans-serif',
                  fontWeight: 700,
                  fontSize: 15,
                  color: '#1E293B',
                  letterSpacing: 0.3,
                  direction: 'rtl',
                }}
              >
                تکایە چاوەڕوان بن...
              </Typography>

              {/* Animated dots */}
              <Box sx={{ display: 'flex', gap: 0.75 }}>
                {[0, 1, 2].map(i => (
                  <motion.div
                    key={i}
                    animate={{ opacity: [0.25, 1, 0.25], scale: [0.8, 1.1, 0.8] }}
                    transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: 'easeInOut' }}
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor: '#6366F1',
                    }}
                  />
                ))}
              </Box>
            </Box>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
