import React, { useState, useEffect, useRef } from 'react';
import QRScanner from '../components/QRScanner';
import { inventoryApi } from '../services/api';
import { Package, ScanLine, List } from 'lucide-react';
import { toast } from 'sonner';

interface Material {
  id: string;
  name: string;
  barcode: string;
  quantity: number;
}

export default function YardInventory() {
  const [scannedItems, setScannedItems] = useState<Material[]>([]);
  const [processing, setProcessing] = useState(false);
  const lastScanRef = useRef<number>(0);


  const handleScan = async (decodedText: string) => {
    const now = Date.now();
    // Prevent double-scanning the same item instantly (debounce 2 seconds)
    if (now - lastScanRef.current < 2000) return;
    lastScanRef.current = now;

    try {
      setProcessing(true);
      const material = await inventoryApi.scanMaterial(decodedText);
      setScannedItems((prev) => [material, ...prev]);
      toast.success(`دۆزرایەوە: ${material.name}`);
    } catch (err: any) {
      toast.error(`ماددە نەدۆزرایەوە بۆ بارکۆدی: ${decodedText}`);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto min-h-screen" dir="rtl">
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 flex items-center justify-center">
          <ScanLine className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">کۆگای گۆڕەپان</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">سکانکردنی خێرای کەلوپەلەکان</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
          <h2 className="text-lg font-bold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-200">
            <ScanLine className="w-5 h-5 text-blue-500" />
            کامێرای سکانەر
          </h2>
          {/* Note: The QRScanner component inside will automatically restart 
              after a scan if we don't unmount it, but our QRScanner clears itself. 
              Actually, since the user wanted rapid scanning without buttons, 
              we will let it run. However, the current QRScanner calls scanner.clear() on scan. 
              I will pass a prop or just modify QRScanner not to clear on scan if rapid is true.
              Wait, since we created it, we can just edit QRScanner slightly or rely on it.
              I will edit QRScanner to support continuous scanning in a moment. */}
          <div className="relative">
            {processing && (
              <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 flex items-center justify-center z-10">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              </div>
            )}
            <QRScanner onScan={handleScan} continuous={true} />
          </div>
          <p className="text-xs text-center mt-4 text-slate-500">کامێراکە کراوەیە بۆ سکانکردنی خێرا</p>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-700 flex flex-col h-full max-h-[600px]">
          <h2 className="text-lg font-bold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-200">
            <List className="w-5 h-5 text-indigo-500" />
            ماددە سکانکراوەکان ({scannedItems.length})
          </h2>
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {scannedItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400">
                <Package className="w-12 h-12 mb-2 opacity-50" />
                <p>هیچ ماددەیەک سکان نەکراوە</p>
              </div>
            ) : (
              scannedItems.map((item, idx) => (
                <div key={`${item.id}-${idx}`} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700/50">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">{item.name}</h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5" dir="ltr">{item.barcode}</p>
                  </div>
                  <span className="px-2 py-1 rounded bg-indigo-100 text-indigo-700 text-xs font-bold">بڕ: {item.quantity}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
