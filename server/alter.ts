import prisma from './src/prisma.js';
import crypto from 'crypto';

async function main() {
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Vehicle" ADD COLUMN "qrToken" TEXT UNIQUE;`);
    console.log("Successfully added qrToken to Vehicle table.");
  } catch (error) {
    console.log("Alter error (might already exist):", error.message);
  }

  try {
    const vehicles = await prisma.vehicle.findMany({ where: { qrToken: null } });
    for (const v of vehicles) {
      await prisma.vehicle.update({
        where: { id: v.id },
        data: { qrToken: crypto.randomUUID() }
      });
    }
    console.log(`Updated ${vehicles.length} existing vehicles with qrTokens.`);
  } catch(e) {
    console.error("Error updating existing records", e.message);
  } finally {
    process.exit(0);
  }
}
main();
