import prisma from './src/prisma.js';

async function clearHistory() {
  console.log('Clearing PayrollHistoryItem and PayrollHistory records...');
  try {
    const deletedItems = await prisma.payrollHistoryItem.deleteMany({});
    console.log(`Deleted ${deletedItems.count} PayrollHistoryItem records.`);

    const deletedHistory = await prisma.payrollHistory.deleteMany({});
    console.log(`Deleted ${deletedHistory.count} PayrollHistory records.`);

    console.log('✅ Payroll history cleared successfully! Clean slate ready.');
  } catch (error) {
    console.error('❌ Error clearing payroll history:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

clearHistory();
