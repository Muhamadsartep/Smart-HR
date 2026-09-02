import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Card, CardContent, Button, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField,
  MenuItem, Table, TableBody, TableCell, TableHead, TableRow,
  Paper, TableContainer, CircularProgress, Autocomplete
} from '@mui/material';
import { vehiclesApi, Vehicle } from '../services/vehiclesApi';
import { employeesApi } from '../services/api';
import { toast } from 'sonner';

export default function FleetManagement() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<any[]>([]);

  // Dialog states
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  
  // Forms
  const [newVehicle, setNewVehicle] = useState({ plateNumber: '', model: '', year: '' });
  const [assignForm, setAssignForm] = useState({ employeeId: '', shiftType: 'DAY', startMileage: '' });
  const [returnForm, setReturnForm] = useState({ endMileage: '' });
  const [expenseForm, setExpenseForm] = useState({ expenseType: 'FUEL', amount: '', date: new Date().toISOString().split('T')[0], description: '' });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [vData, eData] = await Promise.all([
        vehiclesApi.getAll(),
        employeesApi.getAll()
      ]);
      setVehicles(vData);
      setEmployees(eData);
    } catch (error) {
      toast.error('Failed to load fleet data');
    } finally {
      setLoading(false);
    }
  };

  const handleAddVehicle = async () => {
    try {
      await vehiclesApi.create({
        plateNumber: newVehicle.plateNumber,
        model: newVehicle.model,
        year: newVehicle.year ? parseInt(newVehicle.year, 10) : undefined
      });
      toast.success('Vehicle added successfully');
      setAddDialogOpen(false);
      setNewVehicle({ plateNumber: '', model: '', year: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to add vehicle');
    }
  };

  const handleAssign = async () => {
    if (!selectedVehicle) return;
    try {
      await vehiclesApi.assign({
        vehicleId: selectedVehicle.id,
        employeeId: assignForm.employeeId,
        shiftType: assignForm.shiftType,
        startMileage: parseInt(assignForm.startMileage, 10)
      });
      toast.success('Vehicle assigned');
      setAssignDialogOpen(false);
      setAssignForm({ employeeId: '', shiftType: 'DAY', startMileage: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to assign vehicle');
    }
  };

  const handleReturn = async () => {
    if (!selectedVehicle) return;
    const assignmentId = selectedVehicle.assignments?.[0]?.id;
    if (!assignmentId) return;
    try {
      await vehiclesApi.returnVehicle({
        assignmentId,
        endMileage: parseInt(returnForm.endMileage, 10)
      });
      toast.success('Vehicle returned');
      setReturnDialogOpen(false);
      setReturnForm({ endMileage: '' });
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to return vehicle');
    }
  };

  const handleExpense = async () => {
    if (!selectedVehicle) return;
    try {
      await vehiclesApi.addExpense({
        vehicleId: selectedVehicle.id,
        expenseType: expenseForm.expenseType,
        amount: parseFloat(expenseForm.amount),
        date: expenseForm.date,
        description: expenseForm.description
      });
      toast.success('Expense recorded');
      setExpenseDialogOpen(false);
      setExpenseForm({ expenseType: 'FUEL', amount: '', date: new Date().toISOString().split('T')[0], description: '' });
    } catch (error: any) {
      toast.error(error.message || 'Failed to add expense');
    }
  };

  if (loading) return <Box p={4} display="flex" justifyContent="center"><CircularProgress /></Box>;

  return (
    <Box p={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" fontWeight="bold">بەڕێوەبردنی ئۆتۆمبێلەکان (Fleet Management)</Typography>
        <Button variant="contained" onClick={() => setAddDialogOpen(true)}>زیادکردنی ئۆتۆمبێل</Button>
      </Box>

      <TableContainer component={Paper}>
        <Table>
          <TableHead sx={{ bgcolor: 'grey.100' }}>
            <TableRow>
              <TableCell>ژمارەی تابلۆ</TableCell>
              <TableCell>مۆدێل</TableCell>
              <TableCell>دۆخ</TableCell>
              <TableCell>تەسلیمکردنی ئێستا</TableCell>
              <TableCell align="right">کردارەکان</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {vehicles.map(v => {
              const currentAssign = v.assignments?.[0];
              return (
                <TableRow key={v.id}>
                  <TableCell sx={{ fontWeight: 'bold' }}>{v.plateNumber}</TableCell>
                  <TableCell>{v.model} {v.year ? `(${v.year})` : ''}</TableCell>
                  <TableCell>
                    <Chip 
                      label={v.status} 
                      color={v.status === 'AVAILABLE' ? 'success' : v.status === 'IN_USE' ? 'warning' : 'error'} 
                      size="small" 
                    />
                  </TableCell>
                  <TableCell>
                    {currentAssign ? `${currentAssign.employee?.firstName} ${currentAssign.employee?.lastName}` : '—'}
                  </TableCell>
                  <TableCell align="right">
                    {v.status === 'AVAILABLE' && (
                      <Button size="small" onClick={() => { setSelectedVehicle(v); setAssignDialogOpen(true); }}>Assign</Button>
                    )}
                    {v.status === 'IN_USE' && (
                      <Button size="small" color="secondary" onClick={() => { setSelectedVehicle(v); setReturnDialogOpen(true); }}>Return</Button>
                    )}
                    <Button size="small" color="info" onClick={() => { setSelectedVehicle(v); setExpenseDialogOpen(true); }}>Expense</Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {vehicles.length === 0 && (
              <TableRow><TableCell colSpan={5} align="center">هیچ ئۆتۆمبێلێک نەدۆزرایەوە</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Add Dialog */}
      <Dialog open={addDialogOpen} onClose={() => setAddDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>زیادکردنی ئۆتۆمبێلی نوێ</DialogTitle>
        <DialogContent>
          <Box display="flex" flexDirection="column" gap={2} mt={1}>
            <TextField label="ژمارەی تابلۆ" value={newVehicle.plateNumber} onChange={e => setNewVehicle({...newVehicle, plateNumber: e.target.value})} fullWidth />
            <TextField label="مۆدێل" value={newVehicle.model} onChange={e => setNewVehicle({...newVehicle, model: e.target.value})} fullWidth />
            <TextField label="ساڵ (ئارەزوومەندانە)" type="number" value={newVehicle.year} onChange={e => setNewVehicle({...newVehicle, year: e.target.value})} fullWidth />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddDialogOpen(false)}>هەڵوەشاندنەوە</Button>
          <Button variant="contained" onClick={handleAddVehicle}>پاشەکەوتکردن</Button>
        </DialogActions>
      </Dialog>

      {/* Assign Dialog */}
      <Dialog open={assignDialogOpen} onClose={() => setAssignDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>تەسلیمکردنی ئۆتۆمبێل: {selectedVehicle?.plateNumber}</DialogTitle>
        <DialogContent>
          <Box display="flex" flexDirection="column" gap={2} mt={1}>
            <Autocomplete
              options={employees}
              getOptionLabel={(e) => `${e.firstName} ${e.lastName}`}
              value={employees.find(e => e.id === assignForm.employeeId) || null}
              onChange={(_, newValue) => setAssignForm({ ...assignForm, employeeId: newValue ? newValue.id : '' })}
              renderInput={(params) => <TextField {...params} label="کارمەند" fullWidth />}
            />
            <TextField select label="جۆری شەفت" value={assignForm.shiftType} onChange={e => setAssignForm({...assignForm, shiftType: e.target.value})} fullWidth>
              <MenuItem value="DAY">شەفتی ڕۆژ</MenuItem>
              <MenuItem value="NIGHT">شەفتی شەو</MenuItem>
            </TextField>
            <TextField label="کیلۆمەترژمێری سەرەتا" type="number" value={assignForm.startMileage} onChange={e => setAssignForm({...assignForm, startMileage: e.target.value})} fullWidth />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAssignDialogOpen(false)}>هەڵوەشاندنەوە</Button>
          <Button variant="contained" onClick={handleAssign}>تەسلیمکردن</Button>
        </DialogActions>
      </Dialog>

      {/* Return Dialog */}
      <Dialog open={returnDialogOpen} onClose={() => setReturnDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Return Vehicle: {selectedVehicle?.plateNumber}</DialogTitle>
        <DialogContent>
          <Box display="flex" flexDirection="column" gap={2} mt={1}>
            <TextField label="End Mileage" type="number" value={returnForm.endMileage} onChange={e => setReturnForm({...returnForm, endMileage: e.target.value})} fullWidth />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReturnDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleReturn}>Return</Button>
        </DialogActions>
      </Dialog>

      {/* Expense Dialog */}
      <Dialog open={expenseDialogOpen} onClose={() => setExpenseDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>زیادکردنی خەرجی: {selectedVehicle?.plateNumber}</DialogTitle>
        <DialogContent>
          <Box display="flex" flexDirection="column" gap={2} mt={1}>
            <TextField select label="جۆری خەرجی" value={expenseForm.expenseType} onChange={e => setExpenseForm({...expenseForm, expenseType: e.target.value})} fullWidth>
              <MenuItem value="FUEL">سووتەمەنی (بەنزین)</MenuItem>
              <MenuItem value="MAINTENANCE">Maintenance</MenuItem>
              <MenuItem value="FINE">Fine</MenuItem>
              <MenuItem value="OTHER">Other</MenuItem>
            </TextField>
            <TextField label="بڕی پارە" type="number" value={expenseForm.amount} onChange={e => setExpenseForm({...expenseForm, amount: e.target.value})} fullWidth />
            <TextField label="بەروار" type="date" value={expenseForm.date} onChange={e => setExpenseForm({...expenseForm, date: e.target.value})} fullWidth InputLabelProps={{ shrink: true }} />
            <TextField label="تێبینی (ئارەزوومەندانە)" multiline rows={3} value={expenseForm.description} onChange={e => setExpenseForm({...expenseForm, description: e.target.value})} fullWidth />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExpenseDialogOpen(false)}>هەڵوەشاندنەوە</Button>
          <Button variant="contained" onClick={handleExpense}>پاشەکەوتکردن</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
