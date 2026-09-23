import React, { useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

interface QRScannerProps {
  onScan: (decodedText: string) => void;
  elementId?: string;
  className?: string;
  continuous?: boolean;
}

export default function QRScanner({ onScan, elementId = "qr-reader", className = "", continuous = false }: QRScannerProps) {
  const isInitialized = useRef(false);

  useEffect(() => {
    const qrElement = document.getElementById(elementId);
    if (!qrElement || isInitialized.current) return;

    isInitialized.current = true;
    const scanner = new Html5Qrcode(elementId);
    let isComponentMounted = true;
    let isScanning = false;

    scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      (decodedText) => {
        console.log('Scanned Data:', decodedText);
        const sanitizedText = decodedText.trim();
        
        if (!continuous && isScanning) {
          isScanning = false;
          scanner.stop().catch(console.warn).finally(() => scanner.clear());
        }
        onScan(sanitizedText);
      },
      (error) => { /* ignore generic scan errors that happen constantly on bad frames */ }
    ).then(() => {
      if (isComponentMounted) {
        isScanning = true;
      } else {
        // Component unmounted while camera was starting, stop it immediately
        scanner.stop().catch(console.warn).finally(() => scanner.clear());
      }
    }).catch(err => {
      if (isComponentMounted) {
        console.warn(`Failed to start camera on #${elementId}:`, err);
      }
    });

    return () => {
      isComponentMounted = false;
      isInitialized.current = false;
      
      if (isScanning) {
        isScanning = false;
        try {
          scanner.stop().catch(() => {}).finally(() => scanner.clear());
        } catch (err) {
          try { scanner.clear(); } catch(e) {}
        }
      } else {
        // If it never started successfully, just clear the UI
        try { scanner.clear(); } catch(e) {}
      }
    };
  }, [onScan, elementId, continuous]);

  return <div id={elementId} className={`w-full max-w-sm mx-auto overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 ${className}`} />;
}
