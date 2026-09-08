import { request } from './api';

export interface Vehicle {
  id: string;
  plateNumber: string;
  model: string;
  year: number | null;
  status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OUT_OF_SERVICE';
  assignments: VehicleAssignment[];
  qrToken?: string;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastLocationUpdate?: string | null;
}

export interface VehicleAssignment {
  id: string;
  vehicleId: string;
  employeeId: string;
  shiftType: string;
  checkOutTime: string;
  checkInTime: string | null;
  startMileage: number;
  endMileage: number | null;
  notes: string | null;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    employeeId: string;
  };
}

export interface VehicleExpenseItem {
  id: string;
  vehicleId: string;
  expenseType: 'FUEL' | 'MAINTENANCE' | 'FINE' | 'OTHER';
  amount: number;
  date: string;
  description: string | null;
  createdAt: string;
  driver?: {
    id: string;
    firstName: string;
    lastName: string;
    employeeId: string;
    department?: { name: string };
  } | null;
  shiftType?: string | null;
}

export interface VehicleWithDetails extends Vehicle {
  expenses: VehicleExpenseItem[];
}

export const vehiclesApi = {
  getAll: () => request<Vehicle[]>('/vehicles'),
  
  getById: (id: string) => request<VehicleWithDetails>(`/vehicles/${id}`),

  scanVehicle: (qrToken: string) => request<Vehicle>(`/vehicles/scan/${qrToken}`),

  getActiveLocations: () => request<Vehicle[]>('/vehicles/locations'),

  updateLocation: (vehicleId: string, latitude: number, longitude: number) => 
    request<{success: boolean}>('/vehicles/location', {
      method: 'POST',
      body: JSON.stringify({ vehicleId, latitude, longitude })
    }),

  create: (data: { plateNumber: string; model: string; year?: number; status?: string }) => 
    request<Vehicle>('/vehicles', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
    
  assign: (data: { vehicleId: string; employeeId: string; shiftType: string; startMileage: number; notes?: string }) =>
    request<{ assignment: VehicleAssignment; vehicle: Vehicle }>('/vehicles/assign', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
    
  returnVehicle: (data: { assignmentId: string; endMileage: number; notes?: string }) =>
    request<{ assignment: VehicleAssignment; vehicle: Vehicle }>('/vehicles/return', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
    
  addExpense: (data: { vehicleId: string; expenseType: string; amount: number; date: string; description?: string }) =>
    request<any>('/vehicles/expense', {
      method: 'POST',
      body: JSON.stringify(data)
    })
};
