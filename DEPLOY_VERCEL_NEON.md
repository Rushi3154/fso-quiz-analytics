# Free 24/7 Deployment Guide (Vercel + Neon PostgreSQL)

This setup hosts the React frontend and Express API 24/7 on **Vercel (Free Hobby)** backed by **Neon (Free PostgreSQL)**—no manual server startup required and up to ~10 friends can create independent accounts with **Name + 6-digit passcode**.

---

## Step 1: Create a Free Neon PostgreSQL Database
1. Sign up at [neon.tech](https://neon.tech) (free, no credit card needed).
2. Create a new project (e.g., `fso-quiz-app`) and copy your **Connection String** (`postgresql://...`).

## Step 2: Push the Schema & Seed All 12,749 Questions Once
In PowerShell inside `c:\Material\Experiments\Test series`:

```powershell
$env:DATABASE_URL="YOUR_NEON_POSTGRES_CONNECTION_STRING"
npm run neon:setup
```

This pushes [server/prisma/schema.postgres.prisma](server/prisma/schema.postgres.prisma) to Neon and seeds all 3 master quizzes (12,749 questions + images).

*(To keep working locally offline with SQLite afterwards, run `npm run dev:local`.)*

## Step 3: Push Code to GitHub
```powershell
git init
git add .
git commit -m "Initial FSO Quiz & Analytics deploy"
```
Create a new repository on GitHub and push `main`. (`.gitignore` already excludes `node_modules/`, `server/.env`, and local `dev.db`.)

## Step 4: Deploy on Vercel (Free)
1. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repository.
2. Vercel reads [vercel.json](vercel.json) automatically.
3. Under **Environment Variables**, add:
   - `DATABASE_URL` = your Neon PostgreSQL connection string
   - `JWT_SECRET` = any long random secret string (e.g. 32+ characters)
4. Click **Deploy**.

Once deployed, share your `https://<project>.vercel.app` URL with your friends!

---

## Running Completely Offline on Your PC
```powershell
npm run dev:local
```
Open `http://localhost:5173`.
