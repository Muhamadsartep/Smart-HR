import prisma from './src/prisma.js';

async function main() {
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Employee" ADD COLUMN "canDriveFleet" BOOLEAN NOT NULL DEFAULT false;`);
    console.log("Successfully added canDriveFleet field to Employee table.");
  } catch (error) {
    console.log("Alter error (might already exist):", error.message);
  } finally {
    process.exit(0);
  }
}
main();
