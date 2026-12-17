# Deployment guide (Render + Neon + MongoDB Atlas)

Production setup used for this project:

| Component   | Service                                                   | Plan |
| ----------- | --------------------------------------------------------- | ---- |
| Node.js API | [Render](https://render.com) Web Service                  | Free |
| PostgreSQL  | [Neon](https://neon.tech)                                 | Free |
| MongoDB     | [MongoDB Atlas](https://www.mongodb.com/atlas) M0 cluster | Free |

## 1. PostgreSQL on Neon

1. Sign in to Neon → **New Project** → name `real-estate`, region close to Render (e.g. _AWS Europe Central (Frankfurt)_).
2. Open **Connection Details**, choose the database `neondb` (or create `real_estate`) and copy the connection
   string. It looks like
   `postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.
3. This is your `DATABASE_URL`. SSL is enabled automatically because the URL contains `sslmode=require`.

## 2. MongoDB on Atlas

1. Sign in to Atlas → **Create** a free **M0** cluster (provider AWS, region Frankfurt).
2. **Database Access** → _Add New Database User_ → username + password (role _Read and write to any database_).
3. **Network Access** → _Add IP Address_ → `0.0.0.0/0` (Render's free plan has no fixed outbound IP).
4. **Connect → Drivers → Node.js** and copy the string, then add the database name before `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/real_estate?retryWrites=true&w=majority`.
5. This is your `MONGODB_URI`.

## 3. Run the migrations and the seed once (from your computer)

```bash
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
# put DATABASE_URL, MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD into .env
npm ci
npm run db:migrate            # creates the PostgreSQL tables + MongoDB indexes
npm run db:seed               # administrator + demo data
```

## 4. Web service on Render

**Option A — Blueprint (uses `render.yaml`)**

1. Push the repository to GitLab.
2. Render Dashboard → **New → Blueprint** → connect GitLab → select the repository.
3. Render reads `render.yaml` and asks for the secret values: `DATABASE_URL`, `MONGODB_URI`,
   `ADMIN_EMAIL`, `ADMIN_PASSWORD`. `JWT_SECRET` is generated automatically.

**Option B — manual Web Service**

| Setting           | Value                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime           | Node                                                                                                                                           |
| Build command     | `npm ci --omit=dev && npm run db:migrate`                                                                                                      |
| Start command     | `npm start`                                                                                                                                    |
| Health check path | `/health/live`                                                                                                                                 |
| Environment       | `NODE_ENV=production`, `NODE_VERSION=22`, `TRUST_PROXY=1`, `DATABASE_URL`, `MONGODB_URI`, `JWT_SECRET` (≥ 32 random characters), `CORS_ORIGIN` |

Render runs the build (installs production dependencies and applies migrations), then starts the
server. On every redeploy Render sends `SIGTERM` to the old instance — the app finishes in-flight requests and
closes its database connections (graceful shutdown).

## 5. Check the deployment

```bash
curl https://<your-service>.onrender.com/health          # {"status":"ok", "checks": {"postgres": {"status":"up"}, "mongodb": {...}}}
curl https://<your-service>.onrender.com/api/v1/properties
```

Swagger UI: `https://<your-service>.onrender.com/api-docs`

> The free Render plan puts the service to sleep after 15 minutes without traffic; the first request after
> that can take ~30–60 seconds. Open `/health` a minute before a demo.

## 6. Run with Docker (optional, no cloud accounts needed)

```bash
docker compose up --build
```

This starts PostgreSQL 17, MongoDB 7 and the API on <http://localhost:3000>, applies the migrations and
seeds the administrator `admin@realestate.uz` / `Admin12345`.
