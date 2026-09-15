import React, { useEffect } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';

interface QRScannerProps {
  onScan: (decodedText: string) => void;
  elementId?: string;
  className?: string;
  continuous?: boolean;
}

export default function QRScanner({ onScan, elementId = "qr-reader", className = "", continuous = false }: QRScannerProps) {
  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      elementId,
      { fps: 10, qrbox: { width: 250, height: 250 } },
      false
    );

    scanner.render(
      (decodedText) => {
        if (!continuous) {
          scanner.clear(); // Stop scanning after successful read if not continuous
        }
        onScan(decodedText);
      },
      (error) => { /* ignore generic scan errors that happen constantly on bad frames */ }
    );

    return () => {
      scanner.clear().catch(console.error);
    };
  }, [onScan, elementId]);

  return <div id={elementId} className={`w-full max-w-sm mx-auto overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 ${className}`} />;
}
