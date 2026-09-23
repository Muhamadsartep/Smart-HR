/**
 * ProjectSites admin page — view, create, edit, and deactivate project sites.
 *
 * Layout:
 *  ┌───────────────────────────────────────────────────────────────────┐
 *  │  Header + action buttons                                          │
 *  ├───────────────────────────────────────────────────────────────────┤
 *  │  Full-width interactive Leaflet map                               │
 *  │  • existing sites → markers + geofence circles (click to edit)   │
 *  │  • click empty area → opens create modal with coords pre-filled   │
 *  ├───────────────────────────────────────────────────────────────────┤
 *  │  Summary cards                                                    │
 *  ├───────────────────────────────────────────────────────────────────┤
 *  │  Data table                                                       │
 *  └───────────────────────────────────────────────────────────────────┘
 *
 *  Create / Edit modal:
 *  ┌────────────────────────────────────────────────┐
 *  │  Left: form fields (name, lat/lng, radius)      │
 *  │  Right: fine-tune map (click to reposition)    │
 *  └────────────────────────────────────────────────┘
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Box, Typography, Button, IconButton, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Paper, Chip, CircularProgress, Alert, Tooltip, Slider,
  Card, CardContent, InputAdornment,
} from '@mui/material';
import { MapPin, Plus, Trash2, Pencil, RefreshCw, X, Play } from 'lucide-react';
import {
  MapContainer, TileLayer, Marker, Circle, Popup, useMapEvents, useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { projectSitesApi } from '../services/api';
import { toast } from 'sonner';
import { useConfirm } from '../contexts/ConfirmContext';

// ── Fix Leaflet default marker icons for bundlers ──────────────────────────
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Custom green marker for the "pending new site" pin
const greenIcon = new L.Icon({
  iconUrl:      'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
  shadowUrl:    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize:     [25, 41],
  iconAnchor:   [12, 41],
  popupAnchor:  [1, -34],
  shadowSize:   [41, 41],
});

// ── Map helpers ─────────────────────────────────────────────────────────────

/** Fires onMapClick whenever the map canvas is clicked. */
function MapClickHandler({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onMapClick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Flies the main-page map to centre on a given position when sites load. */
function FlyToSites({ sites }: { sites: ProjectSite[] }) {
  const map = useMap();
  const flown = useRef(false);
  useEffect(() => {
    if (flown.current || sites.length === 0) return;
    const active = sites.filter(s => s.isActive);
    if (active.length === 0) return;
    if (active.length === 1) {
      map.flyTo([active[0].latitude, active[0].longitude], 13, { duration: 1.2 });
    } else {
      const bounds = L.latLngBounds(active.map(s => [s.latitude, s.longitude] as [number, number]));
      map.flyToBounds(bounds.pad(0.3), { duration: 1.2 });
    }
    flown.current = true;
  }, [sites, map]);
  return null;
}

// ── Types ────────────────────────────────────────────────────────────────────
interface ProjectSite {
  id:        string;
  name:      string;
  latitude:  number;
  longitude: number;
  radius:    number;
  isActive:  boolean;
  createdAt: string;
}

const EMPTY_FORM = { name: '', latitude: '', longitude: '', radius: '200' };
type FormState = typeof EMPTY_FORM;

// Default map centre: Sulaymaniyah, Kurdistan region
const DEFAULT_CENTER: [number, number] = [35.5599, 45.4329];
const DEFAULT_ZOOM   = 11;

// ── Component ────────────────────────────────────────────────────────────────
export default function ProjectSites() {
  const [sites, setSites]           = useState<ProjectSite[]>([]);
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen]             = useState(false);
  const [editSite, setEditSite]     = useState<ProjectSite | null>(null);
  const [form, setForm]             = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError]   = useState('');
  const [deleting, setDeleting]     = useState<string | null>(null);
  const [activating, setActivating] = useState<string | null>(null);
  const confirm = useConfirm();

  // ── Derived pin / radius from form ─────────────────────────────────────
  const mapLat    = parseFloat(form.latitude)  || null;
  const mapLng    = parseFloat(form.longitude) || null;
  const mapRadius = parseFloat(form.radius)    || 200;
  const hasPin    = mapLat !== null && mapLng !== null
                    && !isNaN(mapLat) && !isNaN(mapLng);

  // ── Data loading ─────────────────────────────────────────────────────────
  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const data = await projectSitesApi.getAll(true);
      setSites(data);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load project sites');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadSites(); }, [loadSites]);

  // ── Modal open / close ────────────────────────────────────────────────────
  const openCreate = (lat?: number, lng?: number) => {
    setEditSite(null);
    setForm({
      ...EMPTY_FORM,
      latitude:  lat !== undefined ? lat.toFixed(6) : '',
      longitude: lng !== undefined ? lng.toFixed(6) : '',
    });
    setFormError('');
    setOpen(true);
  };

  const openEdit = (site: ProjectSite) => {
    setEditSite(site);
    setForm({
      name:      site.name,
      latitude:  String(site.latitude),
      longitude: String(site.longitude),
      radius:    String(site.radius),
    });
    setFormError('');
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
    setEditSite(null);
    setForm(EMPTY_FORM);
    setFormError('');
  };

  // ── Map click handlers ────────────────────────────────────────────────────
  /** Main-page map click → open create modal with those coords pre-filled. */
  const handleMainMapClick = (lat: number, lng: number) => {
    // Don't open a new modal if one is already open (modal map click)
    if (open) return;
    openCreate(lat, lng);
  };

  /** Modal map click → update lat/lng in the form. */
  const handleModalMapClick = (lat: number, lng: number) => {
    setForm(f => ({ ...f, latitude: lat.toFixed(6), longitude: lng.toFixed(6) }));
  };

  // ── Form submission ───────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const { name, latitude, longitude, radius } = form;
    if (!name.trim()) { setFormError('Site name is required.'); return; }
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    const rad = parseFloat(radius);
    if (isNaN(lat) || lat < -90  || lat > 90)  { setFormError('Latitude must be between −90 and 90.');  return; }
    if (isNaN(lng) || lng < -180 || lng > 180) { setFormError('Longitude must be between −180 and 180.'); return; }
    if (isNaN(rad) || rad < 10  || rad > 50000) { setFormError('Radius must be 10 – 50,000 m.'); return; }

    setFormError('');
    setSubmitting(true);
    try {
      const payload = { name: name.trim(), latitude: lat, longitude: lng, radius: rad };
      if (editSite) {
        await projectSitesApi.update(editSite.id, payload);
        toast.success('Project site updated');
      } else {
        await projectSitesApi.create(payload);
        toast.success('Project site created');
      }
      handleClose();
      await loadSites();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save project site');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Reactivate ────────────────────────────────────────────────────────────
  const handleActivate = async (site: ProjectSite) => {
    setActivating(site.id);
    try {
      await projectSitesApi.update(site.id, { isActive: true });
      toast.success('Project site activated');
      setSites(prev => prev.map(s => s.id === site.id ? { ...s, isActive: true } : s));
    } catch (err: any) {
      toast.error(err.message || 'Failed to activate site');
    } finally {
      setActivating(null);
    }
  };

  // ── Soft-delete ───────────────────────────────────────────────────────────
  const handleDelete = async (site: ProjectSite) => {
    if (!(await confirm())) return;
    setDeleting(site.id);
    try {
      await projectSitesApi.delete(site.id);
      toast.success('Project site deactivated');
      setSites(prev => prev.map(s => s.id === site.id ? { ...s, isActive: false } : s));
    } catch (err: any) {
      toast.error(err.message || 'Failed to deactivate site');
    } finally {
      setDeleting(null);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.25, display: 'flex', alignItems: 'center', gap: 1 }}>
            <MapPin size={28} color="#10b981" />
            Project Sites
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Click anywhere on the map to add a site · Click an existing marker to edit
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Refresh">
            <IconButton onClick={loadSites} disabled={loading}><RefreshCw size={18} /></IconButton>
          </Tooltip>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openCreate()}
            sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add Site
          </Button>
        </Box>
      </Box>

      {/* ── Main interactive map ─────────────────────────────────────────── */}
      <Card sx={{ mb: 3, borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ position: 'relative', height: 480 }}>
          {/* Hint chip overlay */}
          <Box sx={{
            position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)',
            zIndex: 1000, pointerEvents: 'none',
          }}>
            <Chip
              label="📍 Click anywhere on the map to place a new site"
              size="small"
              sx={{ bgcolor: 'rgba(0,0,0,0.65)', color: '#fff', fontWeight: 600, fontSize: '0.75rem', backdropFilter: 'blur(4px)' }}
            />
          </Box>

          <MapContainer
            center={DEFAULT_CENTER}
            zoom={DEFAULT_ZOOM}
            style={{ width: '100%', height: '100%' }}
            zoomControl
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {/* Auto-fly to sites once loaded */}
            <FlyToSites sites={sites} />

            {/* Click empty map → open create modal */}
            <MapClickHandler onMapClick={handleMainMapClick} />

            {/* Render existing sites */}
            {sites.map(site => (
              <React.Fragment key={site.id}>
                <Marker
                  position={[site.latitude, site.longitude]}
                  opacity={site.isActive ? 1 : 0.4}
                  eventHandlers={{ click: () => openEdit(site) }}
                >
                  <Popup closeButton={false} offset={[0, -30]}>
                    <Box sx={{ minWidth: 160 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', mb: 0.5 }}>
                        {site.name}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
                        Radius: {site.radius.toLocaleString()} m
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 0.5 }}>
                        <Button size="small" variant="outlined" sx={{ fontSize: '0.7rem', py: 0.25 }}
                          onClick={() => openEdit(site)}>
                          Edit
                        </Button>
                        {!site.isActive && (
                          <Button size="small" color="success" sx={{ fontSize: '0.7rem', py: 0.25 }}
                            onClick={() => handleActivate(site)}>
                            Activate
                          </Button>
                        )}
                        <Button size="small" color="error" sx={{ fontSize: '0.7rem', py: 0.25 }}
                          onClick={() => handleDelete(site)}>
                          Delete
                        </Button>
                      </Box>
                    </Box>
                  </Popup>
                </Marker>
                <Circle
                  center={[site.latitude, site.longitude]}
                  radius={site.radius}
                  pathOptions={{
                    color:       site.isActive ? '#6366f1' : '#94a3b8',
                    fillColor:   site.isActive ? '#6366f1' : '#94a3b8',
                    fillOpacity: site.isActive ? 0.10 : 0.05,
                    weight: 2,
                    dashArray: site.isActive ? undefined : '6 4',
                  }}
                />
              </React.Fragment>
            ))}
          </MapContainer>

          {/* Loading overlay */}
          {loading && (
            <Box sx={{
              position: 'absolute', inset: 0, bgcolor: 'rgba(255,255,255,0.7)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001,
            }}>
              <CircularProgress />
            </Box>
          )}
        </Box>
      </Card>

      {/* ── Summary cards ────────────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        {[
          { label: 'Total Sites', value: sites.length,                          color: '#6366f1' },
          { label: 'Active',      value: sites.filter(s => s.isActive).length,  color: '#10b981' },
          { label: 'Inactive',    value: sites.filter(s => !s.isActive).length, color: '#94a3b8' },
        ].map(card => (
          <Card key={card.label} sx={{ borderRadius: 3, minWidth: 140, flex: '0 0 auto' }}>
            <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{card.label}</Typography>
              <Typography variant="h5" sx={{ fontWeight: 800, color: card.color }}>{card.value}</Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      {/* ── Sites table ──────────────────────────────────────────────────── */}
      {!loading && sites.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 8 }}>
          <MapPin size={48} color="#cbd5e1" />
          <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 600 }}>
            No project sites yet
          </Typography>
          <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>
            Click anywhere on the map above to add your first site.
          </Typography>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => openCreate()}>
            Add Project Site
          </Button>
        </Box>
      ) : (
        <Card sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <TableContainer component={Paper} elevation={0}>
            <Table>
              <TableHead sx={{ bgcolor: 'grey.50' }}>
                <TableRow>
                  {['Site Name', 'Latitude', 'Longitude', 'Radius (m)', 'Status', 'Actions'].map(h => (
                    <TableCell key={h} sx={{ fontWeight: 700, fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {sites.map(site => (
                  <TableRow key={site.id} hover sx={{ opacity: site.isActive ? 1 : 0.5 }}>
                    <TableCell sx={{ fontWeight: 700 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <MapPin size={15} color={site.isActive ? '#10b981' : '#94a3b8'} />
                        {site.name}
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{site.latitude.toFixed(5)}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{site.longitude.toFixed(5)}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace' }}>{site.radius.toLocaleString()}</TableCell>
                    <TableCell>
                      <Chip
                        label={site.isActive ? 'Active' : 'Inactive'}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          bgcolor: site.isActive ? 'rgba(16,185,129,0.1)' : 'rgba(148,163,184,0.15)',
                          color:   site.isActive ? '#059669'              : '#64748b',
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 0.5 }}>
                        <Tooltip title="Edit">
                          <IconButton size="small" onClick={() => openEdit(site)}>
                            <Pencil size={15} />
                          </IconButton>
                        </Tooltip>
                        {!site.isActive && (
                          <Tooltip title="Activate">
                            <IconButton
                              size="small"
                              disabled={activating === site.id}
                              onClick={() => handleActivate(site)}
                              sx={{ color: 'text.disabled', '&:hover': { color: 'success.main' } }}
                            >
                              {activating === site.id
                                ? <CircularProgress size={14} />
                                : <Play size={15} />}
                            </IconButton>
                          </Tooltip>
                        )}
                        <Tooltip title="Deactivate">
                          <IconButton
                            size="small"
                            disabled={deleting === site.id}
                            onClick={() => handleDelete(site)}
                            sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' } }}
                          >
                            {deleting === site.id
                              ? <CircularProgress size={14} />
                              : <Trash2 size={15} />}
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      )}

      {/* ── Create / Edit Modal ───────────────────────────────────────────── */}
      <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <MapPin size={20} color="#10b981" />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {editSite ? 'Edit Project Site' : 'New Project Site'}
            </Typography>
          </Box>
          <IconButton onClick={handleClose} size="small" disabled={submitting}><X size={20} /></IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ p: 0 }}>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' } }}>

            {/* ── Left: form fields ──────────────────────────────────────── */}
            <Box sx={{
              p: 3,
              width: { xs: '100%', md: 300 },
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 2.5,
              borderRight: { md: '1px solid #e2e8f0' },
            }}>
              <TextField
                fullWidth label="Site Name" size="small"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                disabled={submitting}
                placeholder="e.g. Northern Highway Section A"
              />

              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, mb: 1, display: 'block' }}>
                  GPS Coordinates — click the map to reposition
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5 }}>
                  <TextField
                    label="Latitude" size="small" fullWidth
                    value={form.latitude}
                    onChange={e => setForm(f => ({ ...f, latitude: e.target.value }))}
                    disabled={submitting}
                    inputProps={{ step: 'any' }}
                  />
                  <TextField
                    label="Longitude" size="small" fullWidth
                    value={form.longitude}
                    onChange={e => setForm(f => ({ ...f, longitude: e.target.value }))}
                    disabled={submitting}
                    inputProps={{ step: 'any' }}
                  />
                </Box>
              </Box>

              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                    Geofence Radius
                  </Typography>
                  <Typography variant="caption" sx={{ fontWeight: 800, color: '#6366f1' }}>
                    {Math.round(mapRadius).toLocaleString()} m
                  </Typography>
                </Box>
                <Slider
                  value={mapRadius}
                  min={50} max={5000} step={50}
                  onChange={(_, val) => setForm(f => ({ ...f, radius: String(val) }))}
                  disabled={submitting}
                  sx={{ color: '#6366f1' }}
                />
                <TextField
                  fullWidth label="Exact radius (metres)" size="small"
                  value={form.radius}
                  onChange={e => setForm(f => ({ ...f, radius: e.target.value }))}
                  disabled={submitting}
                  type="number"
                  inputProps={{ min: 10, max: 50000 }}
                  sx={{ mt: 1 }}
                />
              </Box>

              {formError && <Alert severity="error" sx={{ fontSize: '0.8rem' }}>{formError}</Alert>}

              <Typography variant="caption" color="text.secondary" sx={{ mt: 'auto' }}>
                💡 Click the map to fine-tune the pin location. The purple circle shows the geofence boundary.
              </Typography>
            </Box>

            {/* ── Right: fine-tune map ──────────────────────────────────── */}
            <Box sx={{ flex: 1 }}>
              {open && (
                <MapContainer
                  key={editSite?.id ?? 'new-modal'}
                  center={hasPin ? [mapLat!, mapLng!] : DEFAULT_CENTER}
                  zoom={hasPin ? 14 : DEFAULT_ZOOM}
                  style={{ width: '100%', height: '380px' }}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapClickHandler onMapClick={handleModalMapClick} />
                  {hasPin && (
                    <>
                      <Marker position={[mapLat!, mapLng!]} icon={greenIcon} />
                      <Circle
                        center={[mapLat!, mapLng!]}
                        radius={mapRadius}
                        pathOptions={{ color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.12, weight: 2 }}
                      />
                    </>
                  )}
                </MapContainer>
              )}
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={handleClose} disabled={submitting} sx={{ color: 'text.secondary' }}>Cancel</Button>
          <Button
            variant="contained" onClick={handleSubmit}
            disabled={submitting || !form.name.trim()}
            sx={{ fontWeight: 700, borderRadius: 2, minWidth: 130 }}
          >
            {submitting
              ? <CircularProgress size={20} color="inherit" />
              : editSite ? 'Save Changes' : 'Create Site'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
