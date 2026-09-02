import { request } from './api';

export interface Vehicle {
  id: string;
  plateNumber: string;
  model: string;
  year: number | null;
  status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'OUT_OF_SERVICE';
  assignments: VehicleAssignment[];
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

export const vehiclesApi = {
  getAll: () => request<Vehicle[]>('/vehicles'),
  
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
