import React, { useState } from 'react';
import { inventoryApi } from '../services/api';
import { toast } from 'sonner';
import { Plus, Package } from 'lucide-react';

export default function AddMaterial() {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !barcode.trim()) {
      toast.error('تکایە ناو و کۆدی ماددەکە پڕبکەرەوە');
      return;
    }
    setLoading(true);
    try {
      await inventoryApi.addMaterial({ name, barcode, quantity });
      toast.success('ماددەکە بە سەرکەوتوویی زیادکرا');
      setName('');
      setBarcode('');
      setQuantity('0');
    } catch (err: any) {
      toast.error(err.message || 'هەڵە لە زیادکردنی ماددەکە');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8 max-w-lg mx-auto" dir="rtl">
      <div className="bg-white dark:bg-slate-800 rounded-3xl p-8 shadow-sm border border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">زیادکردنی ماددەی نوێ</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">داخڵکردنی زانیاری ماددە بۆ کۆگای گۆڕەپان</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">ناوی ماددە</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-white"
              placeholder="نموونە: بلۆک، چیمەنتۆ..."
            />
          </div>
          
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">بارکۆد</label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-white"
              placeholder="بارکۆد یان ژمارەی ناسنامە"
              dir="ltr"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">بڕی سەرەتایی</label>
            <input
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-white"
              dir="ltr"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold transition-all disabled:opacity-50 mt-6"
          >
            <Plus className="w-5 h-5" />
            {loading ? 'چاوەڕێ بە...' : 'پاشەکەوتکردن'}
          </button>
        </form>
      </div>
    </div>
  );
}
