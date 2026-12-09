# Community Connect

The original React/Vite design, connected to an Express 5 API and MongoDB. Includes email/password accounts, editable volunteer profiles, campaign registration, assigned task completion, self-reported attendance, quarter-hour logs, CSV export, persisted campaign views and rule-based insights.

## Deploy on Vercel

Follow [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md) to host the frontend and Express API together on Vercel with MongoDB Atlas. No Docker is needed for deployment. Set `MONGODB_URI` and your site’s `APP_ORIGIN` in Vercel, then deploy.

## Requirements

- Node.js 24.x, npm, and Docker Desktop; or a MongoDB Atlas connection.
- MongoDB **replica set** required: campaign reservations and account activity use transactions. A standalone `mongod` is not sufficient.

## Run locally

From this folder:

```powershell
npm ci
Copy-Item .env.example .env
docker compose up -d --wait
npm run dev:server
```

In a second terminal, in this folder:

```powershell
npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` to port 3001. Use `localhost`, matching `APP_ORIGIN` exactly. Create an account (password: 10–128 characters), complete the profile, join a campaign, then use My dashboard to complete tasks, check in and log hours. Sign out and sign in to verify persistence. Insights use your saved interests, skills and campaign views.

Docker initializes a one-member replica set and persists data in `mongo-data`. Stop it with `docker compose down`; the volume remains. This local database is bound to loopback and has no authentication. Use an authenticated database for deployment.

For Atlas, replace `MONGODB_URI` in `.env` with your Atlas URI and omit Docker. Keep `.env` private. On first API startup, the six supplied campaigns are inserted only if missing; restarting does not reset reservations or user data.

## Tests and build

```powershell
npm test
npm run build
```

`npm test` runs the original frontend logic tests plus API integration tests against an isolated, temporary MongoDB replica set. It never uses `.env` or your development database. First run downloads MongoDB 8.0.16 and requires network access. `npm run test:api` runs only integration tests. If a managed network blocks the binary download, set `MONGOMS_SYSTEM_BINARY` to a compatible local `mongod` executable.

Tests cover login/logout/session expiry, password hashing, validation, cross-origin rejection, profile ownership, registration idempotency, tasks, attendance, hours, insights, persistence across login, concurrent hour limits, concurrent task edits, last-place contention and non-destructive seeding.

Browser workflow test (uses installed Microsoft Edge in headless mode):

```powershell
npm run test:e2e
```

This starts isolated MongoDB, API and Vite instances, exercises the full account-to-impact workflow, checks reload/login persistence and mobile overflow, and saves screenshots under `test-results/`. Set `BROWSER_CHANNEL=chrome` to use an installed Chrome browser instead. Port 5179 must be free.

## Alternative: deploy as a persistent Node server

```powershell
npm run build
$env:NODE_ENV='production'
$env:APP_ORIGIN='https://your-host.example'
npm start
```

Express serves `dist` and `/api` from one origin. Terminate HTTPS at your reverse proxy. Production session cookies are Secure, HttpOnly and SameSite=Strict. Set `MONGODB_URI`, `APP_ORIGIN` and optionally `PORT` through your deployment's secret/environment configuration. The Vercel adapter uses a shared MongoDB authentication rate-limit store. For multiple persistent Node processes, configure that shared store as well; configure proxy trust only for a known proxy topology. Do not expose the development MongoDB container publicly.

## API

All paths start with `/api`. Requests and responses are JSON. Protected routes identify the account from the session cookie; client-supplied account IDs are never accepted. Mutations return the saved account snapshot; failures return `{ "error": "..." }` with a non-2xx status.

| Method | Path | Purpose / body |
| --- | --- | --- |
| GET | `/health` | Database readiness |
| GET | `/campaigns` | Campaign details and current capacity |
| POST | `/auth/register` | `{ email, password }`; creates session |
| POST | `/auth/login` | `{ email, password }`; creates session |
| POST | `/auth/logout` | Revokes session, clears cookie |
| GET | `/me` | Current account, profile, applications, views, logs |
| PUT | `/profile` | `{ name, city, bio, interests, skills, availability }` |
| POST | `/campaigns/:id/views` | Record an authenticated campaign view |
| POST | `/registrations/:id` | Register once; requires profile and capacity |
| PUT | `/registrations/:id/tasks/:index` | `{ completed: boolean }`; zero-based task index |
| PUT | `/registrations/:id/attendance` | `{ attended: boolean }` |
| POST | `/registrations/:id/hours` | `{ hours, note, requestId }`; unique UUID for retry safety |
| GET | `/insights` | Ranked recommendations and participation totals |

The final eight routes require authentication. Profile email follows the account email. Interest, skill and availability values use the frontend's existing allowed lists. Hour increments must be positive multiples of 0.25, and cumulative hours cannot exceed a campaign's allowance. Reusing the same hour `requestId` does not add another log. Transactions protect these rules under concurrent requests.

## Structure and scope

- `src/main.jsx`, `styles.css`: original layouts, illustrations and visual styling; account forms reuse existing classes.
- `src/api.js`: same-origin cookie-authenticated API client; no secrets or tokens in browser storage.
- `server/app.js`: routes, validation, auth, transactions, insights, errors and static serving.
- `server/models.js`: MongoDB users with embedded activity, expiring sessions, campaign inventory.
- `server/seed.js`: idempotent seed from `src/data/campaigns.json`.
- `tests/`: original logic and real-database API tests.

Accounts store salted scrypt password hashes. Sessions store only SHA-256 token hashes and expire after seven days. Exact-origin checks, strict cookies, JSON bodies, request size limits, Helmet and authentication rate limiting provide baseline request protections. Design references: [Express security guidance](https://expressjs.com/en/advanced/best-practice-security/).

This retains the supplied sample campaign dates, public impact figures, and explicitly labeled illustrative community skill chart. Registrations are real database records; the sample campaign listings are not live NGO events. Past sample dates remain registerable for demonstration. Attendance and hours are self-reported, with no organizer approval workflow. Recommendations are transparent scoring rules, not an external AI service. Anonymous views are not persisted. Browser-only legacy profiles are not automatically imported or associated with an email account. Account recovery, email verification, organizer administration, campaign editing and cancellation are outside this implementation.

## Verified in this delivery

Verified locally using Node 26.13.1, MongoDB 8.0.16 and headless Microsoft Edge. Deployment is configured for Vercel Node 24.x; live Atlas/Vercel credentials were not supplied:

- `npm test`: 17 tests passed (logic, API client, real-database integration and Vercel adapter).
- `npm run test:e2e`: full browser workflow passed; no uncaught page errors, and no horizontal overflow at 390px.
- `npm run build`: production bundle passed. React Router's `use client` directives produce harmless bundler warnings.
- `npm ci --dry-run --ignore-scripts`: lockfile validated.
- `npm audit --omit=dev`: zero reported production dependency vulnerabilities.
- Desktop home and mobile dashboard screenshots visually reviewed. Original `src/styles.css` preserved byte-for-byte.
