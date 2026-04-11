import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { RefreshCw } from 'lucide-react';
import { useLocation } from 'react-router-dom';

interface Props {
  children: React.ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  isChunkError: boolean;
}

function isChunkLoadError(error: Error): boolean {
  const msg = error.message?.toLowerCase() || '';
  return (
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('dynamically imported module') ||
    msg.includes('failed to fetch') ||
    msg.includes('importing a module script failed') ||
    error.name === 'ChunkLoadError'
  );
}

export function RouteErrorBoundary({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}

export default class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, isChunkError: false });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] caught:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, isChunkError: false });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '60vh',
          gap: 2,
          p: 3,
          textAlign: 'center',
        }}>
          <RefreshCw size={40} color="#9CA3AF" />
          <Typography sx={{ fontSize: '1rem', fontWeight: 600, color: '#374151' }}>
            {this.state.isChunkError
              ? 'Failed to load page. Please try again.'
              : 'Something went wrong.'}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <Button
              variant="contained"
              onClick={this.state.isChunkError ? this.handleReload : this.handleRetry}
              sx={{
                bgcolor: '#111827',
                color: '#fff',
                textTransform: 'none',
                fontWeight: 600,
                borderRadius: '8px',
                px: 3,
                '&:hover': { bgcolor: '#1F2937' },
              }}
            >
              {this.state.isChunkError ? 'Reload Page' : 'Try Again'}
            </Button>
          </Box>
        </Box>
      );
    }

    return this.props.children;
  }
}
