# Deploy Community Connect on Vercel + MongoDB Atlas

Docker is not needed for deployment. This project hosts React and the Express API in one Vercel project. MongoDB Atlas stores accounts and activity. Your MongoDB website account is separate from the database user that the app needs.

## 1. Prepare Atlas

1. Create a cluster/database deployment in Atlas if you have only created an account so far.
2. Under Database Access, create a database user with a strong password and `readWrite` access to the `community_connect` database. The app creates collections and indexes on its first successful API request.
3. Open Connect → Drivers → Node.js and copy the connection string. Replace the password placeholder, and add `community_connect` after the host's `/`, before `?`:

   ```text
   mongodb+srv://DATABASE_USER:ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/community_connect?retryWrites=true&w=majority
   ```

   Use your actual Atlas hostname. URL-encode special characters in the username/password (for example `@` becomes `%40`). Do not paste credentials into chat or commit them to Git.
4. Configure Atlas Network Access to allow connections from your Vercel deployment. Allowing only your laptop's IP will not allow Vercel. If using Vercel static outbound IPs, allow those IPs. For a demo without static outbound IPs, Atlas's `0.0.0.0/0` entry permits connections from any IP and still requires database credentials; this broadens exposure, so use a strong database password and restrict the list when your hosting setup supports it.

## 2. Import the project into Vercel

1. Extract `community-connect-vercel.zip`.
2. Put the contents of its `community-connect` folder into your GitHub repository. Do not upload `node_modules`, `.env`, local database files or ZIP archives.
3. In Vercel, choose Add New → Project and import that repository.
4. Set Root Directory to the folder containing **both `package.json` and `vercel.json`**. If your repository contains a `community-connect` subfolder, select that subfolder.
5. Use these build settings (already specified by the project):

   | Setting | Value |
   | --- | --- |
   | Framework preset | Vite |
   | Node.js | 24.x |
   | Install command | `npm ci` |
   | Build command | `npm run build` |
   | Output directory | `dist` |

6. Add the following project environment variables before deployment:

   | Variable | Value |
   | --- | --- |
   | `MONGODB_URI` | Your complete Atlas connection string; mark sensitive |
   | `APP_ORIGIN` | Your final site origin, e.g. `https://community-connect.vercel.app` |

   Do not set `PORT` on Vercel. Do not prefix either variable with `VITE_`. The database URI must stay on the server. Vercel supplies the deployment URL automatically, so `APP_ORIGIN` can be added after the first deployment if the final domain is not yet known. Set it when adding a custom domain, then redeploy.
7. Deploy. API initialization happens on the first API request, not during the frontend build. The supplied six campaigns are inserted without replacing existing data.

Keep Preview and Production environment values separate. Use another Atlas database name (for example `community_connect_preview`) for Preview if you enable preview deployments. Each preview accepts its own exact Vercel deployment origin; arbitrary `*.vercel.app` sites are not allowed.

## 3. Confirm the deployment

1. Open `https://YOUR_DOMAIN/api/health` — it should return `{"ok":true}`.
2. Open `https://YOUR_DOMAIN/api/campaigns` — it should return six campaigns initially.
3. Open the website, create a Community Connect account and complete your volunteer profile.
4. Join a campaign, tick a task, check in and log hours.
5. Reload and sign out/in. Your activity should remain saved.

Local accounts are not uploaded to Atlas automatically. Create a new account on the deployed website. The frontend still uses the original hash URLs such as `/#/dashboard`.

## Troubleshooting

- **Build passes but site says database unavailable / `/api/health` returns 503:** inspect Vercel Function logs; check `MONGODB_URI`, database-user password, Atlas cluster availability and Atlas Network Access. Redeploy after changing environment variables.
- **API returns HTML or 404:** confirm the Vercel root directory contains `api/index.js` and `vercel.json`, and that the checked-in routing configuration has not been overridden.
- **Origin not allowed:** set `APP_ORIGIN` to the exact HTTPS site origin, with no page path, then redeploy. Custom domains need this setting.
- **Sign-in fails:** use a Community Connect account, not your Vercel/Atlas login. Preview and Production may use different databases.
- **Too many attempts:** authentication is limited to 30 requests per client IP per 15-minute fixed window, shared across function instances.

## Implementation

`api/index.js` exports the Express app for a Vercel Function. `vercel.json` sends `/api/*` requests there and serves the Vite build separately. `server/database.js` shares an in-flight database connection and initialization within each warm function instance, with a small connection pool. Sessions, application data, reservations and authentication rate limits live in Atlas. The function does not start a listening server or write persistent files. Secure cookies use the same origin as the frontend.

Run `npm test`, `npm run test:e2e` and `npm run build` locally to verify the code. Vercel adapter tests cover concurrent initialization, warm connections, sessions across instances, exact-origin checks, shared throttling and temporary database failures. A live Vercel/Atlas deployment still requires your project environment values and the checks above.

References: [Vite and Vercel Functions](https://vercel.com/docs/frameworks/frontend/vite), [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json), [Vercel client IP headers](https://vercel.com/docs/headers/request-headers), [MongoDB Atlas network access](https://www.mongodb.com/docs/atlas/security/ip-access-list/).
