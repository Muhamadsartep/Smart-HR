#!/bin/bash
set -e

# Install root (frontend) dependencies
npm install --prefer-offline

# Install server dependencies
cd server && npm install --prefer-offline
