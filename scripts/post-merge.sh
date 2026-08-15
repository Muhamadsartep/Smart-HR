#!/bin/bash
set -e

# Install root (frontend) dependencies
npm install --prefer-offline

# Install server dependencies and sync DB schema
cd server
npm install --prefer-offline

# Push Prisma schema to DB (idempotent — safe to run on every merge)
npx prisma db push --accept-data-loss

# Seed default data (admin user, roles, etc.) — upserts are idempotent
npm run seed
