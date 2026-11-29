#!/bin/bash
# Deployment script for MindHive app to fritbjornlabs.com (Click & Build server directory)
set -e

echo "=================================================="
echo "Building MindHive for fritbjornlabs.com production"
echo "Target: Click & Build Directory on Server"
echo "=================================================="

# 1. Install dependencies if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# 2. Run production build
echo "Running Vite build and esbuild server bundle..."
npm run build

echo "=================================================="
echo "Build complete! Production output located in ./dist"
echo "Files ready to publish to fritbjornlabs.com Click & Build directory:"
echo " - dist/ (Static frontend SPA)"
echo " - dist/server.cjs (Compiled Express backend)"
echo "=================================================="
