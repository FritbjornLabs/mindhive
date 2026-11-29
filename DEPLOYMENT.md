# MindHive Production Deployment Guide for fritbjornlabs.com

## Overview
This guide outlines the updated deployment procedure for publishing the MindHive application live to **fritbjornlabs.com**, specifically targeting the **Click & Build** directory on the production server.

---

## Production Target Directory
- **Domain:** `fritbjornlabs.com`
- **Server Target Path:** **Click & Build** application directory on your hosting environment.

---

## Deployment Steps

### 1. Local Build & Preparation
Ensure your environment variables are set in `.env` (including your valid `GEMINI_API_KEY`), then run the automated deployment build script:

```bash
bash deploy-fritbjornlabs.sh
```

This executes:
1. `npm run build` — compiling the React frontend via Vite and bundling the Express backend (`server.ts`) via esbuild into `dist/server.cjs`.

### 2. File Transfer to Click & Build Directory
Upload the production build artifacts into your server's **Click & Build** directory for `fritbjornlabs.com`:
- **Frontend Static Files:** Transfer contents of `dist/` to the public web root / document root of your Click & Build installation.
- **Backend Server:** Ensure `dist/server.cjs`, `package.json`, and your production `.env` file are placed in the root of the Click & Build Node.js application container/directory.

### 3. Running the Server on Production
In the Click & Build server terminal / Node.js manager:
```bash
npm install --production
npm start
```
*(Or configure PM2 / systemd to keep `node dist/server.cjs` running continuously).*
