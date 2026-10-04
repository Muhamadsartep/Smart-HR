import prisma from './prisma.js';
import bcrypt from 'bcryptjs';

async function main() {
  console.log('🧹 Cleaning existing data...');
  
  // 1. Clean up dependent tables first to avoid foreign key constraint errors
  await prisma.announcement.deleteMany();
  await prisma.performanceReview.deleteMany();
  await prisma.shiftSwap.deleteMany();
  await prisma.shift.deleteMany();
  await prisma.document.deleteMany();
  await prisma.bonus.deleteMany();
  await prisma.recurringDeduction.deleteMany();
  await prisma.salaryIncrease.deleteMany();
  await prisma.payrollHistoryItem.deleteMany();
  await prisma.payrollHistory.deleteMany();
  await prisma.payroll.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.attendanceBreak.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.vehicleAssignment.deleteMany();
  await prisma.vehicleExpense.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.license.deleteMany();
  
  // 2. Clean up core tables
  await prisma.employee.deleteMany();
  await prisma.attendanceSetting.deleteMany();
  await prisma.department.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permissionGroup.deleteMany();
  await prisma.systemSettings.deleteMany();
  await prisma.material.deleteMany();
  await prisma.inventoryCategory.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.shiftTemplate.deleteMany();
  await prisma.projectSite.deleteMany();

  console.log('🔑 Creating SUPER_ADMIN role...');
  const superAdminRole = await prisma.role.create({
    data: {
      name: 'SUPER_ADMIN',
      permissions: [],
      isDefault: false,
      isTenantAdmin: true,
    }
  });

  console.log('🏥 Creating Administration department...');
  const deptAdmin = await prisma.department.create({
    data: {
      name: 'کارگێڕی',
      code: 'ADM'
    },
  });

  console.log('👤 Creating Super Admin employee...');
  const hash = await bcrypt.hash('password123', 10);
  
  await prisma.employee.create({
    data: {
      employeeId: 'GMC-001',
      firstName: 'بەڕێوەبەری',
      lastName: 'سیستەم',
      email: 'admin@gmc.com',
      phone: '07501234567',
      gender: 'پیاو',
      roleId: superAdminRole.id,
      jobTitle: 'بەڕێوەبەری گشتی',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptAdmin.id,
      joiningDate: new Date('2020-01-15'),
      baseSalary: 3500000,
      passwordHash: hash,
      annualLeaveBalance: 21,
      sickLeaveBalance: 10,
      isActive: true,
    },
  });

  console.log('✅ Seed complete!');
  console.log('   🔑 Login: admin@gmc.com / password123');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
