import prisma from './src/prisma.js';

async function main() {
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Vehicle" ADD COLUMN "currentLatitude" DOUBLE PRECISION;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Vehicle" ADD COLUMN "currentLongitude" DOUBLE PRECISION;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Vehicle" ADD COLUMN "lastLocationUpdate" TIMESTAMP(3);`);
    console.log("Successfully added location fields to Vehicle table.");
  } catch (error) {
    console.log("Alter error (might already exist):", error.message);
  } finally {
    process.exit(0);
  }
}
main();
