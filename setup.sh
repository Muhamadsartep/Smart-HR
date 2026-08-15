#!/usr/bin/env bash
# One-shot setup script for a fresh Replit environment.
# Run this after cloning / forking to bring the DB to a working state.
set -e

echo "📦 Installing frontend dependencies..."
npm install

echo "📦 Installing backend dependencies..."
cd server && npm install && cd ..

echo "🗄️  Generating Prisma client..."
cd server && npx prisma generate && cd ..

echo "🗄️  Applying database migrations..."
cd server && npx prisma migrate deploy && cd ..

echo "🌱 Seeding database (admin@admin.com / password)..."
npm run seed

echo ""
echo "✅ Setup complete!"
echo "   Start the app with both workflows:"
echo "   • Frontend (port 5000): npm run dev"
echo "   • Backend  (port 3001): cd server && npm run dev"
