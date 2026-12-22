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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  alpha,
} from '@mui/material';
import {
  Bus,
  MapPin,
  History,
  Award,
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
  RotateCcw,
  Compass,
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
    <div
      style={{
        background: '#d97706',
        color: '#fff',
        borderRadius: '50%',
        padding: 6,
        border: '2px solid #fff',
        boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      }}
    >
      <Bus size={18} />
    </div>,
  ),
  className: '',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const stopMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#4f46e5',
        color: '#fff',
        borderRadius: '50%',
        padding: 4,
        border: '2px solid #fff',
        boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
      }}
    >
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

function formatDistanceKm(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  const rounded = Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
  return `${rounded} کم`;
}

const cardSurfaceSx = {
  borderRadius: 2.5,
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
};

const tableHeaderCellSx = {
  fontWeight: 700,
  fontSize: '0.78rem',
  color: 'text.secondary',
  py: 1.4,
  px: 2,
  borderBottom: '1px solid',
  borderColor: 'divider',
  whiteSpace: 'nowrap',
};

const tableBodyCellSx = {
  py: 1.4,
  px: 2,
  fontSize: '0.84rem',
  borderBottom: '1px solid',
  borderColor: 'divider',
};

function LivePulseDot({ color = '#ffffff' }: { color?: string }) {
  return (
    <Box
      component="span"
      sx={{
        position: 'relative',
        display: 'inline-flex',
        width: 8,
        height: 8,
        flexShrink: 0,
      }}
    >
      <Box
        component="span"
        sx={{
          position: 'absolute',
          inset: 0,
          borderRadius: '50%',
          bgcolor: color,
          opacity: 0.75,
          animation: 'stLivePing 1.4s cubic-bezier(0, 0, 0.2, 1) infinite',
          '@keyframes stLivePing': {
            '0%': { transform: 'scale(1)', opacity: 0.8 },
            '75%, 100%': { transform: 'scale(2.1)', opacity: 0 },
          },
        }}
      />
      <Box
        component="span"
        sx={{
          position: 'relative',
          display: 'inline-flex',
          borderRadius: '50%',
          width: 8,
          height: 8,
          bgcolor: color,
        }}
      />
    </Box>
  );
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

  // History filters & detail dialog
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

  const hasActiveHistoryFilters = Boolean(
    histFilter.routeId ||
      histFilter.vehicleId ||
      histFilter.driverEmployeeId ||
      histFilter.from ||
      histFilter.to,
  );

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
        startLat = pos.latitude;
        startLng = pos.longitude;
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
        endLat = pos.latitude;
        endLng = pos.longitude;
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
        latitude: pos.latitude,
        longitude: pos.longitude,
      });
    },
    onSuccess: () => {
      toast.success('شوێنی GPS تۆمارکرا');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'ناردنی شوێن سەرکەوتوو نەبوو'),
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
      setRouteForm({
        name: '',
        code: '',
        vehicleId: '',
        driverEmployeeId: '',
        driverName: '',
        driverPhone: '',
      });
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
    onError: (e: any) => toast.error(e?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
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
      setStopForm({
        name: '',
        latitude: '34.6289',
        longitude: '45.3219',
        orderIndex: '1',
        scheduledTime: '07:30',
      });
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
    onError: (e: any) => toast.error(e?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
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
      toast.success('خەڵاتی شۆفێر تۆمارکرا');
      setRewardForm({
        driverEmployeeId: '',
        driverName: '',
        tripId: '',
        amount: '',
        reason: '',
        syncToPayrollBonus: true,
      });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردنی خەڵات سەرکەوتوو نەبوو'),
  });

  const buses = busesQuery.data ?? [];
  const routes = routesQuery.data ?? [];
  const drivers = driversQuery.data ?? [];
  const historyTrips = historyQuery.data?.trips ?? [];
  const historySummary = historyQuery.data?.summary ?? {
    totalTrips: 0,
    activeTrips: 0,
    completedTrips: 0,
    totalDistanceKm: 0,
    totalDurationMinutes: 0,
  };
  const rewardsList = rewardsQuery.data?.rewards ?? [];
  const driverSummaries = rewardsQuery.data?.driverSummaries ?? [];

  const liveBus = useMemo(
    () => buses.find((b: any) => b.id === liveMapBusId && b.activeTrip?.status === 'ACTIVE') ?? null,
    [buses, liveMapBusId],
  );

  // Sync stopRoute when routes refetch
  const currentStopRoute = useMemo(
    () => (stopRoute ? routes.find((r: any) => r.id === stopRoute.id) ?? stopRoute : null),
    [routes, stopRoute],
  );

  const liveMapPoints = useMemo(() => {
    if (!liveBus) return [] as Array<[number, number]>;
    const pts: Array<[number, number]> = [];
    if (liveBus.currentLatitude != null && liveBus.currentLongitude != null) {
      pts.push([liveBus.currentLatitude, liveBus.currentLongitude]);
    }
    for (const log of liveBus.activeTrip?.locationLogs ?? []) {
      pts.push([log.latitude, log.longitude]);
    }
    for (const s of liveBus.activeTrip?.route?.stops ?? []) {
      pts.push([s.latitude, s.longitude]);
    }
    return pts;
  }, [liveBus]);

  const activeBusCount = useMemo(
    () => buses.filter((b: any) => b.activeTrip?.status === 'ACTIVE').length,
    [buses],
  );

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          mb: 2.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 2,
              bgcolor: (theme) => alpha(theme.palette.warning.main, 0.12),
              color: 'warning.dark',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid',
              borderColor: (theme) => alpha(theme.palette.warning.main, 0.25),
            }}
          >
            <Bus size={22} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="h6" fontWeight={700} lineHeight={1.25}>
                بەڕێوەبردنی پاسی مەکتەب
              </Typography>
              {activeBusCount > 0 && (
                <Chip
                  size="small"
                  label={`${activeBusCount} چالاک`}
                  color="success"
                  variant="outlined"
                  sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, borderRadius: 1.5 }}
                />
              )}
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              چاودێری گەشتە چالاکەکان، مێژووی جووڵە و خەڵاتی شۆفێرەکان
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshCw size={15} />}
            onClick={invalidateAll}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            نوێکردنەوە
          </Button>
          {canManage && (
            <Button
              variant="contained"
              size="small"
              startIcon={<Plus size={15} />}
              onClick={() => setRouteModalOpen(true)}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 600,
                boxShadow: 'none',
              }}
            >
              زیادکردنی هێڵ
            </Button>
          )}
        </Box>
      </Box>

      {/* Tabs — Strictly 3 Clean Tabs */}
      <Box
        sx={{
          ...cardSurfaceSx,
          mb: 2.5,
          px: 1,
        }}
      >
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: 46,
            '& .MuiTab-root': {
              minHeight: 46,
              fontWeight: 600,
              fontSize: '0.875rem',
              textTransform: 'none',
              px: 2,
            },
          }}
        >
          <Tab icon={<Bus size={16} />} iconPosition="start" label="پاس و گەشتەکان" />
          <Tab icon={<History size={16} />} iconPosition="start" label="مێژووی ورد" />
          <Tab icon={<Award size={16} />} iconPosition="start" label="خەڵات و تۆمارەکان" />
        </Tabs>
      </Box>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* TAB 0: BUSES & ROUTES                                                   */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {tab === 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {/* Buses & Active Trips Table */}
          <Card elevation={0} sx={cardSurfaceSx}>
            <Box
              sx={{
                px: 2.5,
                py: 1.75,
                borderBottom: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Bus size={18} />
                <Typography variant="subtitle1" fontWeight={700}>
                  دۆخی پاسەکان
                </Typography>
              </Box>
              <Typography variant="caption" color="text.secondary">
                نەخشەی زیندوو تەنها بۆ ئەو پاسانە پیشان دەدرێت کە ئێستا لە گەشتدان
              </Typography>
            </Box>

            {busesQuery.isLoading ? (
              <Box sx={{ py: 5, display: 'flex', justifyContent: 'center' }}>
                <CircularProgress size={26} />
              </Box>
            ) : buses.length === 0 ? (
              <Box sx={{ py: 6, px: 2, textAlign: 'center' }}>
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 2,
                    bgcolor: 'action.hover',
                    color: 'text.secondary',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mb: 1.5,
                  }}
                >
                  <Bus size={24} />
                </Box>
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                  هیچ پاسێک تۆمار نەکراوە
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  تکایە لە بەشی ئۆتۆمبێلەکان پاسەکان تۆمار بکە بۆ دەستپێکردنی گەشت.
                </Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: (theme) => alpha(theme.palette.action.hover, 0.5) }}>
                      <TableCell sx={tableHeaderCellSx}>پاس</TableCell>
                      <TableCell sx={tableHeaderCellSx}>هێڵی تەرخانکراو</TableCell>
                      <TableCell sx={tableHeaderCellSx}>دۆخی ئێستا</TableCell>
                      <TableCell sx={tableHeaderCellSx}>دوا نوێکردنەوە</TableCell>
                      <TableCell sx={tableHeaderCellSx}>
                        کردارەکان
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {buses.map((bus: any, idx: number) => {
                      const activeTrip = bus.activeTrip;
                      const isOutOnTrip = activeTrip?.status === 'ACTIVE';

                      return (
                        <TableRow
                          key={bus.id}
                          hover
                          sx={{
                            bgcolor: idx % 2 === 1 ? (theme) => alpha(theme.palette.action.hover, 0.25) : 'transparent',
                            '&:last-child td': { borderBottom: 0 },
                          }}
                        >
                          <TableCell sx={tableBodyCellSx}>
                            <Typography variant="body2" fontWeight={700}>
                              {bus.plateNumber}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {bus.model}
                            </Typography>
                          </TableCell>

                          <TableCell sx={tableBodyCellSx}>
                            {activeTrip?.route ? (
                              <Chip
                                size="small"
                                label={`${activeTrip.route.name} (${activeTrip.route.code})`}
                                variant="outlined"
                                sx={{ borderRadius: 1.5, fontWeight: 600 }}
                              />
                            ) : bus.routes?.length ? (
                              <Typography variant="body2" color="text.secondary">
                                {bus.routes.map((r: any) => r.name).join('، ')}
                              </Typography>
                            ) : (
                              <Typography variant="body2" color="text.disabled">
                                —
                              </Typography>
                            )}
                          </TableCell>

                          <TableCell sx={tableBodyCellSx}>
                            {isOutOnTrip ? (
                              <Chip
                                size="small"
                                color="success"
                                icon={<LivePulseDot color="#15803d" />}
                                label="لە گەشتدایە"
                                sx={{
                                  borderRadius: 1.5,
                                  fontWeight: 700,
                                  bgcolor: (theme) => alpha(theme.palette.success.main, 0.12),
                                  color: 'success.dark',
                                  border: '1px solid',
                                  borderColor: (theme) => alpha(theme.palette.success.main, 0.3),
                                  '& .MuiChip-icon': { ms: 1, me: -0.25 },
                                }}
                              />
                            ) : (
                              <Chip
                                size="small"
                                label="لە گەراجە"
                                variant="outlined"
                                sx={{
                                  borderRadius: 1.5,
                                  fontWeight: 600,
                                  color: 'text.secondary',
                                  borderColor: 'divider',
                                  bgcolor: 'action.hover',
                                }}
                              />
                            )}
                          </TableCell>

                          <TableCell
                            sx={{
                              ...tableBodyCellSx,
                              color: 'text.secondary',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {isOutOnTrip ? fmtBaghdad(bus.lastLocationUpdate || activeTrip.startedAt) : '—'}
                          </TableCell>

                          <TableCell sx={tableBodyCellSx}>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                              {/* Map button ONLY rendered when bus is out on an ACTIVE trip */}
                              {isOutOnTrip ? (
                                <>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    color="success"
                                    onClick={() => setLiveMapBusId(bus.id)}
                                    sx={{
                                      borderRadius: 2,
                                      textTransform: 'none',
                                      fontWeight: 700,
                                      boxShadow: 'none',
                                      gap: 1,
                                    }}
                                  >
                                    <LivePulseDot color="#ffffff" />
                                    <MapPin size={14} />
                                    <span>کردنەوەی نەخشە</span>
                                  </Button>

                                  <Tooltip title="ناردنی شوێنی ئێستای GPS">
                                    <IconButton
                                      size="small"
                                      color="primary"
                                      onClick={() => pingLocationMut.mutate(activeTrip.id)}
                                      disabled={pingLocationMut.isPending}
                                      sx={{
                                        border: '1px solid',
                                        borderColor: 'divider',
                                        borderRadius: 1.5,
                                      }}
                                    >
                                      <Navigation size={15} />
                                    </IconButton>
                                  </Tooltip>

                                  <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    startIcon={<Square size={13} />}
                                    onClick={() => endTripMut.mutate(activeTrip.id)}
                                    disabled={endTripMut.isPending}
                                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                                  >
                                    کۆتایی گەشت
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="small"
                                  variant="outlined"
                                  color="primary"
                                  startIcon={<Play size={14} />}
                                  onClick={() => {
                                    setStartTripBus(bus);
                                    setStartTripRouteId(bus.routes?.[0]?.id ?? '');
                                  }}
                                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                                >
                                  دەستپێکردنی گەشت
                                </Button>
                              )}
                            </Box>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>

          {/* Routes & Stops Directory */}
          <Card elevation={0} sx={cardSurfaceSx}>
            <Box
              sx={{
                px: 2.5,
                py: 1.75,
                borderBottom: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <RouteIcon size={18} />
              <Typography variant="subtitle1" fontWeight={700}>
                هێڵ و وێستگەکانی هاتوچۆ
              </Typography>
            </Box>

            <CardContent sx={{ p: 2.5 }}>
              {routes.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    هێشتا هیچ هێڵێک دروست نەکراوە.
                  </Typography>
                </Box>
              ) : (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
                    gap: 2,
                  }}
                >
                  {routes.map((route: any) => (
                    <Box
                      key={route.id}
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        border: '1px solid',
                        borderColor: 'divider',
                        bgcolor: (theme) => alpha(theme.palette.action.hover, 0.25),
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 1.5,
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                        <Box>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {route.name}{' '}
                            <Typography component="span" variant="caption" color="text.secondary">
                              ({route.code})
                            </Typography>
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                            پاس: {route.vehicle ? `${route.vehicle.plateNumber} — ${route.vehicle.model}` : 'تەرخان نەکراوە'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            شۆفێر: {route.driverName || '—'} {route.driverPhone ? `(${route.driverPhone})` : ''}
                          </Typography>
                        </Box>
                        {canManage && (
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => deleteRouteMut.mutate(route.id)}
                          >
                            <Trash2 size={15} />
                          </IconButton>
                        )}
                      </Box>

                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                        <Chip
                          size="small"
                          label={`${route.stops?.length ?? 0} وێستگە`}
                          variant="outlined"
                          sx={{ borderRadius: 1.5, fontSize: '0.75rem' }}
                        />
                        {canManage && (
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<MapPin size={14} />}
                            onClick={() => setStopRoute(route)}
                            sx={{ textTransform: 'none', fontWeight: 600 }}
                          >
                            بەڕێوەبردنی وێستگەکان
                          </Button>
                        )}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </CardContent>
          </Card>
        </Box>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: EXACT TRIP & MOVEMENT HISTORY                                    */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {tab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {/* 3 Clean Uniform KPI Cards */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
              gap: 2,
            }}
          >
            {[
              {
                label: 'کۆی گەشتەکان',
                value: historySummary.totalTrips ?? 0,
                icon: <History size={20} />,
                color: 'primary.main',
                bgAlpha: 0.1,
              },
              {
                label: 'گەشتە چالاکەکان',
                value: historySummary.activeTrips ?? 0,
                icon: <Compass size={20} />,
                color: 'success.main',
                bgAlpha: 0.12,
              },
              {
                label: 'کۆی مەودا',
                value: formatDistanceKm(historySummary.totalDistanceKm),
                icon: <RouteIcon size={20} />,
                color: 'warning.dark',
                bgAlpha: 0.12,
              },
            ].map((kpi) => (
              <Card key={kpi.label} elevation={0} sx={{ ...cardSurfaceSx, height: '100%' }}>
                <CardContent
                  sx={{
                    p: 2.25,
                    '&:last-child': { pb: 2.25 },
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    height: '100%',
                  }}
                >
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" mb={0.5}>
                      {kpi.label}
                    </Typography>
                    <Typography
                      variant="h5"
                      fontWeight={700}
                      sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}
                    >
                      {kpi.value}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 42,
                      height: 42,
                      borderRadius: 2,
                      bgcolor: (theme) => {
                        const paletteKey = kpi.color.split('.')[0] as 'primary' | 'success' | 'warning';
                        return alpha(theme.palette[paletteKey].main, kpi.bgAlpha);
                      },
                      color: kpi.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {kpi.icon}
                  </Box>
                </CardContent>
              </Card>
            ))}
          </Box>

          {/* Compact Single-Row Filter Bar */}
          <Card elevation={0} sx={{ ...cardSurfaceSx, p: 2 }}>
            <Box
              sx={{
                display: 'flex',
                flexWrap: { xs: 'wrap', lg: 'nowrap' },
                alignItems: 'center',
                gap: 1.5,
              }}
            >
              <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 165 }, flex: 1 }}>
                <InputLabel>هێڵ</InputLabel>
                <Select
                  value={histFilter.routeId}
                  label="هێڵ"
                  onChange={(e) => setHistFilter({ ...histFilter, routeId: e.target.value })}
                >
                  <MenuItem value="">هەموو هێڵەکان</MenuItem>
                  {routes.map((r: any) => (
                    <MenuItem key={r.id} value={r.id}>
                      {r.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 165 }, flex: 1 }}>
                <InputLabel>پاس</InputLabel>
                <Select
                  value={histFilter.vehicleId}
                  label="پاس"
                  onChange={(e) => setHistFilter({ ...histFilter, vehicleId: e.target.value })}
                >
                  <MenuItem value="">هەموو پاسەکان</MenuItem>
                  {buses.map((b: any) => (
                    <MenuItem key={b.id} value={b.id}>
                      {b.plateNumber}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 165 }, flex: 1 }}>
                <InputLabel>شۆفێر</InputLabel>
                <Select
                  value={histFilter.driverEmployeeId}
                  label="شۆفێر"
                  onChange={(e) => setHistFilter({ ...histFilter, driverEmployeeId: e.target.value })}
                >
                  <MenuItem value="">هەموو شۆفێرەکان</MenuItem>
                  {drivers.map((d: any) => (
                    <MenuItem key={d.id} value={d.id}>
                      {d.firstName} {d.lastName}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <TextField
                size="small"
                type="date"
                label="لە بەرواری"
                InputLabelProps={{ shrink: true }}
                value={histFilter.from}
                onChange={(e) => setHistFilter({ ...histFilter, from: e.target.value })}
                sx={{ minWidth: { xs: '47%', sm: 150 }, flex: { xs: 1, lg: '0 0 155px' } }}
              />

              <TextField
                size="small"
                type="date"
                label="بۆ بەرواری"
                InputLabelProps={{ shrink: true }}
                value={histFilter.to}
                onChange={(e) => setHistFilter({ ...histFilter, to: e.target.value })}
                sx={{ minWidth: { xs: '47%', sm: 150 }, flex: { xs: 1, lg: '0 0 155px' } }}
              />

              {hasActiveHistoryFilters && (
                <Tooltip title="پاککردنەوەی فلتەرەکان">
                  <Button
                    size="small"
                    variant="outlined"
                    color="inherit"
                    startIcon={<RotateCcw size={14} />}
                    onClick={() =>
                      setHistFilter({
                        routeId: '',
                        vehicleId: '',
                        driverEmployeeId: '',
                        from: '',
                        to: '',
                      })
                    }
                    sx={{
                      borderRadius: 2,
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      borderColor: 'divider',
                    }}
                  >
                    پاککردنەوە
                  </Button>
                </Tooltip>
              )}
            </Box>
          </Card>

          {/* Exact History Table */}
          <Card elevation={0} sx={cardSurfaceSx}>
            {historyQuery.isLoading ? (
              <Box sx={{ py: 5, display: 'flex', justifyContent: 'center' }}>
                <CircularProgress size={26} />
              </Box>
            ) : historyTrips.length === 0 ? (
              <Box sx={{ py: 7, px: 2, textAlign: 'center' }}>
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: 2,
                    bgcolor: 'action.hover',
                    color: 'text.secondary',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mb: 1.5,
                  }}
                >
                  <History size={26} />
                </Box>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  هیچ گەشتێک نەدۆزرایەوە
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: hasActiveHistoryFilters ? 2 : 0 }}>
                  {hasActiveHistoryFilters
                    ? 'بەپێی فلتەرە هەڵبژێردراوەکان هیچ تۆمارێکی گەشت بوونی نییە.'
                    : 'هێشتا هیچ گەشتێکی پاس تۆمار نەکراوە.'}
                </Typography>
                {hasActiveHistoryFilters && (
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<RotateCcw size={14} />}
                    onClick={() =>
                      setHistFilter({
                        routeId: '',
                        vehicleId: '',
                        driverEmployeeId: '',
                        from: '',
                        to: '',
                      })
                    }
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                  >
                    پاککردنەوەی فلتەرەکان
                  </Button>
                )}
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: (theme) => alpha(theme.palette.action.hover, 0.5) }}>
                      <TableCell sx={tableHeaderCellSx}>پاس</TableCell>
                      <TableCell sx={tableHeaderCellSx}>هێڵ</TableCell>
                      <TableCell sx={tableHeaderCellSx}>شۆفێر</TableCell>
                      <TableCell sx={tableHeaderCellSx}>دەستپێک</TableCell>
                      <TableCell sx={tableHeaderCellSx}>کۆتایی</TableCell>
                      <TableCell sx={tableHeaderCellSx}>ماوە</TableCell>
                      <TableCell sx={tableHeaderCellSx}>مەودا</TableCell>
                      <TableCell sx={tableHeaderCellSx}>
                        وردەکاری
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {historyTrips.map((t: any, idx: number) => (
                      <TableRow
                        key={t.id}
                        hover
                        sx={{
                          bgcolor: idx % 2 === 1 ? (theme) => alpha(theme.palette.action.hover, 0.25) : 'transparent',
                          '&:last-child td': { borderBottom: 0 },
                        }}
                      >
                        <TableCell sx={{ ...tableBodyCellSx, fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {t.vehicle?.plateNumber || '—'}
                        </TableCell>
                        <TableCell sx={tableBodyCellSx}>{t.route?.name || '—'}</TableCell>
                        <TableCell sx={tableBodyCellSx}>
                          {t.driver ? `${t.driver.firstName} ${t.driver.lastName}` : '—'}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            color: 'text.secondary',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmtBaghdad(t.startedAt)}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            color: 'text.secondary',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t.status === 'ACTIVE' ? (
                            <Chip
                              size="small"
                              color="success"
                              icon={<LivePulseDot color="#15803d" />}
                              label="چالاکە"
                              sx={{
                                borderRadius: 1.5,
                                fontWeight: 700,
                                bgcolor: (theme) => alpha(theme.palette.success.main, 0.12),
                                color: 'success.dark',
                                '& .MuiChip-icon': { ms: 1, me: -0.25 },
                              }}
                            />
                          ) : (
                            fmtBaghdad(t.endedAt)
                          )}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t.durationMinutes != null ? `${t.durationMinutes} خولەک` : '—'}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatDistanceKm(t.distanceKm)}
                        </TableCell>
                        <TableCell sx={tableBodyCellSx} align="left">
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<Eye size={14} />}
                            onClick={() => setSelectedHistoryTrip(t)}
                            sx={{ borderRadius: 1.5, textTransform: 'none', fontWeight: 600 }}
                          >
                            بینین
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        </Box>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DRIVER REWARDS & RECORDS                                         */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {tab === 2 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {canManage && (
            <Card elevation={0} sx={cardSurfaceSx}>
              <Box
                sx={{
                  px: 2.5,
                  py: 1.75,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <Award size={18} />
                <Typography variant="subtitle1" fontWeight={700}>
                  بەخشینی خەڵات و پاداشت بە شۆفێر
                </Typography>
              </Box>
              <CardContent sx={{ p: 2.5 }}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
                    gap: 1.5,
                  }}
                >
                  <FormControl size="small">
                    <InputLabel>شۆفێر</InputLabel>
                    <Select
                      value={rewardForm.driverEmployeeId}
                      label="شۆفێر"
                      onChange={(e) => {
                        const d = drivers.find((x: any) => x.id === e.target.value);
                        setRewardForm({
                          ...rewardForm,
                          driverEmployeeId: e.target.value,
                          driverName: d ? `${d.firstName} ${d.lastName}` : '',
                        });
                      }}
                    >
                      <MenuItem value="">هەڵبژاردنی شۆفێر...</MenuItem>
                      {drivers.map((d: any) => (
                        <MenuItem key={d.id} value={d.id}>
                          {d.firstName} {d.lastName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <TextField
                    size="small"
                    type="number"
                    label="بڕی خەڵات (د.ع)"
                    value={rewardForm.amount}
                    onChange={(e) => setRewardForm({ ...rewardForm, amount: e.target.value })}
                  />

                  <FormControl size="small">
                    <InputLabel>گەشتی پەیوەندیدار (ئارەزوومەندانە)</InputLabel>
                    <Select
                      value={rewardForm.tripId}
                      label="گەشتی پەیوەندیدار (ئارەزوومەندانە)"
                      onChange={(e) => setRewardForm({ ...rewardForm, tripId: e.target.value })}
                    >
                      <MenuItem value="">بێ گەشتی دیاریکراو</MenuItem>
                      {historyTrips.slice(0, 20).map((t: any) => (
                        <MenuItem key={t.id} value={t.id}>
                          {t.vehicle?.plateNumber} — {fmtBaghdad(t.startedAt)}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <TextField
                    size="small"
                    label="هۆکاری خەڵات"
                    value={rewardForm.reason}
                    onChange={(e) => setRewardForm({ ...rewardForm, reason: e.target.value })}
                  />
                </Box>

                <Box
                  sx={{
                    mt: 2,
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 1.5,
                  }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={rewardForm.syncToPayrollBonus}
                        onChange={(e) =>
                          setRewardForm({ ...rewardForm, syncToPayrollBonus: e.target.checked })
                        }
                      />
                    }
                    label={
                      <Typography variant="body2">
                        زۆربوونی ئۆتۆماتیکی بۆ پاداشتی مووچەی مانگانە
                      </Typography>
                    }
                  />
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<CheckCircle2 size={15} />}
                    disabled={
                      awardRewardMut.isPending ||
                      !rewardForm.reason ||
                      !rewardForm.amount ||
                      Number(rewardForm.amount) <= 0
                    }
                    onClick={() => awardRewardMut.mutate()}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, boxShadow: 'none' }}
                  >
                    تۆمارکردنی خەڵات
                  </Button>
                </Box>
              </CardContent>
            </Card>
          )}

          {/* Driver Performance Summaries */}
          <Card elevation={0} sx={cardSurfaceSx}>
            <Box
              sx={{
                px: 2.5,
                py: 1.75,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography variant="subtitle1" fontWeight={700}>
                کورتەی تۆمار و کارایی شۆفێرەکان
              </Typography>
            </Box>
            {driverSummaries.length === 0 ? (
              <Box sx={{ py: 5, px: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  هێشتا هیچ ئامارێکی شۆفێر تۆمار نەکراوە.
                </Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: (theme) => alpha(theme.palette.action.hover, 0.5) }}>
                      <TableCell sx={tableHeaderCellSx}>شۆفێر</TableCell>
                      <TableCell sx={tableHeaderCellSx}>ژمارەی گەشت</TableCell>
                      <TableCell sx={tableHeaderCellSx}>کۆی مەودا</TableCell>
                      <TableCell sx={tableHeaderCellSx}>کۆی خەڵاتەکان</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {driverSummaries.map((s: any, idx: number) => (
                      <TableRow
                        key={s.driverEmployeeId}
                        hover
                        sx={{
                          bgcolor: idx % 2 === 1 ? (theme) => alpha(theme.palette.action.hover, 0.25) : 'transparent',
                          '&:last-child td': { borderBottom: 0 },
                        }}
                      >
                        <TableCell sx={{ ...tableBodyCellSx, fontWeight: 700 }}>{s.driverName}</TableCell>
                        <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                          {s.tripCount}
                        </TableCell>
                        <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                          {formatDistanceKm(s.totalDistanceKm)}
                        </TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            fontWeight: 700,
                            color: 'success.dark',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {Number(s.totalRewardAmount || 0).toLocaleString()} د.ع ({s.rewardCount})
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>

          {/* Past Rewards Ledger */}
          <Card elevation={0} sx={cardSurfaceSx}>
            <Box
              sx={{
                px: 2.5,
                py: 1.75,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography variant="subtitle1" fontWeight={700}>
                لیستی خەڵاتە تۆمارکراوەکان
              </Typography>
            </Box>
            {rewardsList.length === 0 ? (
              <Box sx={{ py: 5, px: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  هێشتا هیچ خەڵاتێک تۆمار نەکراوە.
                </Typography>
              </Box>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: (theme) => alpha(theme.palette.action.hover, 0.5) }}>
                      <TableCell sx={tableHeaderCellSx}>بەروار</TableCell>
                      <TableCell sx={tableHeaderCellSx}>شۆفێر</TableCell>
                      <TableCell sx={tableHeaderCellSx}>بڕ</TableCell>
                      <TableCell sx={tableHeaderCellSx}>هۆکار</TableCell>
                      <TableCell sx={tableHeaderCellSx}>گەشت</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rewardsList.map((r: any, idx: number) => (
                      <TableRow
                        key={r.id}
                        hover
                        sx={{
                          bgcolor: idx % 2 === 1 ? (theme) => alpha(theme.palette.action.hover, 0.25) : 'transparent',
                          '&:last-child td': { borderBottom: 0 },
                        }}
                      >
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            color: 'text.secondary',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmtBaghdad(r.awardedAt)}
                        </TableCell>
                        <TableCell sx={{ ...tableBodyCellSx, fontWeight: 700 }}>{r.driverName}</TableCell>
                        <TableCell
                          sx={{
                            ...tableBodyCellSx,
                            fontWeight: 700,
                            color: 'success.dark',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {Number(r.amount).toLocaleString()} د.ع
                        </TableCell>
                        <TableCell sx={tableBodyCellSx}>{r.reason}</TableCell>
                        <TableCell sx={{ ...tableBodyCellSx, color: 'text.secondary' }}>
                          {r.trip?.vehicle?.plateNumber || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        </Box>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* MODALS                                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}

      {/* Live Map Modal (ONLY accessible for ACTIVE trips) */}
      <Dialog
        open={Boolean(liveBus)}
        onClose={() => setLiveMapBusId(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <LivePulseDot color="#16a34a" />
            <Typography variant="h6" fontWeight={700}>
              نەخشەی زیندوو — {liveBus?.plateNumber}
            </Typography>
          </Box>
          {liveBus?.activeTrip?.route && (
            <Chip
              size="small"
              color="primary"
              label={liveBus.activeTrip.route.name}
              sx={{ borderRadius: 1.5, fontWeight: 600 }}
            />
          )}
        </DialogTitle>
        <DialogContent dividers>
          {liveBus && (
            <Box>
              <Box
                sx={{
                  height: 420,
                  borderRadius: 2,
                  overflow: 'hidden',
                  border: '1px solid',
                  borderColor: 'divider',
                  mb: 1.5,
                }}
              >
                <MapContainer
                  center={
                    liveBus.currentLatitude != null && liveBus.currentLongitude != null
                      ? [liveBus.currentLatitude, liveBus.currentLongitude]
                      : [34.6289, 45.3219]
                  }
                  zoom={14}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <LiveMapBounds points={liveMapPoints} />

                  {liveBus.currentLatitude != null && liveBus.currentLongitude != null && (
                    <Marker
                      position={[liveBus.currentLatitude, liveBus.currentLongitude]}
                      icon={busMapIcon}
                    >
                      <Popup>
                        <strong>{liveBus.plateNumber}</strong>
                        <br />
                        دوا شوێن: {fmtBaghdad(liveBus.lastLocationUpdate)}
                      </Popup>
                    </Marker>
                  )}

                  {(liveBus.activeTrip?.route?.stops ?? []).map((s: any) => (
                    <Marker key={s.id} position={[s.latitude, s.longitude]} icon={stopMapIcon}>
                      <Popup>
                        وێستگە: <strong>{s.name}</strong>
                        {s.scheduledTime ? ` (${s.scheduledTime})` : ''}
                      </Popup>
                    </Marker>
                  ))}

                  {(liveBus.activeTrip?.locationLogs?.length ?? 0) > 1 && (
                    <Polyline
                      positions={liveBus.activeTrip.locationLogs.map((l: any) => [
                        l.latitude,
                        l.longitude,
                      ])}
                      pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.8 }}
                    />
                  )}
                </MapContainer>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', color: 'text.secondary' }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: '0.8rem' }}>
                  <Clock size={14} />
                  <span>دەستپێک: {fmtBaghdad(liveBus.activeTrip?.startedAt)}</span>
                </Box>
                <Box sx={{ fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}>
                  خاڵەکانی GPS: {liveBus.activeTrip?.locationLogs?.length ?? 0}
                </Box>
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          {liveBus?.activeTrip && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<Navigation size={15} />}
              onClick={() => pingLocationMut.mutate(liveBus.activeTrip.id)}
              disabled={pingLocationMut.isPending}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              نوێکردنەوەی شوێنی GPS
            </Button>
          )}
          <Button
            size="small"
            onClick={() => setLiveMapBusId(null)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            داخستن
          </Button>
        </DialogActions>
      </Dialog>

      {/* Start Trip Modal */}
      <Dialog
        open={Boolean(startTripBus)}
        onClose={() => setStartTripBus(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle fontWeight={700}>دەستپێکردنی گەشت — {startTripBus?.plateNumber}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1.5 }}>
          <FormControl size="small" fullWidth sx={{ mt: 0.5 }}>
            <InputLabel>هێڵی گەشت</InputLabel>
            <Select
              value={startTripRouteId}
              label="هێڵی گەشت"
              onChange={(e) => setStartTripRouteId(e.target.value)}
            >
              <MenuItem value="">بێ هێڵی دیاریکراو</MenuItem>
              {routes.map((r: any) => (
                <MenuItem key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            size="small"
            label="تێبینی (ئارەزوومەندانە)"
            value={startTripNotes}
            onChange={(e) => setStartTripNotes(e.target.value)}
            multiline
            rows={2}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setStartTripBus(null)} sx={{ borderRadius: 2, textTransform: 'none' }}>
            پاشگەزبوونەوە
          </Button>
          <Button
            variant="contained"
            onClick={() => startTripMut.mutate()}
            disabled={startTripMut.isPending}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, boxShadow: 'none' }}
          >
            دەستپێکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* Create Route Modal */}
      <Dialog
        open={routeModalOpen}
        onClose={() => setRouteModalOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle fontWeight={700}>زیادکردنی هێڵی نوێ</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1.5 }}>
          <TextField
            size="small"
            label="ناوی هێڵ (نموونە: هێڵی کەلار - باکوور)"
            value={routeForm.name}
            onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
            sx={{ mt: 0.5 }}
          />
          <TextField
            size="small"
            label="کۆدی هێڵ (نموونە: R-01)"
            value={routeForm.code}
            onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
          />
          <FormControl size="small">
            <InputLabel>پاس</InputLabel>
            <Select
              value={routeForm.vehicleId}
              label="پاس"
              onChange={(e) => setRouteForm({ ...routeForm, vehicleId: e.target.value })}
            >
              <MenuItem value="">هیچ پاسێک</MenuItem>
              {buses.map((b: any) => (
                <MenuItem key={b.id} value={b.id}>
                  {b.plateNumber} — {b.model}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small">
            <InputLabel>شۆفێر</InputLabel>
            <Select
              value={routeForm.driverEmployeeId}
              label="شۆفێر"
              onChange={(e) => {
                const d = drivers.find((x: any) => x.id === e.target.value);
                setRouteForm({
                  ...routeForm,
                  driverEmployeeId: e.target.value,
                  driverName: d ? `${d.firstName} ${d.lastName}` : '',
                  driverPhone: d?.phone || '',
                });
              }}
            >
              <MenuItem value="">دیارینەکراو</MenuItem>
              {drivers.map((d: any) => (
                <MenuItem key={d.id} value={d.id}>
                  {d.firstName} {d.lastName}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            size="small"
            label="ژمارەی تەلەفۆنی شۆفێر"
            value={routeForm.driverPhone}
            onChange={(e) => setRouteForm({ ...routeForm, driverPhone: e.target.value })}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setRouteModalOpen(false)} sx={{ borderRadius: 2, textTransform: 'none' }}>
            پاشگەزبوونەوە
          </Button>
          <Button
            variant="contained"
            onClick={() => createRouteMut.mutate()}
            disabled={!routeForm.name || !routeForm.code || createRouteMut.isPending}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, boxShadow: 'none' }}
          >
            پاشەکەوتکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* Stops Modal */}
      <Dialog
        open={Boolean(currentStopRoute)}
        onClose={() => setStopRoute(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle fontWeight={700}>وێستگەکانی {currentStopRoute?.name}</DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 2 }}>
            {(currentStopRoute?.stops ?? []).map((s: any) => (
              <Box
                key={s.id}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  px: 1.5,
                  py: 1,
                  borderRadius: 1.5,
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Typography variant="body2">
                  #{s.orderIndex} — <strong>{s.name}</strong> ({s.latitude}, {s.longitude}){' '}
                  {s.scheduledTime ? `• ${s.scheduledTime}` : ''}
                </Typography>
                <IconButton size="small" color="error" onClick={() => deleteStopMut.mutate(s.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </Box>
            ))}
            {(currentStopRoute?.stops?.length ?? 0) === 0 && (
              <Typography variant="body2" color="text.secondary">
                هیچ وێستگەیەک نییە.
              </Typography>
            )}
          </Box>
          <Divider sx={{ my: 1.5 }} />
          <Typography variant="subtitle2" fontWeight={700} mb={1}>
            زیادکردنی وێستگە
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.25 }}>
            <TextField
              size="small"
              label="ناوی وێستگە"
              value={stopForm.name}
              onChange={(e) => setStopForm({ ...stopForm, name: e.target.value })}
              sx={{ gridColumn: 'span 2' }}
            />
            <TextField
              size="small"
              label="Latitude"
              value={stopForm.latitude}
              onChange={(e) => setStopForm({ ...stopForm, latitude: e.target.value })}
            />
            <TextField
              size="small"
              label="Longitude"
              value={stopForm.longitude}
              onChange={(e) => setStopForm({ ...stopForm, longitude: e.target.value })}
            />
            <TextField
              size="small"
              type="number"
              label="ڕیزبەندی"
              value={stopForm.orderIndex}
              onChange={(e) => setStopForm({ ...stopForm, orderIndex: e.target.value })}
            />
            <TextField
              size="small"
              label="کاتی دیاریکراو"
              value={stopForm.scheduledTime}
              onChange={(e) => setStopForm({ ...stopForm, scheduledTime: e.target.value })}
            />
          </Box>
          <Button
            variant="contained"
            size="small"
            sx={{ mt: 1.5, borderRadius: 2, textTransform: 'none', fontWeight: 600, boxShadow: 'none' }}
            disabled={!stopForm.name || addStopMut.isPending}
            onClick={() => addStopMut.mutate()}
          >
            زیادکردنی وێستگە
          </Button>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setStopRoute(null)} sx={{ borderRadius: 2, textTransform: 'none' }}>
            داخستن
          </Button>
        </DialogActions>
      </Dialog>

      {/* History Trip Detail Dialog */}
      <Dialog
        open={Boolean(selectedHistoryTrip)}
        onClose={() => setSelectedHistoryTrip(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle fontWeight={700}>
          وردەکاری گەشت — {selectedHistoryTrip?.vehicle?.plateNumber}
        </DialogTitle>
        <DialogContent dividers>
          {selectedHistoryTrip && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' },
                  gap: 1.25,
                  p: 2,
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: (theme) => alpha(theme.palette.action.hover, 0.3),
                  fontSize: '0.85rem',
                }}
              >
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    هێڵ:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={700} variant="body2">
                    {selectedHistoryTrip.route?.name || '—'}
                  </Typography>
                </Box>
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    شۆفێر:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={700} variant="body2">
                    {selectedHistoryTrip.driver
                      ? `${selectedHistoryTrip.driver.firstName} ${selectedHistoryTrip.driver.lastName}`
                      : '—'}
                  </Typography>
                </Box>
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    دەستپێک:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={600} variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {fmtBaghdad(selectedHistoryTrip.startedAt)}
                  </Typography>
                </Box>
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    کۆتایی:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={600} variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {fmtBaghdad(selectedHistoryTrip.endedAt)}
                  </Typography>
                </Box>
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    مەودای بڕدراو:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={700} variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatDistanceKm(selectedHistoryTrip.distanceKm)}
                  </Typography>
                </Box>
                <Box>
                  <Typography component="span" color="text.secondary" variant="body2">
                    ماوە:{' '}
                  </Typography>
                  <Typography component="span" fontWeight={700} variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {selectedHistoryTrip.durationMinutes ?? 0} خولەک
                  </Typography>
                </Box>
              </Box>

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  تۆماری وردی جووڵەی GPS ({selectedHistoryTrip.locationLogs?.length ?? 0} خاڵ)
                </Typography>
                {(selectedHistoryTrip.locationLogs?.length ?? 0) === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    هیچ خاڵێکی GPS تۆمار نەکراوە.
                  </Typography>
                ) : (
                  <TableContainer
                    sx={{
                      maxHeight: 240,
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 2,
                    }}
                  >
                    <Table size="small" stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={tableHeaderCellSx}>کات</TableCell>
                          <TableCell sx={tableHeaderCellSx}>Latitude</TableCell>
                          <TableCell sx={tableHeaderCellSx}>Longitude</TableCell>
                          <TableCell sx={tableHeaderCellSx}>خێرایی</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {selectedHistoryTrip.locationLogs.map((l: any) => (
                          <TableRow key={l.id} hover>
                            <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                              {fmtBaghdad(l.recordedAt)}
                            </TableCell>
                            <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                              {Number(l.latitude).toFixed(5)}
                            </TableCell>
                            <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                              {Number(l.longitude).toFixed(5)}
                            </TableCell>
                            <TableCell sx={{ ...tableBodyCellSx, fontVariantNumeric: 'tabular-nums' }}>
                              {l.speed != null ? `${l.speed} کم/ک` : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button
            onClick={() => setSelectedHistoryTrip(null)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            داخستن
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
