import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { inventoryApi } from '../services/api';
import { Package, MapPin, Tag, Box, DollarSign, Calendar, ChevronRight, User } from 'lucide-react';
import { format } from 'date-fns';

export default function InventoryItemView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [item, setItem] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchItem = async () => {
      try {
        if (!id) return;
        const data = await inventoryApi.getById(id);
        setItem(data);
      } catch (err: any) {
        console.error(err);
        setError('نەتوانرا زانیارییەکان بهێنرێت یان کاڵاکە بوونی نییە.');
      } finally {
        setLoading(false);
      }
    };
    fetchItem();
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900" dir="rtl">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-900" dir="rtl">
        <Package className="w-16 h-16 text-slate-300 mb-4" />
        <h2 className="text-xl font-bold text-slate-700 dark:text-slate-200 mb-2">هەڵەیەک ڕوویدا</h2>
        <p className="text-slate-500 text-center mb-6">{error}</p>
        <button onClick={() => navigate(-1)} className="px-6 py-2 bg-indigo-600 text-white rounded-xl">گەڕانەوە</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 font-sans" dir="rtl">
      {/* Header */}
      <div className="bg-indigo-600 text-white p-4 sticky top-0 z-10 shadow-md flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
          <ChevronRight size={24} />
        </button>
        <h1 className="font-bold text-lg">زانیاری کاڵا</h1>
      </div>

      <div className="p-4 md:p-6 max-w-lg mx-auto pb-24">
        {/* ID Card */}
        <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-xl overflow-hidden border border-slate-100 dark:border-slate-700 animate-in fade-in slide-in-from-bottom-4">
          <div className="bg-gradient-to-r from-indigo-500 to-purple-600 p-6 flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mb-4 shadow-inner">
              <Package size={40} className="text-white" />
            </div>
            <h2 className="text-2xl font-black text-white mb-1">{item.name}</h2>
            <p className="text-indigo-100 font-mono font-medium text-sm bg-black/20 px-3 py-1 rounded-full" style={{direction: 'ltr'}}>{item.receiptNumber || item.barcode}</p>
          </div>

          <div className="p-6 space-y-5">
            {/* Status & Condition */}
            <div className="flex gap-2 justify-center mb-2">
              <span className={`px-3 py-1 text-xs font-bold rounded-full ${item.isOwned ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'}`}>
                {item.isOwned ? 'مڵک' : 'کرێ'}
              </span>
              <span className={`px-3 py-1 text-xs font-bold rounded-full border ${item.condition === 'NEW' ? 'border-blue-200 text-blue-600 dark:border-blue-800 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20' : 'border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800'}`}>
                {item.condition === 'NEW' ? 'تازە' : 'کۆن'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-700/50">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-2xl">
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                  <Box size={16} />
                  <span className="text-xs font-medium">بڕی بەردەست</span>
                </div>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{item.quantity} عدد</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-2xl">
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                  <DollarSign size={16} />
                  <span className="text-xs font-medium">بەهای یەکە</span>
                </div>
                <p className="text-lg font-bold text-slate-900 dark:text-white" style={{direction: 'ltr'}}>${Number(item.value || 0).toLocaleString()}</p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-900/30 transition-colors">
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <Tag size={16} />
                  </div>
                  <span className="font-medium text-sm">پۆلێن</span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white">{item.category || 'نەزانراو'}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-900/30 transition-colors">
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <MapPin size={16} />
                  </div>
                  <span className="font-medium text-sm">شوێن</span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white">{item.location || 'نەزانراو'}</span>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-900/30 transition-colors">
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <User size={16} />
                  </div>
                  <span className="font-medium text-sm">تۆمارکەر</span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md text-xs">
                  {item.addedBy ? `${item.addedBy.firstName} ${item.addedBy.lastName}` : 'نەناسراو'}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-900/30 transition-colors">
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <Calendar size={16} />
                  </div>
                  <span className="font-medium text-sm">بەرواری تۆمارکردن</span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white text-sm" style={{direction: 'ltr'}}>
                  {format(new Date(item.createdAt), 'yyyy-MM-dd')}
                </span>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
