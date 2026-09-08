import { updateEmployeeSchema } from './server/src/schemas/index.js';

const payload = {
  firstName: "Test",
  lastName: "User",
  email: "test@example.com",
  phone: "",
  address: "",
  permissionGroupId: null,
  isAttendanceExempt: false,
  canDriveFleet: true,
};

const result = updateEmployeeSchema.safeParse(payload);
if (!result.success) {
  console.error(JSON.stringify(result.error.errors, null, 2));
  process.exit(1);
} else {
  console.log("Validation successful");
}
