import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getPositionWithFallback } from '../utils/getPosition';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Autocomplete, CircularProgress
} from '@mui/material';
import {
  Car, Plus, Search, X, CheckCircle2, KeyRound, Wrench,
  CornerDownLeft, Receipt, RefreshCw, Sun, Moon, Gauge,
  User, ShieldAlert, Sparkles, AlertCircle, History,
  Calendar, ChevronLeft, ChevronRight, QrCode, ScanLine, MapPin, Bus
} from 'lucide-react';
import { vehiclesApi, Vehicle } from '../services/vehiclesApi';
import { employeesApi, schoolTransportApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import VehicleDetailsModal from '../components/VehicleDetailsModal';
import { toast } from 'sonner';
import { Html5QrcodeScanner } from 'html5-qrcode';
import QRCode from 'qrcode';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const customCarIcon = L.divIcon({
  html: renderToStaticMarkup(<Car size={24} color="black" />),
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

function MapBoundsFit({ locations }: { locations: Vehicle[] }) {
  const map = useMap();
  useEffect(() => {
    const validLocs = locations.filter(l => l.currentLatitude && l.currentLongitude);
    if (validLocs.length > 0) {
      const bounds = L.latLngBounds(validLocs.map(l => [l.currentLatitude!, l.currentLongitude!]));
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [locations, map]);
  return null;
}

export default function FleetManagement() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const schoolTransportEnabled = !user?.enabledFeatures || user.enabledFeatures.includes('school-transport');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [schoolRoutes, setSchoolRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<any[]>([]);

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OUT_OF_SERVICE'>('ALL');
  const [monthFilter, setMonthFilter] = useState(''); // 'YYYY-MM' or ''

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Dialog states
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

  // Vehicle Details Modal state
  const [detailsVehicleId, setDetailsVehicleId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsRefreshKey, setDetailsRefreshKey] = useState(0);

  // QR Scanner State
  const [scannerOpen, setScannerOpen] = useState(false);

  // Live Map & Tracking State
  const [showLiveMap, setShowLiveMap] = useState(false);
  const [liveLocations, setLiveLocations] = useState<Vehicle[]>([]);
  const [activeDrivingVehicleId, setActiveDrivingVehicleId] = useState<string | null>(
    localStorage.getItem('activeDrivingVehicleId')
  );

  // Forms
  const [newVehicle, setNewVehicle] = useState({ plateNumber: '', model: '', year: '' });
  const [assignForm, setAssignForm] = useState({ employeeId: '', shiftType: 'DAY', startMileage: '' });
  const [returnForm, setReturnForm] = useState({ endMileage: '' });
  const [expenseForm, setExpenseForm] = useState({
    expenseType: 'FUEL',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: ''
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [vData, eData, rData] = await Promise.all([
        vehiclesApi.getAll(),
        employeesApi.getAll(),
        schoolTransportEnabled ? schoolTransportApi.getRoutes().catch(() => []) : Promise.resolve([]),
      ]);
      setVehicles(vData);
      setEmployees(eData);
      setSchoolRoutes(Array.isArray(rData) ? rData : []);
    } catch (error) {
      toast.error('هەڵەیەک ڕوویدا لە هێنانی زانیارییەکانی ئۆتۆمبێلەکان');
    } finally {
      setLoading(false);
    }
  };

  const handleAddVehicle = async () => {
    if (!newVehicle.plateNumber.trim() || !newVehicle.model.trim()) {
      toast.error('تکایە ژمارەی تابلۆ و مۆدێل پڕبکەرەوە');
      return;
    }
    try {
      await vehiclesApi.create({
        plateNumber: newVehicle.plateNumber.trim(),
        model: newVehicle.model.trim(),
        year: newVehicle.year ? parseInt(newVehicle.year, 10) : undefined
      });
      toast.success('ئۆتۆمبێل بە سەرکەوتوویی زیادکرا');
      setAddDialogOpen(false);
      setNewVehicle({ plateNumber: '', model: '', year: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'زیادکردنی ئۆتۆمبێل سەرکەوتوو نەبوو');
    }
  };

  const handleAssign = async () => {
    if (!selectedVehicle) return;
    if (!assignForm.employeeId) {
      toast.error('تکایە کارمەندێک دیاریبکە');
      return;
    }
    try {
      await vehiclesApi.assign({
        vehicleId: selectedVehicle.id,
        employeeId: assignForm.employeeId,
        shiftType: assignForm.shiftType,
        startMileage: parseInt(assignForm.startMileage || '0', 10)
      });
      localStorage.setItem('activeDrivingVehicleId', selectedVehicle.id);
      setActiveDrivingVehicleId(selectedVehicle.id);
      toast.success('ئۆتۆمبێلەکە بە سەرکەوتوویی تەسلیم کرا');
      setAssignDialogOpen(false);
      setAssignForm({ employeeId: '', shiftType: 'DAY', startMileage: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'تەسلیمکردن سەرکەوتوو نەبوو');
    }
  };

  const handleReturn = async () => {
    if (!selectedVehicle) return;
    const assignmentId = selectedVehicle.assignments?.[0]?.id;
    if (!assignmentId) return;
    try {
      await vehiclesApi.returnVehicle({
        assignmentId,
        endMileage: parseInt(returnForm.endMileage || '0', 10)
      });
      if (localStorage.getItem('activeDrivingVehicleId') === selectedVehicle.id) {
        localStorage.removeItem('activeDrivingVehicleId');
        setActiveDrivingVehicleId(null);
      }
      toast.success('ئۆتۆمبێلەکە وەرگیرایەوە');
      setReturnDialogOpen(false);
      setReturnForm({ endMileage: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'وەرگرتنەوە سەرکەوتوو نەبوو');
    }
  };

  const handleExpense = async () => {
    if (!selectedVehicle) return;
    if (!expenseForm.amount) {
      toast.error('تکایە بڕی پارە دیاریبکە');
      return;
    }
    try {
      await vehiclesApi.addExpense({
        vehicleId: selectedVehicle.id,
        expenseType: expenseForm.expenseType,
        amount: parseFloat(expenseForm.amount),
        date: expenseForm.date,
        description: expenseForm.description
      });
      toast.success('خەرجی بە سەرکەوتوویی تۆمارکرا');
      setExpenseDialogOpen(false);
      setDetailsRefreshKey(k => k + 1);
      setExpenseForm({
        expenseType: 'FUEL',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        description: ''
      });
    } catch (error: any) {
      toast.error(error.message || 'تۆمارکردنی خەرجی سەرکەوتوو نەبوو');
    }
  };

  // KPI Calculations
  const totalCount = vehicles.length;
  const availableCount = vehicles.filter(v => v.status === 'AVAILABLE').length;
  const inUseCount = vehicles.filter(v => v.status === 'IN_USE').length;
  const maintenanceCount = vehicles.filter(v => v.status === 'MAINTENANCE' || v.status === 'OUT_OF_SERVICE').length;

  // Month options derived from assignment checkout dates (last 12 months)
  const monthOptions = useMemo(() => {
    const now = new Date();
    const opts: { value: string; label: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('ku', { year: 'numeric', month: 'long' });
      opts.push({ value, label });
    }
    return opts;
  }, []);

  // Filtered list (status + search + month)
  const filteredVehicles = useMemo(() => {
    return vehicles.filter(v => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const currentAssign = v.assignments?.[0];
        const empName = currentAssign ? `${currentAssign.employee?.firstName || ''} ${currentAssign.employee?.lastName || ''}`.toLowerCase() : '';
        const matchPlate = (v.plateNumber || '').toLowerCase().includes(q);
        const matchModel = (v.model || '').toLowerCase().includes(q);
        const matchYear = v.year ? String(v.year).includes(q) : false;
        const matchEmp = empName.includes(q);
        if (!matchPlate && !matchModel && !matchYear && !matchEmp) return false;
      }

      if (monthFilter) {
        const [yr, mo] = monthFilter.split('-').map(Number);
        const assign = v.assignments?.[0];
        if (assign?.checkOutTime) {
          const d = new Date(assign.checkOutTime);
          if (d.getFullYear() !== yr || d.getMonth() + 1 !== mo) return false;
        } else {
          return false;
        }
      }

      return true;
    });
  }, [vehicles, search, statusFilter, monthFilter]);

  // Reset page when filters change
  const totalFiltered = filteredVehicles.length;

  // Live Tracking Background Hook (Driver)
  useEffect(() => {
    if (!activeDrivingVehicleId) return;

    let isMounted = true;
    const updateLoc = async () => {
      try {
        const pos = await getPositionWithFallback();
        if (!isMounted) return;
        await vehiclesApi.updateLocation(activeDrivingVehicleId, pos.latitude, pos.longitude);
      } catch (err) {
        console.warn('Geolocation Error:', err);
      }
    };

    updateLoc(); // initial
    const interval = setInterval(updateLoc, 30000); // 30s
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [activeDrivingVehicleId]);

  // Live Map Fetching (Admin)
  useEffect(() => {
    if (!showLiveMap) return;
    const fetchLocations = async () => {
      try {
        const data = await vehiclesApi.getActiveLocations();
        setLiveLocations(data);
      } catch (e) {
        console.error('Failed to fetch live locations', e);
      }
    };
    fetchLocations();
    const interval = setInterval(fetchLocations, 15000); // 15s map refresh
    return () => clearInterval(interval);
  }, [showLiveMap]);

  useEffect(() => {
    let scanner: Html5QrcodeScanner | null = null;
    let timer: any = null;

    if (scannerOpen) {
      const initScanner = () => {
        const qrElement = document.getElementById("qr-reader");
        if (!qrElement) {
          return;
        }

        try {
          scanner = new Html5QrcodeScanner(
            "qr-reader",
            { fps: 10, qrbox: { width: 250, height: 250 } },
            false
          );
          scanner.render(
            async (decodedText) => {
              scanner?.clear();
              setScannerOpen(false);
              try {
                const vehicle = await vehiclesApi.scanVehicle(decodedText);
                setSelectedVehicle(vehicle);
                if (vehicle.status === 'AVAILABLE') {
                  setAssignDialogOpen(true);
                } else if (vehicle.status === 'IN_USE') {
                  setReturnDialogOpen(true);
                } else {
                  toast.error(`ئۆتۆمبێل لە دۆخی ${vehicle.status} دایە`);
                }
              } catch (e: any) {
                toast.error('کۆدی نەناسراو یان کێشە لە هێنان');
              }
            },
            (err) => {}
          );
        } catch (err) {
          console.error("Failed to initialize Html5QrcodeScanner:", err);
        }
      };

      if (document.getElementById("qr-reader")) {
        initScanner();
      } else {
        timer = setTimeout(initScanner, 100);
      }
    }

    return () => {
      if (timer) clearTimeout(timer);
      scanner?.clear().catch(e => console.error(e));
    };
  }, [scannerOpen]);

  const printQrCode = async (vehicle: Vehicle) => {
    if (!vehicle.qrToken) {
      toast.error('هیچ کۆدێک نییە بۆ ئەم ئۆتۆمبێلە');
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(vehicle.qrToken, { width: 400, margin: 2 });
      const printWindow = window.open('', '_blank');
      printWindow?.document.write(`
        <html dir="rtl">
          <head>
            <title>کۆدی QR - ${vehicle.plateNumber}</title>
            <style>
               body { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; font-family: sans-serif; }
               img { width: 300px; height: 300px; }
               h1 { font-size: 24px; margin-bottom: 8px; }
               h2 { font-size: 18px; color: #666; margin-top: 0; }
            </style>
          </head>
          <body>
            <h1>ئۆتۆمبێل: ${vehicle.plateNumber}</h1>
            <h2>مۆدێل: ${vehicle.model} ${vehicle.year || ''}</h2>
            <img src="${dataUrl}" />
            <script>
              window.onload = () => { window.print(); window.setTimeout(() => window.close(), 500); }
            </script>
          </body>
        </html>
      `);
      printWindow?.document.close();
    } catch (err) {
      toast.error('هەڵە لە دروستکردنی کۆدی QR');
    }
  };
  const schoolRoutesByVehicle = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of schoolRoutes) {
      if (!r?.vehicleId) continue;
      const list = map.get(r.vehicleId) ?? [];
      list.push(r);
      map.set(r.vehicleId, list);
    }
    return map;
  }, [schoolRoutes]);

  const totalPages = Math.max(1, Math.ceil(totalFiltered / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * ITEMS_PER_PAGE;
  const paginatedVehicles = filteredVehicles.slice(pageStart, pageStart + ITEMS_PER_PAGE);

  // Page number array helper
  const getPageNumbers = () => {
    const pages: (number | '...')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('...');
      for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <div className="w-full font-sans bg-gradient-to-b from-slate-50/60 to-transparent min-h-screen px-4 sm:px-6 lg:px-8 py-8 text-slate-900 dark:text-slate-100" dir="rtl">
      
      {/* ── Top Header Bar ────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-[0_4px_14px_rgba(59,130,246,0.3)]">
              <Car className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                بەڕێوەبردنی ئۆتۆمبێلەکان
              </h1>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Fleet Management &bull; چاودێری، تەسلیمکردن و خەرجی ئۆتۆمبێلەکان
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={fetchData}
            title="نوێکردنەوە"
            disabled={loading}
            className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 hover:text-slate-900 dark:text-slate-100 shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => setShowLiveMap(true)}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700 shadow-sm transition-all cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-emerald-600" />
            <span>نەخشەی ڕاستەوخۆ</span>
          </button>

          <button
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700 shadow-sm transition-all cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            <span>سکانکردنی QR</span>
          </button>

          <button
            onClick={() => setAddDialogOpen(true)}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>زیادکردنی ئۆتۆمبێل</span>
          </button>
        </div>
      </div>

      {/* ── 4 KPI Summary Cards ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        
        {/* Total Vehicles Card */}
        <div className="rounded-3xl p-6 bg-white dark:bg-gray-800 border border-slate-100 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center">
              <Car className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1 rounded-full">
              GMC FLEET
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">کۆی گشتی ئۆتۆمبێلەکان</p>
          {loading ? (
            <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse w-24 my-1" />
          ) : (
            <h3 className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
              {totalCount}
            </h3>
          )}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-medium">سەرجەم ئۆتۆمبێلە تۆمارکراوەکان</p>
        </div>

        {/* Available Card */}
        <div className="rounded-3xl p-6 bg-white dark:bg-gray-800 border border-slate-100 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1 rounded-full">
              {totalCount > 0 ? `${Math.round((availableCount / totalCount) * 100)}%` : '0%'}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">بەردەست بۆ کار</p>
          {loading ? (
            <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse w-24 my-1" />
          ) : (
            <h3 className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
              {availableCount}
            </h3>
          )}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-medium">ئامادەیە بۆ تەسلیمکردن</p>
        </div>

        {/* In-Use Card */}
        <div className="rounded-3xl p-6 bg-white dark:bg-gray-800 border border-slate-100 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/20 flex items-center justify-center">
              <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 px-2.5 py-1 rounded-full">
              {inUseCount > 0 ? 'چالاک' : 'هیچ'}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">لە کاردایە (In-Use)</p>
          {loading ? (
            <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse w-24 my-1" />
          ) : (
            <h3 className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
              {inUseCount}
            </h3>
          )}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-medium">تەسلیمی کارمەندان کراوە</p>
        </div>

        {/* Maintenance Card */}
        <div className="rounded-3xl p-6 bg-white dark:bg-gray-800 border border-slate-100 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center">
              <Wrench className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            </div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-900/30 px-2.5 py-1 rounded-full">
              {maintenanceCount > 0 ? 'پێویست بە چاککردن' : 'تەواو'}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">لە چاککردنەوەدایە</p>
          {loading ? (
            <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse w-24 my-1" />
          ) : (
            <h3 className="text-3xl font-black text-slate-800 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
              {maintenanceCount}
            </h3>
          )}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-medium">چاککردنەوە یان لەکارکەوتوو</p>
        </div>

      </div>

      {/* ── Table Container Card ────────────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_8px_30px_rgba(2,6,23,0.06)] border border-slate-100 dark:border-slate-800 overflow-hidden w-full max-w-full">
        
        {/* Table Top Controls: Title, Count, Search & Filter */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">خشتەی ئۆتۆمبێلەکان</h2>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-full">
                {totalFiltered} لە کۆی {totalCount}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">زانیاری وردی تابلۆ، دۆخی تەسلیمکردن و کردارەکان</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="گەڕان بەپێی تابلۆ، مۆدێل، کارمەند..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full h-11 pr-10 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 focus:bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-medium transition-all"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value as any); setCurrentPage(1); }}
              className="h-11 px-4 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 shadow-xs cursor-pointer"
            >
              <option value="ALL">هەموو دۆخەکان</option>
              <option value="AVAILABLE">بەردەست (Available)</option>
              <option value="IN_USE">لە کاردایە (In-Use)</option>
              <option value="MAINTENANCE">لە چاككردنەوەدایە (Maintenance)</option>
              <option value="OUT_OF_SERVICE">لەکارکەوتوو (Out of Service)</option>
            </select>

            {/* Month Filter */}
            <div className="relative">
              <Calendar className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <select
                value={monthFilter}
                onChange={e => { setMonthFilter(e.target.value); setCurrentPage(1); }}
                className="h-11 pr-9 pl-4 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 shadow-xs cursor-pointer appearance-none"
              >
                <option value="">هەموو مانگەکان</option>
                {monthOptions.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* The Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full text-right border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-700/80">
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">ئۆتۆمبێل و تابلۆ</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">مۆدێل و ساڵ</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">دۆخ</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">تەسلیمکراوە بە</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">شەفت و کات</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">کیلۆمەتر</th>
                <th className="px-6 py-4 text-xs font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider text-center">کردارەکان</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                    <CircularProgress size={28} />
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-2">بارکردنی زانیارییەکان...</p>
                  </td>
                </tr>
              ) : filteredVehicles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-14 text-center">
                    <div className="max-w-xs mx-auto flex flex-col items-center">
                      <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
                        <AlertCircle className="w-7 h-7" />
                      </div>
                      <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">هیچ ئۆتۆمبێلێک نەدۆزرایەوە</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">بەپێی ئەو فلتەر یان وشەی گەڕانەی دانراوە، هیچ تۆمارێک نییە.</p>
                      {(search || statusFilter !== 'ALL' || monthFilter) && (
                        <button
                          onClick={() => { setSearch(''); setStatusFilter('ALL'); setMonthFilter(''); setCurrentPage(1); }}
                          className="h-9 px-4 rounded-xl text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors"
                        >
                          لابردنی فلتەرەکان
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedVehicles.map(v => {
                  const currentAssign = v.assignments?.[0];
                  const emp = currentAssign?.employee;
                  const empName = emp ? `${emp.firstName} ${emp.lastName}` : null;
                  const checkOutDate = currentAssign?.checkOutTime
                    ? new Date(currentAssign.checkOutTime).toLocaleDateString('ku')
                    : null;

                  return (
                    <tr key={v.id} className="hover:bg-slate-50 dark:bg-slate-900/70 transition-colors">
                      
                      {/* Plate Number (Clickable for History & Details) */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() => { setDetailsVehicleId(v.id); setDetailsOpen(true); }}
                            title="کرتە بکە بۆ بینینی مێژووی خەرجی و وردەکارییەکان"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 border border-slate-200 dark:border-slate-700/80 hover:border-blue-300 text-slate-900 dark:text-slate-100 hover:text-blue-700 font-mono font-black text-sm shadow-2xs transition-all cursor-pointer group text-right"
                          >
                            <Car className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 group-hover:text-blue-600 transition-colors" />
                            <span dir="ltr">{v.plateNumber}</span>
                          </button>
                          {schoolTransportEnabled && (schoolRoutesByVehicle.get(v.id)?.length ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => navigate('/school-transport')}
                              title={`هێڵی پاسی مەکتەب: ${schoolRoutesByVehicle.get(v.id)!.map((r: any) => r.name).join('، ')}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200/80 dark:border-amber-700/50 hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              <Bus className="w-3 h-3" />
                              <span>پاسی مەکتەب</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Model & Year */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="font-bold text-slate-800 dark:text-slate-200 text-sm">{v.model}</div>
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {v.year ? `ساڵی ${v.year}` : 'ساڵ دیاری نەکراوە'}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {v.status === 'AVAILABLE' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            بەردەست
                          </span>
                        )}
                        {v.status === 'IN_USE' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80">
                            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                            لە کاردایە
                          </span>
                        )}
                        {v.status === 'MAINTENANCE' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80">
                            <Wrench className="w-3.5 h-3.5 text-rose-600" />
                            لە چاککردنەوەدایە
                          </span>
                        )}
                        {v.status === 'OUT_OF_SERVICE' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            <ShieldAlert className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                            لەکارکەوتوو
                          </span>
                        )}
                      </td>

                      {/* Current Assignment */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {empName ? (
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center">
                              {emp?.firstName?.[0] || <User className="w-3.5 h-3.5" />}
                            </div>
                            <div>
                              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{empName}</div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">{emp?.employeeId || ''}</div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium text-xs">—</span>
                        )}
                      </td>

                      {/* Shift & Time */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {currentAssign ? (
                          <div>
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {currentAssign.shiftType === 'NIGHT' ? (
                                <>
                                  <Moon className="w-3 h-3 text-indigo-500" />
                                  <span>شەفتی شەو</span>
                                </>
                              ) : (
                                <>
                                  <Sun className="w-3 h-3 text-amber-500" />
                                  <span>شەفتی ڕۆژ</span>
                                </>
                              )}
                            </div>
                            {checkOutDate && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{checkOutDate}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium text-xs">—</span>
                        )}
                      </td>

                      {/* Mileage */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {currentAssign?.startMileage ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums font-mono" dir="ltr">
                            <Gauge className="w-3.5 h-3.5 text-slate-400" />
                            <span>{currentAssign.startMileage.toLocaleString()} km</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium text-xs">—</span>
                        )}
                      </td>

                      {/* Actions Column */}
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-2">
                          {/* Assign button */}
                          {v.status === 'AVAILABLE' && (
                            <button
                              onClick={() => { setSelectedVehicle(v); setAssignDialogOpen(true); }}
                              title="تەسلیمکردنی ئۆتۆمبێل بە کارمەند"
                              className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-all shadow-xs cursor-pointer"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                          )}

                          {/* Return button */}
                          {v.status === 'IN_USE' && (
                            <button
                              onClick={() => { setSelectedVehicle(v); setReturnDialogOpen(true); }}
                              title="وەرگرتنەوەی ئۆتۆمبێل"
                              className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 transition-all shadow-xs cursor-pointer"
                            >
                              <CornerDownLeft className="w-4 h-4" />
                            </button>
                          )}

                          {/* Expense button */}
                          <button
                            onClick={() => { setSelectedVehicle(v); setExpenseDialogOpen(true); }}
                            title="تۆمارکردنی خەرجی (بەنزین، چاککردنەوە)"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 border border-slate-200 dark:border-slate-700/80 transition-all shadow-xs cursor-pointer"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>

                          {/* Print QR button */}
                          <button
                            onClick={() => printQrCode(v)}
                            title="پرینتکردنی کۆدی QR"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-500 dark:text-slate-400 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:hover:bg-gray-700 border border-slate-200 dark:border-slate-700/80 transition-all shadow-xs cursor-pointer"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>

                          {/* History / Details button */}
                          <button
                            onClick={() => { setDetailsVehicleId(v.id); setDetailsOpen(true); }}
                            title="مێژووی خەرجی و وردەکارییەکان"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 transition-all shadow-xs cursor-pointer"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination Bar ───────────────────────────────────────────── */}
        {totalFiltered > ITEMS_PER_PAGE && (
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-3">
            {/* Info text */}
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400" dir="rtl">
              نیشاندانی{' '}
              <span className="font-black text-slate-800 dark:text-slate-200" dir="ltr">{pageStart + 1}</span>
              {' '}بۆ{' '}
              <span className="font-black text-slate-800 dark:text-slate-200" dir="ltr">{Math.min(pageStart + ITEMS_PER_PAGE, totalFiltered)}</span>
              {' '}لە{' '}
              <span className="font-black text-slate-800 dark:text-slate-200" dir="ltr">{totalFiltered}</span>
              {' '}تۆمار
            </p>

            {/* Page buttons */}
            <div className="flex items-center gap-1.5" dir="ltr">
              {/* Previous */}
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 hover:text-slate-900 dark:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition-all shadow-sm cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page numbers */}
              {getPageNumbers().map((p, idx) =>
                p === '...' ? (
                  <span key={`dots-${idx}`} className="w-9 h-9 flex items-center justify-center text-xs text-slate-400 font-bold">&hellip;</span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p as number)}
                    className={`w-9 h-9 flex items-center justify-center rounded-xl text-xs font-black transition-all cursor-pointer ${
                      safePage === p
                        ? 'bg-blue-600 text-white shadow-[0_4px_12px_rgba(59,130,246,0.3)]'
                        : 'bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 shadow-sm'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}

              {/* Next */}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 hover:text-slate-900 dark:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition-all shadow-sm cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── Add Vehicle Dialog ────────────────────────────────────────── */}
      <Dialog
        open={addDialogOpen}
        onClose={() => setAddDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: '24px', p: 1 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem', pb: 1 }} dir="rtl">
          زیادکردنی ئۆتۆمبێلی نوێ
        </DialogTitle>
        <DialogContent dir="rtl">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium">زانیارییە سەرەکییەکانی ئۆتۆمبێلەکە تۆماربکە بۆ سیستەمی فلیت.</p>
          <div className="flex flex-col gap-3.5 pt-1">
            <TextField
              label="ژمارەی تابلۆ (Plate Number)"
              placeholder="نموونە: 12345 سلێمانی"
              value={newVehicle.plateNumber}
              onChange={e => setNewVehicle({ ...newVehicle, plateNumber: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
            <TextField
              label="مۆدێل و جۆر (Model)"
              placeholder="نموونە: Toyota Land Cruiser"
              value={newVehicle.model}
              onChange={e => setNewVehicle({ ...newVehicle, model: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
            <TextField
              label="ساڵی دروستکراو (Year - ئارەزوومەندانە)"
              placeholder="نموونە: 2024"
              type="number"
              value={newVehicle.year}
              onChange={e => setNewVehicle({ ...newVehicle, year: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }} dir="rtl">
          <button
            onClick={() => setAddDialogOpen(false)}
            className="h-10 px-4 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 transition-colors"
          >
            هەڵوەشاندنەوە
          </button>
          <button
            onClick={handleAddVehicle}
            className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-all"
          >
            پاشەکەوتکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* ── Assign Vehicle Dialog ─────────────────────────────────────── */}
      <Dialog
        open={assignDialogOpen}
        onClose={() => setAssignDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: '24px', p: 1 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem', pb: 1 }} dir="rtl">
          تەسلیمکردنی ئۆتۆمبێل: <span className="text-blue-600 font-mono" dir="ltr">{selectedVehicle?.plateNumber}</span>
        </DialogTitle>
        <DialogContent dir="rtl">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium">دیاریکردنی ئەو کارمەندەی ئۆتۆمبێلەکەی لەگەڵ ئەم شەفتەدا پێ دەدرێت.</p>
          <div className="flex flex-col gap-3.5 pt-1">
            <Autocomplete
              options={employees}
              getOptionLabel={(e) => `${e.firstName} ${e.lastName} (${e.jobTitle || ''})`}
              value={employees.find(e => e.id === assignForm.employeeId) || null}
              onChange={(_, newValue) => setAssignForm({ ...assignForm, employeeId: newValue ? newValue.id : '' })}
              renderInput={(params) => <TextField {...params} label="کارمەندی وەرگر" size="small" InputProps={{ ...params.InputProps, sx: { borderRadius: '12px' } }} />}
            />
            <TextField
              select
              label="جۆری شەفت"
              value={assignForm.shiftType}
              onChange={e => setAssignForm({ ...assignForm, shiftType: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            >
              <MenuItem value="DAY">شەفتی ڕۆژ (Day Shift)</MenuItem>
              <MenuItem value="NIGHT">شەفتی شەو (Night Shift)</MenuItem>
            </TextField>
            <TextField
              label="کیلۆمەترژمێری سەرەتا (Start Mileage)"
              placeholder="نموونە: 125000"
              type="number"
              value={assignForm.startMileage}
              onChange={e => setAssignForm({ ...assignForm, startMileage: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }} dir="rtl">
          <button
            onClick={() => setAssignDialogOpen(false)}
            className="h-10 px-4 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 transition-colors"
          >
            هەڵوەشاندنەوە
          </button>
          <button
            onClick={handleAssign}
            className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-all"
          >
            تەسلیمکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* ── Return Vehicle Dialog ─────────────────────────────────────── */}
      <Dialog
        open={returnDialogOpen}
        onClose={() => setReturnDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: '24px', p: 1 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem', pb: 1 }} dir="rtl">
          وەرگرتنەوەی ئۆتۆمبێل: <span className="text-amber-600 font-mono" dir="ltr">{selectedVehicle?.plateNumber}</span>
        </DialogTitle>
        <DialogContent dir="rtl">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium">تۆمارکردنی کیلۆمەترژمێر لە کاتی هێنانەوە و تەسلیمکردنەوەی کلیل.</p>
          <div className="flex flex-col gap-3.5 pt-1">
            <TextField
              label="کیلۆمەترژمێری کۆتایی (End Mileage)"
              placeholder="نموونە: 125340"
              type="number"
              value={returnForm.endMileage}
              onChange={e => setReturnForm({ ...returnForm, endMileage: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }} dir="rtl">
          <button
            onClick={() => setReturnDialogOpen(false)}
            className="h-10 px-4 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 transition-colors"
          >
            هەڵوەشاندنەوە
          </button>
          <button
            onClick={handleReturn}
            className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-sm transition-all"
          >
            تەواوکردنی وەرگرتنەوە
          </button>
        </DialogActions>
      </Dialog>

      {/* ── Expense Dialog ────────────────────────────────────────────── */}
      <Dialog
        open={expenseDialogOpen}
        onClose={() => setExpenseDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: '24px', p: 1 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem', pb: 1 }} dir="rtl">
          تۆمارکردنی خەرجی: <span className="text-slate-800 dark:text-slate-200 font-mono" dir="ltr">{selectedVehicle?.plateNumber}</span>
        </DialogTitle>
        <DialogContent dir="rtl">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 font-medium">تۆمارکردنی تێچووی سووتەمەنی، چاککردنەوە یان سزای هاتووچۆ.</p>
          <div className="flex flex-col gap-3.5 pt-1">
            <TextField
              select
              label="جۆری خەرجی"
              value={expenseForm.expenseType}
              onChange={e => setExpenseForm({ ...expenseForm, expenseType: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            >
              <MenuItem value="FUEL">سووتەمەنی (بەنزین / گاز)</MenuItem>
              <MenuItem value="MAINTENANCE">چاککردنەوە و گۆڕینی ڕۆن</MenuItem>
              <MenuItem value="FINE">سزای هاتووچۆ (غەرامە)</MenuItem>
              <MenuItem value="OTHER">خەرجی تر</MenuItem>
            </TextField>
            <TextField
              label="بڕی پارە (IQD)"
              placeholder="نموونە: 35000"
              type="number"
              value={expenseForm.amount}
              onChange={e => setExpenseForm({ ...expenseForm, amount: e.target.value })}
              fullWidth
              size="small"
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
            <TextField
              label="بەروار"
              type="date"
              value={expenseForm.date}
              onChange={e => setExpenseForm({ ...expenseForm, date: e.target.value })}
              fullWidth
              size="small"
              InputLabelProps={{ shrink: true }}
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
            <TextField
              label="تێبینی و ڕوونکردنەوە (ئارەزوومەندانە)"
              placeholder="نموونە: پڕکردنەوەی تانکی بەنزینی نۆرماڵ..."
              multiline
              rows={3}
              value={expenseForm.description}
              onChange={e => setExpenseForm({ ...expenseForm, description: e.target.value })}
              fullWidth
              InputProps={{ sx: { borderRadius: '12px' } }}
            />
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }} dir="rtl">
          <button
            onClick={() => setExpenseDialogOpen(false)}
            className="h-10 px-4 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 transition-colors"
          >
            هەڵوەشاندنەوە
          </button>
          <button
            onClick={handleExpense}
            className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-all"
          >
            پاشەکەوتکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* ── Vehicle Details & Expense History Modal ────────────────── */}
      <VehicleDetailsModal
        key={detailsRefreshKey}
        open={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
          setDetailsVehicleId(null);
        }}
        vehicleId={detailsVehicleId}
        onOpenExpenseModal={(veh) => {
          setSelectedVehicle(veh);
          setExpenseDialogOpen(true);
        }}
      />
      {/* ── QR Scanner Modal ────────────────────────────────────────────── */}
      <Dialog open={scannerOpen} onClose={() => setScannerOpen(false)} maxWidth="sm" fullWidth PaperProps={{ className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto rounded-3xl" }}>
        <DialogTitle className="font-bold text-slate-800 dark:text-slate-200 text-right font-sans" dir="rtl">سکانکردنی کۆدی ئۆتۆمبێل</DialogTitle>
        <DialogContent dir="rtl">
          <div id="qr-reader" className="w-full h-auto min-h-[300px] bg-slate-50 dark:bg-slate-900 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"></div>
          <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-4">کامێرای مۆبایلەکەت ئاراستەی کۆدی QR بکە</p>
        </DialogContent>
        <DialogActions dir="rtl" className="px-6 pb-6">
          <button
            onClick={() => setScannerOpen(false)}
            className="px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* ── Live Map Modal ────────────────────────────────────────────── */}
      <Dialog open={showLiveMap} onClose={() => setShowLiveMap(false)} maxWidth="lg" fullWidth PaperProps={{ className: "w-[95%] md:w-full max-h-[95vh] overflow-y-auto rounded-3xl" }}>
        <DialogTitle className="font-bold text-slate-800 dark:text-slate-200 text-right font-sans flex items-center justify-between" dir="rtl">
          <span>نەخشەی ڕاستەوخۆی ئۆتۆمبێلەکان</span>
          <button onClick={() => setShowLiveMap(false)} className="text-slate-400 hover:text-slate-600 dark:text-slate-400 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </DialogTitle>
        <DialogContent dir="rtl" className="p-0 overflow-hidden">
          <div className="w-full h-[50vh] md:h-[75vh] min-h-[400px] max-h-[800px] bg-slate-100 dark:bg-slate-800">
            {showLiveMap && (
              <MapContainer center={[35.5558, 45.4351]} zoom={13} style={{ height: '100%', width: '100%', zIndex: 10 }}>
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                />
                <MapBoundsFit locations={liveLocations} />
                {liveLocations.map(loc => {
                  if (loc.currentLatitude && loc.currentLongitude) {
                    const assign = loc.assignments?.[0];
                    const driverName = assign ? `${assign.employee?.firstName} ${assign.employee?.lastName}` : 'نەزانراو';
                    const lastUpdate = loc.lastLocationUpdate ? new Date(loc.lastLocationUpdate).toLocaleTimeString('ku-IQ') : 'نەزانراو';
                    return (
                      <Marker key={loc.id} position={[loc.currentLatitude, loc.currentLongitude]} icon={customCarIcon}>
                        <Popup>
                          <div className="text-right font-sans" dir="rtl">
                            <div className="font-bold text-sm text-slate-800 dark:text-slate-200 mb-1">{loc.plateNumber}</div>
                            <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">{loc.model}</div>
                            <div className="text-xs font-medium text-blue-600 mb-1">شۆفێر: {driverName}</div>
                            <div className="text-[10px] text-slate-400">دواین نوێبوونەوە: {lastUpdate}</div>
                          </div>
                        </Popup>
                      </Marker>
                    );
                  }
                  return null;
                })}
              </MapContainer>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
