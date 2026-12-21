import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Box,
  Typography,
  Tabs,
  Tab,
  Card,
  CardContent,
  Button,
  Chip,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  IconButton,
  Tooltip,
  Checkbox,
  FormControlLabel,
  Divider,
} from '@mui/material';
import {
  Bus,
  MapPin,
  History,
  Award,
  Users,
  Plus,
  Play,
  Square,
  Navigation,
  Trash2,
  Eye,
  RefreshCw,
  CheckCircle2,
  Clock,
  Route as RouteIcon,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { schoolTransportApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { getPositionWithFallback } from '../utils/getPosition';
import { toast } from '../lib/toast';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const busMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#f59e0b', color: '#fff', borderRadius: '50%', padding: 6, border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.35)' }}>
      <Bus size={18} />
    </div>,
  ),
  className: '',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const stopMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#4f46e5', color: '#fff', borderRadius: '50%', padding: 4, border: '2px solid #fff', boxShadow: '0 2px 6px rgba(0,0,0,0.3)' }}>
      <MapPin size={14} />
    </div>,
  ),
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function LiveMapBounds({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    }
  }, [points, map]);
  return null;
}

function fmtBaghdad(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export default function SchoolTransport() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canManage =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.HR_MANAGER ||
    user?.isTenantAdmin ||
    user?.isPlatformAdmin;

  const [tab, setTab] = useState(0);

  // Live map modal state (ONLY opened for buses with an ACTIVE trip)
  const [liveMapBusId, setLiveMapBusId] = useState<string | null>(null);

  // Start trip modal
  const [startTripBus, setStartTripBus] = useState<any | null>(null);
  const [startTripRouteId, setStartTripRouteId] = useState('');
  const [startTripNotes, setStartTripNotes] = useState('');

  // Boarding modal
  const [boardingTrip, setBoardingTrip] = useState<any | null>(null);
  const [boardingStudentId, setBoardingStudentId] = useState('');
  const [boardingEventType, setBoardingEventType] = useState<'BOARDED' | 'DROPPED'>('BOARDED');

  // Route & stop modals
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [routeForm, setRouteForm] = useState({
    name: '',
    code: '',
    vehicleId: '',
    driverEmployeeId: '',
    driverName: '',
    driverPhone: '',
  });
  const [stopRoute, setStopRoute] = useState<any | null>(null);
  const [stopForm, setStopForm] = useState({
    name: '',
    latitude: '34.6289',
    longitude: '45.3219',
    orderIndex: '1',
    scheduledTime: '07:30',
  });

  // Student modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [studentFilterRouteId, setStudentFilterRouteId] = useState('');
  const [studentForm, setStudentForm] = useState({
    routeId: '',
    stopId: '',
    studentName: '',
    guardianName: '',
    guardianPhone: '',
  });

  // History filters & detail drawer
  const [histFilter, setHistFilter] = useState({
    routeId: '',
    vehicleId: '',
    driverEmployeeId: '',
    from: '',
    to: '',
  });
  const [selectedHistoryTrip, setSelectedHistoryTrip] = useState<any | null>(null);

  // Reward form
  const [rewardForm, setRewardForm] = useState({
    driverEmployeeId: '',
    driverName: '',
    tripId: '',
    amount: '',
    reason: '',
    syncToPayrollBonus: true,
  });

  // ── Queries ────────────────────────────────────────────────────────────────
  const busesQuery = useQuery({
    queryKey: ['st-buses'],
    queryFn: () => schoolTransportApi.getBuses(),
    refetchInterval: liveMapBusId ? 10_000 : 20_000,
  });

  const routesQuery = useQuery({
    queryKey: ['st-routes'],
    queryFn: () => schoolTransportApi.getRoutes(),
  });

  const driversQuery = useQuery({
    queryKey: ['st-drivers'],
    queryFn: () => schoolTransportApi.getDrivers(),
  });

  const studentsQuery = useQuery({
    queryKey: ['st-students', studentFilterRouteId],
    queryFn: () => schoolTransportApi.getStudents(studentFilterRouteId || undefined),
  });

  const historyQuery = useQuery({
    queryKey: ['st-history', histFilter],
    queryFn: () => schoolTransportApi.getHistory(histFilter),
    enabled: tab === 1 || tab === 2,
  });

  const rewardsQuery = useQuery({
    queryKey: ['st-rewards'],
    queryFn: () => schoolTransportApi.getRewards(),
    enabled: tab === 2,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['st-buses'] });
    queryClient.invalidateQueries({ queryKey: ['st-routes'] });
    queryClient.invalidateQueries({ queryKey: ['st-history'] });
    queryClient.invalidateQueries({ queryKey: ['st-students'] });
    queryClient.invalidateQueries({ queryKey: ['st-rewards'] });
  };

  // ── Mutations ──────────────────────────────────────────────────────────────
  const startTripMut = useMutation({
    mutationFn: async () => {
      if (!startTripBus) return;
      let startLat: number | undefined;
      let startLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        startLat = pos.coords.latitude;
        startLng = pos.coords.longitude;
      } catch {
        // Fallback optional when GPS unavailable on desktop
      }
      return schoolTransportApi.startTrip({
        vehicleId: startTripBus.id,
        routeId: startTripRouteId || null,
        startLat,
        startLng,
        notes: startTripNotes || undefined,
      });
    },
    onSuccess: () => {
      toast.success('گەشت دەستی پێکرد');
      setStartTripBus(null);
      setStartTripRouteId('');
      setStartTripNotes('');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'دەستپێکردنی گەشت سەرکەوتوو نەبوو'),
  });

  const endTripMut = useMutation({
    mutationFn: async (tripId: string) => {
      let endLat: number | undefined;
      let endLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        endLat = pos.coords.latitude;
        endLng = pos.coords.longitude;
      } catch {
        /* desktop optional */
      }
      return schoolTransportApi.endTrip(tripId, { endLat, endLng });
    },
    onSuccess: () => {
      toast.success('گەشت کۆتایی هات و مەودا هەژمارکرا');
      setLiveMapBusId(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'کۆتاییهێنانی گەشت سەرکەوتوو نەبوو'),
  });

  const pingLocationMut = useMutation({
    mutationFn: async (tripId: string) => {
      const pos = await getPositionWithFallback();
      return schoolTransportApi.logLocation(tripId, {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        speed: pos.coords.speed ?? undefined,
      });
    },
    onSuccess: () => {
      toast.success('شوێنی GPS تۆمارکرا');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'ناردنی شوێن سەرکەوتوو نەبوو'),
  });

  const boardingMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.logBoarding(boardingTrip.id, {
        studentId: boardingStudentId,
        eventType: boardingEventType,
      }),
    onSuccess: () => {
      toast.success('تۆمارکرا');
      setBoardingStudentId('');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردن سەرکەوتوو نەبوو'),
  });

  const createRouteMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.createRoute({
        name: routeForm.name,
        code: routeForm.code,
        vehicleId: routeForm.vehicleId || null,
        driverEmployeeId: routeForm.driverEmployeeId || null,
        driverName: routeForm.driverName || null,
        driverPhone: routeForm.driverPhone || null,
      }),
    onSuccess: () => {
      toast.success('هێڵ زیادکرا');
      setRouteModalOpen(false);
      setRouteForm({ name: '', code: '', vehicleId: '', driverEmployeeId: '', driverName: '', driverPhone: '' });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'زیادکردنی هێڵ سەرکەوتوو نەبوو'),
  });

  const deleteRouteMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteRoute(id),
    onSuccess: () => {
      toast.success('هێڵ سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوەی هێڵ سەرکەوتوو نەبوو'),
  });

  const addStopMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.addStop(stopRoute.id, {
        name: stopForm.name,
        latitude: Number(stopForm.latitude),
        longitude: Number(stopForm.longitude),
        orderIndex: Number(stopForm.orderIndex) || 0,
        scheduledTime: stopForm.scheduledTime || undefined,
      }),
    onSuccess: () => {
      toast.success('وێستگە زیادکرا');
      setStopForm({ name: '', latitude: '34.6289', longitude: '45.3219', orderIndex: '1', scheduledTime: '07:30' });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'زیادکردنی وێستگە سەرکەوتوو نەبوو'),
  });

  const deleteStopMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteStop(id),
    onSuccess: () => {
      toast.success('وێستگە سڕایەوە');
      invalidateAll();
    },
  });

  const createStudentMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.createStudent({
        routeId: studentForm.routeId,
        stopId: studentForm.stopId || null,
        studentName: studentForm.studentName,
        guardianName: studentForm.guardianName || undefined,
        guardianPhone: studentForm.guardianPhone || undefined,
      }),
    onSuccess: () => {
      toast.success('خوێندکار زیادکرا');
      setStudentModalOpen(false);
      setStudentForm({ routeId: '', stopId: '', studentName: '', guardianName: '', guardianPhone: '' });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'زیادکردنی خوێندکار سەرکەوتوو نەبوو'),
  });

  const deleteStudentMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteStudent(id),
    onSuccess: () => {
      toast.success('خوێندکار سڕایەوە');
      invalidateAll();
    },
  });

  const awardRewardMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.awardReward({
        driverEmployeeId: rewardForm.driverEmployeeId || null,
        driverName: rewardForm.driverName || undefined,
        tripId: rewardForm.tripId || null,
        amount: Number(rewardForm.amount),
        reason: rewardForm.reason,
        syncToPayrollBonus: rewardForm.syncToPayrollBonus,
      }),
    onSuccess: () => {
      toast.success('خەڵاتی شۆفێر پاشەکەوت کرا');
      setRewardForm({ driverEmployeeId: '', driverName: '', tripId: '', amount: '', reason: '', syncToPayrollBonus: true });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردنی خەڵات سەرکەوتوو نەبوو'),
  });

  const buses = busesQuery.data || [];
  const routes = routesQuery.data || [];
  const drivers = driversQuery.data || [];
  const students = studentsQuery.data || [];
  const historyTrips = historyQuery.data?.trips || [];
  const historySummary = historyQuery.data?.summary || {};
  const rewards = rewardsQuery.data?.rewards || [];
  const driverSummaries = rewardsQuery.data?.driverSummaries || [];

  const liveMapBus = useMemo(
    () => buses.find(b => b.id === liveMapBusId && b.activeTrip?.status === 'ACTIVE') ?? null,
    [buses, liveMapBusId],
  );

  const liveMapPoints = useMemo(() => {
    const pts: Array<[number, number]> = [];
    if (!liveMapBus?.activeTrip) return pts;
    const logs = liveMapBus.activeTrip.locationLogs || [];
    for (const l of logs) {
      pts.push([l.latitude, l.longitude]);
    }
    if (liveMapBus.currentLatitude && liveMapBus.currentLongitude) {
      pts.push([liveMapBus.currentLatitude, liveMapBus.currentLongitude]);
    }
    const stops = liveMapBus.activeTrip.route?.stops || [];
    for (const s of stops) {
      pts.push([s.latitude, s.longitude]);
    }
    return pts;
  }, [liveMapBus]);

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir="rtl">
      {/* Header */}
      <Box sx={{ mb: 3, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, color: '#1e293b' }}>
            <Bus size={32} className="text-amber-500" />
            پاسی مەکتەب
          </Typography>
          <Typography variant="body2" sx={{ color: '#64748b' }}>
            بەڕێوەبردنی گەشتی پاسەکان، نەخشەی ڕاستەوخۆ تەنها لە کاتی ڕۆیشتن، مێژووی ورد و خەڵاتی شۆفێران
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<RefreshCw size={16} />}
            onClick={invalidateAll}
            sx={{ borderRadius: 2, fontWeight: 600 }}
          >
            نوێکردنەوە
          </Button>
          {canManage && (
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={() => setRouteModalOpen(true)}
              sx={{ borderRadius: 2, fontWeight: 700, bgcolor: '#f59e0b', '&:hover': { bgcolor: '#d97706' } }}
            >
              هێڵی نوێ
            </Button>
          )}
        </Box>
      </Box>

      {/* Tabs */}
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 3, borderBottom: '1px solid #e2e8f0' }}
      >
        <Tab icon={<Bus size={16} />} iconPosition="start" label="پاس و هێڵەکان" sx={{ fontWeight: 700 }} />
        <Tab icon={<History size={16} />} iconPosition="start" label="مێژووی ورد" sx={{ fontWeight: 700 }} />
        <Tab icon={<Award size={16} />} iconPosition="start" label="خەڵات و تۆمارەکان" sx={{ fontWeight: 700 }} />
        <Tab icon={<Users size={16} />} iconPosition="start" label="خوێندکاران" sx={{ fontWeight: 700 }} />
      </Tabs>

      {/* ── TAB 0: BUSES & ROUTES ────────────────────────────────────────── */}
      {tab === 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {/* Buses Card */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2.5, color: '#1e293b' }}>
                دۆخی پاسەکان ({buses.length})
              </Typography>

              {busesQuery.isLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}><CircularProgress /></Box>
              ) : buses.length === 0 ? (
                <Typography variant="body2" color="text.secondary" textAlign="center" py={4}>
                  هیچ پاس/ئۆتۆمبێلێک تۆمار نەکراوە.
                </Typography>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-3 px-4 text-start font-bold">پاس / تابلۆ</th>
                        <th className="py-3 px-4 text-start font-bold">هێڵەکان</th>
                        <th className="py-3 px-4 text-start font-bold">دۆخی گەشت</th>
                        <th className="py-3 px-4 text-start font-bold">نەخشەی ڕاستەوخۆ</th>
                        <th className="py-3 px-4 text-start font-bold">کردارەکان</th>
                      </tr>
                    </thead>
                    <tbody>
                      {buses.map((bus) => {
                        const activeTrip = bus.activeTrip;
                        const isOutOnTrip = activeTrip && activeTrip.status === 'ACTIVE';
                        return (
                          <tr key={bus.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <Typography variant="body2" fontWeight={700}>{bus.plateNumber}</Typography>
                              <Typography variant="caption" color="text.secondary">{bus.model}</Typography>
                            </td>
                            <td className="py-3 px-4">
                              {bus.routes?.length > 0 ? (
                                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                                  {bus.routes.map((r: any) => (
                                    <Chip key={r.id} size="small" label={`${r.name} (${r.code})`} />
                                  ))}
                                </Box>
                              ) : (
                                <Typography variant="caption" color="text.disabled">—</Typography>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {isOutOnTrip ? (
                                <Chip
                                  size="small"
                                  label="لە گەشتدایە (Active)"
                                  sx={{ bgcolor: '#ecfdf5', color: '#059669', fontWeight: 700 }}
                                />
                              ) : (
                                <Chip
                                  size="small"
                                  label="لە گەراجە"
                                  sx={{ bgcolor: '#f1f5f9', color: '#64748b', fontWeight: 600 }}
                                />
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {/* Map button ONLY appears when bus has an ACTIVE trip */}
                              {isOutOnTrip ? (
                                <Button
                                  size="small"
                                  variant="contained"
                                  startIcon={<MapPin size={14} />}
                                  onClick={() => setLiveMapBusId(bus.id)}
                                  sx={{ borderRadius: 2, bgcolor: '#2563eb', fontWeight: 700 }}
                                >
                                  کردنەوەی نەخشە
                                </Button>
                              ) : (
                                <Typography variant="caption" color="text.disabled">
                                  لە گەراجە
                                </Typography>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                {!isOutOnTrip ? (
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    color="success"
                                    startIcon={<Play size={14} />}
                                    onClick={() => {
                                      setStartTripBus(bus);
                                      setStartTripRouteId(bus.routes?.[0]?.id || '');
                                    }}
                                    sx={{ borderRadius: 2, fontWeight: 600 }}
                                  >
                                    دەستپێکردنی گەشت
                                  </Button>
                                ) : (
                                  <>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      startIcon={<Navigation size={14} />}
                                      disabled={pingLocationMut.isPending}
                                      onClick={() => pingLocationMut.mutate(activeTrip.id)}
                                      sx={{ borderRadius: 2 }}
                                    >
                                      ناردنی GPS
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      startIcon={<Users size={14} />}
                                      onClick={() => setBoardingTrip(activeTrip)}
                                      sx={{ borderRadius: 2 }}
                                    >
                                      سواربوون
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      color="error"
                                      startIcon={<Square size={14} />}
                                      disabled={endTripMut.isPending}
                                      onClick={() => endTripMut.mutate(activeTrip.id)}
                                      sx={{ borderRadius: 2, fontWeight: 700 }}
                                    >
                                      کۆتایی
                                    </Button>
                                  </>
                                )}
                              </Box>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* School Routes Card */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2.5, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 1 }}>
                <RouteIcon size={20} className="text-indigo-600" />
                هێڵ و وێستگەکان ({routes.length})
              </Typography>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {routes.map((r: any) => (
                  <Box key={r.id} sx={{ p: 2.5, border: '1px solid #e2e8f0', borderRadius: 3, bgcolor: '#fafafa' }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
                      <Box>
                        <Typography variant="subtitle1" fontWeight={700}>
                          {r.name} <Chip size="small" label={r.code} sx={{ ms: 1 }} />
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          پاس: {r.vehicle ? `${r.vehicle.plateNumber} (${r.vehicle.model})` : 'دیاری نەکراوە'} • شۆفێر: {r.driverName || '—'}
                        </Typography>
                      </Box>
                      {canManage && (
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <Button size="small" onClick={() => setStopRoute(r)} startIcon={<Plus size={14} />}>
                            وێستگە
                          </Button>
                          <IconButton size="small" color="error" onClick={() => deleteRouteMut.mutate(r.id)}>
                            <Trash2 size={15} />
                          </IconButton>
                        </Box>
                      )}
                    </Box>
                    <Divider sx={{ my: 1 }} />
                    {r.stops?.length > 0 ? (
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        {r.stops.map((s: any) => (
                          <Box key={s.id} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                            <span>
                              #{s.orderIndex} — <strong>{s.name}</strong> {s.scheduledTime ? `(${s.scheduledTime})` : ''}
                            </span>
                            {canManage && (
                              <IconButton size="small" onClick={() => deleteStopMut.mutate(s.id)}>
                                <Trash2 size={13} />
                              </IconButton>
                            )}
                          </Box>
                        ))}
                      </Box>
                    ) : (
                      <Typography variant="caption" color="text.disabled">هیچ وێستگەیەک زیاد نەکراوە</Typography>
                    )}
                  </Box>
                ))}
              </div>
            </CardContent>
          </Card>
        </Box>
      )}

      {/* ── TAB 1: EXACT HISTORY ─────────────────────────────────────────── */}
      {tab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {/* Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">کۆی گەشتەکان</Typography>
                <Typography variant="h5" fontWeight={800}>{historySummary.totalTrips ?? 0}</Typography>
              </CardContent>
            </Card>
            <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">گەشتە چالاکەکان</Typography>
                <Typography variant="h5" fontWeight={800} color="success.main">{historySummary.activeTrips ?? 0}</Typography>
              </CardContent>
            </Card>
            <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">کۆی مەودا (کم)</Typography>
                <Typography variant="h5" fontWeight={800}>{historySummary.totalDistanceKm ?? 0} km</Typography>
              </CardContent>
            </Card>
            <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">سواربوونی خوێندکار</Typography>
                <Typography variant="h5" fontWeight={800}>{historySummary.totalBoardings ?? 0}</Typography>
              </CardContent>
            </Card>
          </div>

          {/* Filters */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 2.5, display: 'flex', flexWrap: 'wrap', gap: 2 }}>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>هێڵ</InputLabel>
                <Select value={histFilter.routeId} label="هێڵ" onChange={e => setHistFilter(f => ({ ...f, routeId: e.target.value }))}>
                  <MenuItem value="">هەموو</MenuItem>
                  {routes.map((r: any) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>پاس</InputLabel>
                <Select value={histFilter.vehicleId} label="پاس" onChange={e => setHistFilter(f => ({ ...f, vehicleId: e.target.value }))}>
                  <MenuItem value="">هەموو</MenuItem>
                  {buses.map((b: any) => <MenuItem key={b.id} value={b.id}>{b.plateNumber}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>شۆفێر</InputLabel>
                <Select value={histFilter.driverEmployeeId} label="شۆفێر" onChange={e => setHistFilter(f => ({ ...f, driverEmployeeId: e.target.value }))}>
                  <MenuItem value="">هەموو</MenuItem>
                  {drivers.map((d: any) => <MenuItem key={d.id} value={d.id}>{d.firstName} {d.lastName}</MenuItem>)}
                </Select>
              </FormControl>
              <TextField
                type="date"
                size="small"
                label="لە بەرواری"
                InputLabelProps={{ shrink: true }}
                value={histFilter.from}
                onChange={e => setHistFilter(f => ({ ...f, from: e.target.value }))}
              />
              <TextField
                type="date"
                size="small"
                label="تا بەرواری"
                InputLabelProps={{ shrink: true }}
                value={histFilter.to}
                onChange={e => setHistFilter(f => ({ ...f, to: e.target.value }))}
              />
            </CardContent>
          </Card>

          {/* Table */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 3 }}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-3 text-start font-bold">دەستپێک (بەغدا)</th>
                      <th className="py-3 px-3 text-start font-bold">کۆتایی (بەغدا)</th>
                      <th className="py-3 px-3 text-start font-bold">پاس</th>
                      <th className="py-3 px-3 text-start font-bold">هێڵ</th>
                      <th className="py-3 px-3 text-start font-bold">شۆفێر</th>
                      <th className="py-3 px-3 text-start font-bold">ماوە</th>
                      <th className="py-3 px-3 text-start font-bold">مەودا</th>
                      <th className="py-3 px-3 text-start font-bold">خوێندکار / GPS</th>
                      <th className="py-3 px-3 text-start font-bold">وردەکاری</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyTrips.map((t: any) => (
                      <tr key={t.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono text-xs" dir="ltr">{fmtBaghdad(t.startedAt)}</td>
                        <td className="py-2.5 px-3 font-mono text-xs" dir="ltr">{fmtBaghdad(t.endedAt)}</td>
                        <td className="py-2.5 px-3 font-semibold">{t.vehicle?.plateNumber || '—'}</td>
                        <td className="py-2.5 px-3">{t.route?.name || '—'}</td>
                        <td className="py-2.5 px-3">{t.driver ? `${t.driver.firstName} ${t.driver.lastName}` : '—'}</td>
                        <td className="py-2.5 px-3">{t.durationMinutes} خولەک</td>
                        <td className="py-2.5 px-3">{t.distanceKm} km</td>
                        <td className="py-2.5 px-3 text-xs">
                          سوار: {t.boardedCount} / دابەزین: {t.droppedCount} • {t.locationLogs?.length || 0} GPS
                        </td>
                        <td className="py-2.5 px-3">
                          <Tooltip title="بینینی تۆماری جوڵە">
                            <IconButton size="small" onClick={() => setSelectedHistoryTrip(t)}>
                              <Eye size={16} />
                            </IconButton>
                          </Tooltip>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </Box>
      )}

      {/* ── TAB 2: REWARDS & DRIVER RECORDS ──────────────────────────────── */}
      {tab === 2 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {canManage && (
            <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
              <CardContent sx={{ p: 3 }}>
                <Typography variant="h6" fontWeight={700} mb={2}>
                  بەخشینی خەڵات / پاداشت بە شۆفێر
                </Typography>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <FormControl size="small" fullWidth>
                    <InputLabel>شۆفێر</InputLabel>
                    <Select
                      value={rewardForm.driverEmployeeId}
                      label="شۆفێر"
                      onChange={e => {
                        const emp = drivers.find((d: any) => d.id === e.target.value);
                        setRewardForm(f => ({
                          ...f,
                          driverEmployeeId: e.target.value,
                          driverName: emp ? `${emp.firstName} ${emp.lastName}` : f.driverName,
                        }));
                      }}
                    >
                      <MenuItem value="">هەڵبژاردنی دەستی</MenuItem>
                      {drivers.map((d: any) => (
                        <MenuItem key={d.id} value={d.id}>{d.firstName} {d.lastName}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {!rewardForm.driverEmployeeId && (
                    <TextField
                      size="small"
                      label="ناوی شۆفێر"
                      value={rewardForm.driverName}
                      onChange={e => setRewardForm(f => ({ ...f, driverName: e.target.value }))}
                    />
                  )}
                  <TextField
                    size="small"
                    type="number"
                    label="بڕی خەڵات (IQD)"
                    value={rewardForm.amount}
                    onChange={e => setRewardForm(f => ({ ...f, amount: e.target.value }))}
                  />
                  <TextField
                    size="small"
                    label="هۆکار"
                    value={rewardForm.reason}
                    onChange={e => setRewardForm(f => ({ ...f, reason: e.target.value }))}
                  />
                  <FormControl size="small" fullWidth>
                    <InputLabel>گەشتی پەیوەندیدار (ئارەزوومەندانە)</InputLabel>
                    <Select
                      value={rewardForm.tripId}
                      label="گەشتی پەیوەندیدار (ئارەزوومەندانە)"
                      onChange={e => setRewardForm(f => ({ ...f, tripId: e.target.value }))}
                    >
                      <MenuItem value="">بێ گەشت</MenuItem>
                      {historyTrips.slice(0, 30).map((t: any) => (
                        <MenuItem key={t.id} value={t.id}>
                          {t.vehicle?.plateNumber} — {fmtBaghdad(t.startedAt)}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </div>
                <Box sx={{ mt: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={rewardForm.syncToPayrollBonus}
                        onChange={e => setRewardForm(f => ({ ...f, syncToPayrollBonus: e.target.checked }))}
                      />
                    }
                    label="ناردن بۆ لیستی پاداشتی مووچە (Bonus)"
                  />
                  <Button
                    variant="contained"
                    startIcon={<Award size={16} />}
                    disabled={awardRewardMut.isPending}
                    onClick={() => awardRewardMut.mutate()}
                    sx={{ borderRadius: 2, fontWeight: 700 }}
                  >
                    تۆمارکردنی خەڵات
                  </Button>
                </Box>
              </CardContent>
            </Card>
          )}

          {/* Driver Performance Summaries */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" fontWeight={700} mb={2}>پوختەی کارایی شۆفێران</Typography>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-4 text-start font-bold">شۆفێر</th>
                      <th className="py-2.5 px-4 text-start font-bold">گەشتی تەواوبوو</th>
                      <th className="py-2.5 px-4 text-start font-bold">کۆی مەودا (کم)</th>
                      <th className="py-2.5 px-4 text-start font-bold">ژمارەی خەڵات</th>
                      <th className="py-2.5 px-4 text-start font-bold">کۆی خەڵات (IQD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {driverSummaries.map((s: any, i: number) => (
                      <tr key={s.driverEmployeeId || i} className="border-b border-slate-100">
                        <td className="py-2.5 px-4 font-bold">{s.driverName}</td>
                        <td className="py-2.5 px-4">{s.completedTrips}</td>
                        <td className="py-2.5 px-4">{s.totalDistanceKm} km</td>
                        <td className="py-2.5 px-4">{s.rewardCount}</td>
                        <td className="py-2.5 px-4 font-bold text-emerald-600">{Number(s.totalRewardAmount).toLocaleString()} IQD</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Past Rewards Ledger */}
          <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" fontWeight={700} mb={2}>تۆماری خەڵاتە بەخشراوەکان</Typography>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-4 text-start font-bold">بەروار (بەغدا)</th>
                      <th className="py-2.5 px-4 text-start font-bold">شۆفێر</th>
                      <th className="py-2.5 px-4 text-start font-bold">بڕ</th>
                      <th className="py-2.5 px-4 text-start font-bold">هۆکار</th>
                      <th className="py-2.5 px-4 text-start font-bold">لەلایەن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewards.map((r: any) => (
                      <tr key={r.id} className="border-b border-slate-100">
                        <td className="py-2.5 px-4 font-mono text-xs" dir="ltr">{fmtBaghdad(r.awardedAt)}</td>
                        <td className="py-2.5 px-4 font-semibold">{r.driverName}</td>
                        <td className="py-2.5 px-4 font-bold text-emerald-600">{Number(r.amount).toLocaleString()} IQD</td>
                        <td className="py-2.5 px-4">{r.reason}</td>
                        <td className="py-2.5 px-4 text-slate-500">{r.awardedBy || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </Box>
      )}

      {/* ── TAB 3: STUDENTS ──────────────────────────────────────────────── */}
      {tab === 3 && (
        <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, mb: 3 }}>
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>فلتەر بە هێڵ</InputLabel>
                <Select
                  value={studentFilterRouteId}
                  label="فلتەر بە هێڵ"
                  onChange={e => setStudentFilterRouteId(e.target.value)}
                >
                  <MenuItem value="">هەموو هێڵەکان</MenuItem>
                  {routes.map((r: any) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
                </Select>
              </FormControl>
              {canManage && (
                <Button
                  variant="contained"
                  startIcon={<Plus size={16} />}
                  onClick={() => {
                    setStudentForm(f => ({ ...f, routeId: routes[0]?.id || '' }));
                    setStudentModalOpen(true);
                  }}
                  sx={{ borderRadius: 2, fontWeight: 700 }}
                >
                  زیادکردنی خوێندکار
                </Button>
              )}
            </Box>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-start font-bold">ناوی خوێندکار</th>
                    <th className="py-3 px-4 text-start font-bold">هێڵ</th>
                    <th className="py-3 px-4 text-start font-bold">وێستگە</th>
                    <th className="py-3 px-4 text-start font-bold">سەرپەرشتیار / مۆبایل</th>
                    {canManage && <th className="py-3 px-4 text-start font-bold">کردار</th>}
                  </tr>
                </thead>
                <tbody>
                  {students.map((st: any) => (
                    <tr key={st.id} className="border-b border-slate-100">
                      <td className="py-3 px-4 font-bold">{st.studentName}</td>
                      <td className="py-3 px-4">{st.route?.name || '—'}</td>
                      <td className="py-3 px-4">{st.stop?.name || '—'}</td>
                      <td className="py-3 px-4 text-xs">{st.guardianName || '—'} {st.guardianPhone ? `• ${st.guardianPhone}` : ''}</td>
                      {canManage && (
                        <td className="py-3 px-4">
                          <IconButton size="small" color="error" onClick={() => deleteStudentMut.mutate(st.id)}>
                            <Trash2 size={15} />
                          </IconButton>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── LIVE MAP DIALOG (ONLY FOR ACTIVE TRIPS) ──────────────────────── */}
      <Dialog open={Boolean(liveMapBus)} onClose={() => setLiveMapBusId(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>نەخشەی ڕاستەوخۆ — {liveMapBus?.plateNumber} ({liveMapBus?.activeTrip?.route?.name || 'گەشتی چالاک'})</span>
          <Chip size="small" icon={<CheckCircle2 size={13} />} label="چالاک" color="success" />
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0, height: 440 }}>
          {liveMapBus && (
            <MapContainer
              center={liveMapPoints[0] || [34.6289, 45.3219]}
              zoom={14}
              style={{ width: '100%', height: '100%' }}
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <LiveMapBounds points={liveMapPoints} />
              {(liveMapBus.activeTrip?.locationLogs?.length || 0) > 1 && (
                <Polyline
                  positions={liveMapBus.activeTrip.locationLogs.map((l: any) => [l.latitude, l.longitude])}
                  color="#2563eb"
                  weight={4}
                />
              )}
              {liveMapBus.currentLatitude && liveMapBus.currentLongitude && (
                <Marker position={[liveMapBus.currentLatitude, liveMapBus.currentLongitude]} icon={busMapIcon}>
                  <Popup>
                    <strong>{liveMapBus.plateNumber}</strong><br />
                    {fmtBaghdad(liveMapBus.lastLocationUpdate)}
                  </Popup>
                </Marker>
              )}
              {(liveMapBus.activeTrip?.route?.stops || []).map((s: any) => (
                <Marker key={s.id} position={[s.latitude, s.longitude]} icon={stopMapIcon}>
                  <Popup>#{s.orderIndex} {s.name} ({s.scheduledTime || '—'})</Popup>
                </Marker>
              ))}
            </MapContainer>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLiveMapBusId(null)}>داخستن</Button>
        </DialogActions>
      </Dialog>

      {/* ── START TRIP DIALOG ────────────────────────────────────────────── */}
      <Dialog open={Boolean(startTripBus)} onClose={() => setStartTripBus(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>دەستپێکردنی گەشت — {startTripBus?.plateNumber}</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>هێڵ</InputLabel>
            <Select value={startTripRouteId} label="هێڵ" onChange={e => setStartTripRouteId(e.target.value)}>
              <MenuItem value="">بێ هێڵی دیاریکراو</MenuItem>
              {routes.map((r: any) => <MenuItem key={r.id} value={r.id}>{r.name} ({r.code})</MenuItem>)}
            </Select>
          </FormControl>
          <TextField
            size="small"
            label="تێبینی"
            value={startTripNotes}
            onChange={e => setStartTripNotes(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStartTripBus(null)}>پاشگەزبوونەوە</Button>
          <Button variant="contained" color="success" disabled={startTripMut.isPending} onClick={() => startTripMut.mutate()}>
            دەستپێکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── BOARDING DIALOG ──────────────────────────────────────────────── */}
      <Dialog open={Boolean(boardingTrip)} onClose={() => setBoardingTrip(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>تۆماری سواربوون / دابەزین</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>خوێندکار</InputLabel>
            <Select value={boardingStudentId} label="خوێندکار" onChange={e => setBoardingStudentId(e.target.value)}>
              {students.map((s: any) => <MenuItem key={s.id} value={s.id}>{s.studentName}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" fullWidth>
            <InputLabel>جۆر</InputLabel>
            <Select value={boardingEventType} label="جۆر" onChange={e => setBoardingEventType(e.target.value as any)}>
              <MenuItem value="BOARDED">سواربوو (BOARDED)</MenuItem>
              <MenuItem value="DROPPED">دابەزی (DROPPED)</MenuItem>
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBoardingTrip(null)}>داخستن</Button>
          <Button variant="contained" disabled={!boardingStudentId || boardingMut.isPending} onClick={() => boardingMut.mutate()}>
            تۆمارکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── CREATE ROUTE DIALOG ──────────────────────────────────────────── */}
      <Dialog open={routeModalOpen} onClose={() => setRouteModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>زیادکردنی هێڵی نوێ</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <TextField size="small" label="ناوی هێڵ" value={routeForm.name} onChange={e => setRouteForm(f => ({ ...f, name: e.target.value }))} />
          <TextField size="small" label="کۆد (بۆ نموونە: R-01)" value={routeForm.code} onChange={e => setRouteForm(f => ({ ...f, code: e.target.value }))} />
          <FormControl size="small" fullWidth>
            <InputLabel>پاس / ئۆتۆمبێل</InputLabel>
            <Select value={routeForm.vehicleId} label="پاس / ئۆتۆمبێل" onChange={e => setRouteForm(f => ({ ...f, vehicleId: e.target.value }))}>
              <MenuItem value="">—</MenuItem>
              {buses.map((b: any) => <MenuItem key={b.id} value={b.id}>{b.plateNumber} ({b.model})</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" fullWidth>
            <InputLabel>شۆفێر</InputLabel>
            <Select
              value={routeForm.driverEmployeeId}
              label="شۆفێر"
              onChange={e => {
                const d = drivers.find((x: any) => x.id === e.target.value);
                setRouteForm(f => ({
                  ...f,
                  driverEmployeeId: e.target.value,
                  driverName: d ? `${d.firstName} ${d.lastName}` : f.driverName,
                  driverPhone: d?.phone || f.driverPhone,
                }));
              }}
            >
              <MenuItem value="">—</MenuItem>
              {drivers.map((d: any) => <MenuItem key={d.id} value={d.id}>{d.firstName} {d.lastName}</MenuItem>)}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRouteModalOpen(false)}>پاشگەزبوونەوە</Button>
          <Button variant="contained" disabled={createRouteMut.isPending} onClick={() => createRouteMut.mutate()}>پاشەکەوتکردن</Button>
        </DialogActions>
      </Dialog>

      {/* ── ADD STOP DIALOG ──────────────────────────────────────────────── */}
      <Dialog open={Boolean(stopRoute)} onClose={() => setStopRoute(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>زیادکردنی وێستگە — {stopRoute?.name}</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <TextField size="small" label="ناوی وێستگە" value={stopForm.name} onChange={e => setStopForm(f => ({ ...f, name: e.target.value }))} />
          <TextField size="small" label="Latitude" value={stopForm.latitude} onChange={e => setStopForm(f => ({ ...f, latitude: e.target.value }))} />
          <TextField size="small" label="Longitude" value={stopForm.longitude} onChange={e => setStopForm(f => ({ ...f, longitude: e.target.value }))} />
          <TextField size="small" type="number" label="ڕیزبەندی" value={stopForm.orderIndex} onChange={e => setStopForm(f => ({ ...f, orderIndex: e.target.value }))} />
          <TextField size="small" label="کاتی دیاریکراو (بۆ نموونە 07:30)" value={stopForm.scheduledTime} onChange={e => setStopForm(f => ({ ...f, scheduledTime: e.target.value }))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStopRoute(null)}>داخستن</Button>
          <Button variant="contained" disabled={addStopMut.isPending} onClick={() => addStopMut.mutate()}>زیادکردن</Button>
        </DialogActions>
      </Dialog>

      {/* ── ADD STUDENT DIALOG ───────────────────────────────────────────── */}
      <Dialog open={studentModalOpen} onClose={() => setStudentModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>زیادکردنی خوێندکار</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <FormControl size="small" fullWidth>
            <InputLabel>هێڵ</InputLabel>
            <Select value={studentForm.routeId} label="هێڵ" onChange={e => setStudentForm(f => ({ ...f, routeId: e.target.value, stopId: '' }))}>
              {routes.map((r: any) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" fullWidth>
            <InputLabel>وێستگە</InputLabel>
            <Select value={studentForm.stopId} label="وێستگە" onChange={e => setStudentForm(f => ({ ...f, stopId: e.target.value }))}>
              <MenuItem value="">—</MenuItem>
              {(routes.find((r: any) => r.id === studentForm.routeId)?.stops || []).map((s: any) => (
                <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField size="small" label="ناوی خوێندکار" value={studentForm.studentName} onChange={e => setStudentForm(f => ({ ...f, studentName: e.target.value }))} />
          <TextField size="small" label="ناوی سەرپەرشتیار" value={studentForm.guardianName} onChange={e => setStudentForm(f => ({ ...f, guardianName: e.target.value }))} />
          <TextField size="small" label="مۆبایلی سەرپەرشتیار" value={studentForm.guardianPhone} onChange={e => setStudentForm(f => ({ ...f, guardianPhone: e.target.value }))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStudentModalOpen(false)}>پاشگەزبوونەوە</Button>
          <Button variant="contained" disabled={createStudentMut.isPending} onClick={() => createStudentMut.mutate()}>پاشەکەوتکردن</Button>
        </DialogActions>
      </Dialog>

      {/* ── TRIP EXACT HISTORY DETAIL DIALOG ──────────────────────────────── */}
      <Dialog open={Boolean(selectedHistoryTrip)} onClose={() => setSelectedHistoryTrip(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Clock size={18} /> وردەکاری گەشت — {selectedHistoryTrip?.vehicle?.plateNumber}
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {selectedHistoryTrip && (
            <>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                <Typography variant="body2"><strong>دەستپێک:</strong> <span dir="ltr">{fmtBaghdad(selectedHistoryTrip.startedAt)}</span></Typography>
                <Typography variant="body2"><strong>کۆتایی:</strong> <span dir="ltr">{fmtBaghdad(selectedHistoryTrip.endedAt)}</span></Typography>
                <Typography variant="body2"><strong>ماوە:</strong> {selectedHistoryTrip.durationMinutes} خولەک</Typography>
                <Typography variant="body2"><strong>مەودا:</strong> {selectedHistoryTrip.distanceKm} km</Typography>
              </Box>

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  تۆماری خوێندکاران ({selectedHistoryTrip.boardingLogs?.length || 0})
                </Typography>
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b">
                        <th className="py-2 px-3 text-start">کات (بەغدا)</th>
                        <th className="py-2 px-3 text-start">خوێندکار</th>
                        <th className="py-2 px-3 text-start">جۆر</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedHistoryTrip.boardingLogs || []).map((b: any) => (
                        <tr key={b.id} className="border-b">
                          <td className="py-1.5 px-3 font-mono" dir="ltr">{fmtBaghdad(b.recordedAt)}</td>
                          <td className="py-1.5 px-3">{b.student?.studentName || '—'}</td>
                          <td className="py-1.5 px-3">{b.eventType}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Box>

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  تۆماری GPS ({selectedHistoryTrip.locationLogs?.length || 0})
                </Typography>
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b">
                        <th className="py-2 px-3 text-start">کات (بەغدا)</th>
                        <th className="py-2 px-3 text-start">Latitude</th>
                        <th className="py-2 px-3 text-start">Longitude</th>
                        <th className="py-2 px-3 text-start">خێرایی</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedHistoryTrip.locationLogs || []).map((l: any) => (
                        <tr key={l.id} className="border-b">
                          <td className="py-1.5 px-3 font-mono" dir="ltr">{fmtBaghdad(l.recordedAt)}</td>
                          <td className="py-1.5 px-3 font-mono">{l.latitude}</td>
                          <td className="py-1.5 px-3 font-mono">{l.longitude}</td>
                          <td className="py-1.5 px-3">{l.speed ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Box>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedHistoryTrip(null)}>داخستن</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
