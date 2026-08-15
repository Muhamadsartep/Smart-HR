/**
 * ProjectSites admin page — view, create, edit, and deactivate project sites.
 * Each site has a name, GPS coordinates, and a geofence radius (metres).
 * An embedded Leaflet map lets admins click to pin coordinates and adjust
 * the radius visually.
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Button, IconButton, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Paper, Chip, CircularProgress, Alert, Tooltip, Slider,
  Card, CardContent, InputAdornment,
} from '@mui/material';
import { MapPin, Plus, Trash2, Pencil, RefreshCw, X, Circle as CircleIcon, Navigation } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents } from 'react-leaflet';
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

// ── Map click handler — child component so it can access map context ──────
function MapClickHandler({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onMapClick(e.latlng.lat, e.latlng.lng) });
  return null;
}

// ── Types ─────────────────────────────────────────────────────────────────
interface ProjectSite {
  id:        string;
  name:      string;
  latitude:  number;
  longitude: number;
  radius:    number;   // metres
  isActive:  boolean;
  createdAt: string;
}

const EMPTY_FORM = { name: '', latitude: '', longitude: '', radius: '200' };
type FormState = typeof EMPTY_FORM;

// Default center: Sulaymaniyah, Kurdistan region
const DEFAULT_CENTER: [number, number] = [35.5599, 45.4329];
const DEFAULT_ZOOM = 12;

export default function ProjectSites() {
  const [sites, setSites]           = useState<ProjectSite[]>([]);
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen]             = useState(false);
  const [editSite, setEditSite]     = useState<ProjectSite | null>(null);
  const [form, setForm]             = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError]   = useState('');
  const [deleting, setDeleting]     = useState<string | null>(null);
  const confirm = useConfirm();

  // ── Derived map pin from form inputs ────────────────────────────────────
  const mapLat = parseFloat(form.latitude)  || null;
  const mapLng = parseFloat(form.longitude) || null;
  const mapRadius = parseFloat(form.radius) || 200;
  const hasValidPin = mapLat !== null && mapLng !== null && !isNaN(mapLat) && !isNaN(mapLng);

  // ── Data loading ────────────────────────────────────────────────────────
  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const data = await projectSitesApi.getAll(true); // admin: include inactive
      setSites(data);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load project sites');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadSites(); }, [loadSites]);

  // ── Modal open/close ─────────────────────────────────────────────────────
  const openCreate = () => {
    setEditSite(null);
    setForm(EMPTY_FORM);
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

  // ── Map click — update lat/lng form fields ───────────────────────────────
  const handleMapClick = (lat: number, lng: number) => {
    setForm(f => ({
      ...f,
      latitude:  lat.toFixed(6),
      longitude: lng.toFixed(6),
    }));
  };

  // ── Form submission ──────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const { name, latitude, longitude, radius } = form;
    if (!name.trim()) { setFormError('Site name is required.'); return; }
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    const rad = parseFloat(radius);
    if (isNaN(lat) || lat < -90  || lat > 90)  { setFormError('Latitude must be between -90 and 90.');  return; }
    if (isNaN(lng) || lng < -180 || lng > 180) { setFormError('Longitude must be between -180 and 180.'); return; }
    if (isNaN(rad) || rad < 10  || rad > 50000) { setFormError('Radius must be between 10 and 50,000 m.'); return; }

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

  // ── Delete (soft) ────────────────────────────────────────────────────────
  const handleDelete = async (site: ProjectSite) => {
    const ok = await confirm();
    if (!ok) return;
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

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
            <MapPin size={28} color="#10b981" />
            Project Sites
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {loading ? '…' : `${sites.length} sites configured — click a site on the map to set GPS coordinates`}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Refresh">
            <IconButton onClick={loadSites} disabled={loading}>
              <RefreshCw size={18} />
            </IconButton>
          </Tooltip>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}
            sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add Project Site
          </Button>
        </Box>
      </Box>

      {/* Summary cards */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        {[
          { label: 'Total Sites',    value: sites.length,                             color: '#6366f1' },
          { label: 'Active',         value: sites.filter(s => s.isActive).length,     color: '#10b981' },
          { label: 'Inactive',       value: sites.filter(s => !s.isActive).length,    color: '#94a3b8' },
        ].map(card => (
          <Card key={card.label} sx={{ borderRadius: 3, minWidth: 140, flex: '0 0 auto' }}>
            <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{card.label}</Typography>
              <Typography variant="h5" sx={{ fontWeight: 800, color: card.color }}>{card.value}</Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      {/* Sites table */}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : sites.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 10 }}>
          <MapPin size={48} color="#cbd5e1" />
          <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 600 }}>No project sites yet</Typography>
          <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>Add your first site to enable GPS geofencing for field workers.</Typography>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add Project Site</Button>
        </Box>
      ) : (
        <Card sx={{ borderRadius: 3, overflow: 'hidden', border: '1px solid #e2e8f0' }}>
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
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <CircleIcon size={13} color="#6366f1" />
                        {site.radius.toLocaleString()}
                      </Box>
                    </TableCell>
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
                        {site.isActive && (
                          <Tooltip title="Deactivate">
                            <IconButton
                              size="small"
                              disabled={deleting === site.id}
                              onClick={() => handleDelete(site)}
                              sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' } }}
                            >
                              {deleting === site.id ? <CircularProgress size={14} /> : <Trash2 size={15} />}
                            </IconButton>
                          </Tooltip>
                        )}
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      )}

      {/* ── Create / Edit Modal ────────────────────────────────────────── */}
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
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, height: { md: 480 } }}>
            {/* ── Left: form fields ────────────────────────────────── */}
            <Box sx={{ p: 3, width: { xs: '100%', md: 300 }, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2.5, borderRight: { md: '1px solid #e2e8f0' } }}>
              <TextField
                fullWidth label="Site Name" size="small"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                disabled={submitting}
                placeholder="e.g. Northern Highway Section A"
              />

              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, mb: 1, display: 'block' }}>
                  GPS Coordinates — click the map to set
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5 }}>
                  <TextField
                    label="Latitude" size="small" fullWidth
                    value={form.latitude}
                    onChange={e => setForm(f => ({ ...f, latitude: e.target.value }))}
                    disabled={submitting}
                    inputProps={{ step: 'any' }}
                    InputProps={{ startAdornment: <InputAdornment position="start"><Navigation size={12} /></InputAdornment> }}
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
                  fullWidth label="Radius (metres)" size="small"
                  value={form.radius}
                  onChange={e => setForm(f => ({ ...f, radius: e.target.value }))}
                  disabled={submitting}
                  type="number"
                  inputProps={{ min: 10, max: 50000 }}
                  sx={{ mt: 1 }}
                />
              </Box>

              {formError && <Alert severity="error" sx={{ fontSize: '0.8rem' }}>{formError}</Alert>}

              <Box sx={{ mt: 'auto' }}>
                <Typography variant="caption" color="text.secondary">
                  💡 Click anywhere on the map to set the site location. Drag the radius slider to adjust the geofence.
                </Typography>
              </Box>
            </Box>

            {/* ── Right: Leaflet map ───────────────────────────────── */}
            <Box sx={{ flex: 1, minHeight: { xs: 300, md: 'auto' } }}>
              {open && (
                <MapContainer
                  key={editSite?.id ?? 'new'}
                  center={hasValidPin ? [mapLat!, mapLng!] : DEFAULT_CENTER}
                  zoom={DEFAULT_ZOOM}
                  style={{ width: '100%', height: '100%', minHeight: 300 }}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapClickHandler onMapClick={handleMapClick} />
                  {hasValidPin && (
                    <>
                      <Marker position={[mapLat!, mapLng!]} />
                      <Circle
                        center={[mapLat!, mapLng!]}
                        radius={mapRadius}
                        pathOptions={{ color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.12 }}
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
            sx={{ fontWeight: 700, borderRadius: 2, minWidth: 120 }}
          >
            {submitting ? <CircularProgress size={20} color="inherit" /> : (editSite ? 'Save Changes' : 'Create Site')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
