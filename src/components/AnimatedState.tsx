import { Box, Typography } from '@mui/material';

interface AnimatedStateProps {
  imageSrc: string;
  title: string;
  description?: string;
  subtitle?: string | React.ReactNode;
  animationType?: 'float' | 'bounce' | 'pulse';
  imageSize?: number;
  action?: React.ReactNode;
  py?: number;
}

const animClass: Record<string, string> = {
  float:  'animate-float',
  bounce: 'animate-gentle-bounce',
  pulse:  'animate-pulse-glow',
};

export default function AnimatedState({
  imageSrc,
  title,
  description,
  subtitle,
  animationType = 'float',
  imageSize = 192,
  action,
  py = 8,
}: AnimatedStateProps) {
  return (
    <Box sx={{
      textAlign: 'center',
      py,
      px: 3,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
    }}>
      <Box
        className={animClass[animationType]}
        sx={{
          mb: 3.5,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          filter: 'drop-shadow(0 8px 24px rgba(15,23,42,0.14))',
        }}
      >
        <img
          src={imageSrc}
          alt={title}
          width={imageSize}
          height={imageSize}
          style={{
            objectFit: 'contain',
            display: 'block',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
          draggable={false}
        />
      </Box>

      <Typography sx={{
        fontWeight: 800,
        fontSize: '1.1rem',
        letterSpacing: '-0.02em',
        color: 'text.primary',
        mb: description ? 0.75 : 0,
      }}>
        {title}
      </Typography>

      {(description || subtitle) && (
        <Typography sx={{
          fontSize: '0.85rem',
          color: 'text.secondary',
          lineHeight: 1.75,
          maxWidth: 300,
          mx: 'auto',
          mb: action ? 2.5 : 0,
        }}>
          {description || subtitle}
        </Typography>
      )}

      {action}
    </Box>
  );
}
