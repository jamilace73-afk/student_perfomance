# Student Academic Performance Analyzer — System Guide

This guide describes account creation, the Super Admin, monitoring Admin, and user panels, activity auditing, system structure, and deployment.

## 1. What the system does

The Student Academic Performance Analyzer uses a static HTML/CSS/JavaScript frontend hosted on GitHub Pages and Supabase for authentication, role checks, Edge Functions, and shared class data.

The application has three roles:

| Role | How to get an account | Available view |
|---|---|---|
| Super Admin | The project owner promotes one confirmed account in Supabase. There are no default credentials. | Full class management, Admin invitations and approvals, and the activity log |
| Admin | An account requests Admin access during signup and a Super Admin approves it, or a Super Admin sends an invitation. | Read-only activity monitor; cannot view or change student/class data |
| User | Anyone can register with a username, email, and password. | Read-only class metrics and student averages, letter grades, and support status |

All roles can sign in with their email or username. Public signup always creates a `user` account. An Admin-access request remains a user request until a Super Admin approves it after email confirmation. The user panel displays **class-wide** results. It is not linked to an individual student account.

## 2. Important security and data limits

Supabase Auth verifies accounts, while Postgres row-level security (RLS) enforces permissions on shared data:

- The Supabase publishable/anon key in the frontend is public by design. RLS and database grants must remain enabled.
- The service-role key is privileged and must remain in the Supabase Edge Function runtime. Never put it in `app-config.js`, GitHub Actions variables, or browser code.
- Roles are stored in trusted Supabase `app_metadata`, not user-editable metadata. Only a Super Admin can invite or approve Admin accounts.
- Users can read the class only through a database function that returns names and calculated averages; it does not return the raw score arrays. Users cannot write the class state.
- Only Super Admins can read or write the full shared class state.
- Monitoring Admins can view user sign-ins, class-result views, and administrative changes, but cannot read class data or modify accounts/classes.
- Activity logs contain usernames, event types, and timestamps, never passwords or raw score arrays. Logs are retained for 90 days and then deleted by a scheduled database job.
- User records and student records are shared across devices through Supabase. Email confirmation, SMTP, password rules, Auth redirect allowlists, and database RLS must be configured before production use.
- This user panel shows class-wide results and does not provide per-student privacy boundaries.

Review school/institution privacy, retention, access, and consent requirements before entering real student data. GitHub Pages is a public static host; do not commit private credentials or student records.

## 3. Main features and how to use them

### Sign in and sign out

1. Open the configured HTTPS site or the local `http://localhost` development site.
2. Enter an email address or username and password.
3. Supabase verifies the password and returns a session containing a trusted role claim.
4. Super Admin sessions open the management dashboard, Admin sessions open the monitoring dashboard, and user sessions open class results.
5. Select **Sign out** to return to the login page.

Supabase Auth stores and refreshes the browser session. The frontend displays a role-specific panel, but database policies—not hidden UI—are what protect data.

### Register a user account

1. Select **Create a user account** on the login screen.
2. Enter a 3–30 character username, email address, and password of at least 12 characters.
3. Select **Create account**.
4. Open the confirmation email and follow the link if email confirmation is enabled.
5. Sign in with the email or username and the password.

When signing up locally, keep the local server running until confirmation is complete. Open the email link on the same computer and use the same local address (`localhost` or `127.0.0.1`) that you used to register. If you open it on another device, `localhost` refers to that other device.

The database trigger creates the profile and assigns the trusted `user` role. The signup form never accepts a role field.

To request Admin access, choose **Request an admin account** on the login page. This still creates a user account. The request remains pending until a Super Admin approves it after the email address is confirmed.

### Bootstrap the first Super Admin

There are no built-in/default Super Admin credentials. A Supabase project owner must:

1. Register the account through the user signup form and confirm its email.
2. In the Supabase SQL Editor, update only that confirmed account's `auth.users.raw_app_meta_data` with `{"role":"super_admin"}`. Use the example SQL in the Supabase setup section below, replacing the email.
3. Verify that exactly one account was updated.
4. Sign out and sign back in so the new session token contains the Super Admin role.

Existing `admin` accounts become monitoring-only after the role migration. The project owner must promote the intended owner account to `super_admin` to restore management controls.

### Review or invite an administrator

1. Sign in as a Super Admin.
2. To review a public request, open **Admin access requests** and select **Approve** or **Reject**. Approval is blocked until the account email is confirmed. An approved account receives the monitoring-only Admin role; they must sign out and back in to refresh their role token.
3. To invite an Admin directly, expand **Invite an administrator**, enter the username and email, then select **Invite administrator**.
4. Supabase emails the invitee a setup link.

The Edge Functions independently verify the caller's trusted Super Admin role before they can assign `admin`. Configure SMTP and redirect URLs so confirmation and invitation messages can be delivered.

### Monitor activity

Monitoring Admins and Super Admins can view the activity log. It records successful user sign-ins, user class-result views, class-data changes, Admin access requests/reviews, and Admin invitations. It does not record passwords, raw score arrays, or detailed browsing history. Records older than 90 days are deleted daily.

### Admin functions

- **Add student:** Enter a name and one or more scores, then select **Add student**. Scores can be separated by commas, semicolons, or spaces.
- **Edit student:** Select **Edit** beside a student, update the fields, then select **Update student**. **Cancel** exits edit mode.
- **Remove student:** Select **Remove** and confirm the prompt.
- **Passing score:** Enter a whole number from 0 to 100. Students whose average is lower are marked as needing support.
- **Load sample class:** Replaces the current roster with example data after confirmation and sets the passing score to 70.
- **Clear class:** Removes all students after confirmation.
- **Sort roster:** Select Name, Average, Letter, or Status. Select the same header again to reverse the sort direction.
- **Download CSV:** Downloads `class-performance.csv` with each student's name, scores, average, letter grade, and support status.
- **Install app:** On supported browsers and secure origins, use the install prompt to add the PWA to the device.

### User functions

The read-only user panel shows:

- Class average, median, and pass rate.
- The configured passing score and number of students.
- Each student's average, letter grade, and support status.

It does not include editing, sorting, sample-data, clearing, or CSV controls.

## 4. Grade and class calculations

### Student average

The app adds all scores for a student, divides by the number of scores, and rounds the result to one decimal place.

```text
average = sum(scores) / number_of_scores
```

### Letter grade

| Letter | Average |
|---|---:|
| A | 90 or higher |
| B | 80 to below 90 |
| C | 70 to below 80 |
| D | 60 to below 70 |
| F | Below 60 |

### Support status

A student needs support if their average is below the class passing score. The passing score does not alter the fixed letter-grade ranges.

### Class summary

- **Class average:** Mean of all student averages.
- **Median:** Middle student average, or the mean of the two middle averages when there is an even number of students.
- **Highest / Lowest:** Highest and lowest student averages.
- **Pass rate:** Percentage of students whose average meets or exceeds the passing score.
- **Grade spread:** Count of students in each letter-grade band.

## 5. Project files and responsibilities

| File | Purpose |
|---|---|
| `index.html` | Login, user signup, Admin-access request form, role dashboards, audit log, and approval list |
| `styles.css` | Responsive layout, forms, panels, tables, hidden views, and visual states |
| `app.js` | Supabase Auth flows, role-based dashboards, event handlers, calculations, rendering, sorting, and CSV export |
| `database.js` | Shared Supabase state reads/writes, validation, legacy local-data migration, and default state |
| `app-config.js` | Local placeholder config for the Supabase project URL and public key |
| `service-worker.js` | PWA resource caching and offline fallback behavior |
| `manifest.webmanifest` | Installed-app name, icon, start page, display mode, and colors |
| `icon.svj.jpeg` | App icon and page background |
| `launch_app.bat` | Starts a local Python server and opens the app through localhost |
| `.github/workflows/pages.yml` | GitHub Actions workflow for publishing the static site to GitHub Pages |
| `supabase/migrations/*.sql` | Roles, shared class, RLS, Admin requests, audit events, retention, and login rate limits |
| `supabase/functions/username-login/` | Username-to-email sign-in with a server-side attempt limit |
| `supabase/functions/create-admin/` | Super-Admin-verified invitation and role assignment |
| `supabase/functions/review-admin-request/` | Super-Admin-verified Admin request approval or rejection |
| `README.md` | Project overview and quick setup/deployment notes |
| `SYSTEM_GUIDE.md` | Full feature, function, usage, development, and deployment guide |

### Important JavaScript functions

**In `app.js`:**

- `initializeAuth()` validates configuration, initializes the Supabase client, and restores a session.
- `enterApplication(session)` reads the trusted role claim and loads only data permitted for that role.
- The login handlers sign in with email or username; public signup creates user-only accounts and may submit an Admin-access request.
- The Super Admin handlers call protected invitation and request-review Edge Functions.
- The Admin monitor loads only permitted activity records; it never loads class state.
- `loadAuditLog()` and `loadAdminRequests()` render the retained activity events and pending access requests.
- `saveState(nextState)` writes proposed changes to Supabase and updates the UI only after a successful save.
- `readStudentForm()` validates a student name and score values before saving.
- `studentAverage(student)`, `letterFor(average)`, and `needsSupport(average)` calculate performance.
- `analyzedStudents()` adds calculated averages, grades, and support flags to student records.
- `sortedStudents(students)` sorts by the selected roster column.
- `classStats(students)` calculates class-level statistics.
- `render()` updates the dashboards and roster after state changes.
- `renderSummary(students)` and `renderUserPanel(students)` populate the admin and user summaries.
- `renderRoster(students)` creates the editable admin roster.
- `renderUserPanel(students)` renders the safe class results returned for a user session.
- `downloadCsv()` and `csvEscape(value)` create a correctly escaped CSV download.

**In `database.js`:**

- `loadSharedState(client, role)` loads full class data only for Super Admins or calls the sanitized, audited user RPC for users.
- `createSharedState(state, client)` creates the shared row once without overwriting a row another admin initialized.
- `saveSharedState(state, client)` saves Super Admin changes through Supabase RLS.
- `loadState()` reads and normalizes old browser-local data for the optional import flow.
- `openDatabase()` opens the legacy IndexedDB database only for that import.
- `freshState()` provides a clean default state.
- `normalizeState(saved)` validates stored records and supplies safe defaults.

**Supabase migration and Edge Functions:**

- `20261209180000_accounts_and_shared_class.sql` creates profiles, the shared class-state row, RLS policies, a signup trigger, the sanitized user-results function, and username-login rate-limit storage.
- `20261209220000_role_hierarchy_and_audit.sql` adds the Super Admin role, monitoring Admin role permissions, Admin requests, activity logs, and 90-day cleanup.
- `username-login` maps a username to its auth email through a privileged server query and delegates password verification to Supabase Auth.
- `create-admin` verifies the current authenticated user's trusted `app_metadata.role` is `super_admin` before inviting an Admin.
- `review-admin-request` verifies the Super Admin role, then atomically reviews a confirmed account's request and assigns the monitoring-only `admin` role.
- `supabase/config.toml` disables gateway JWT verification only for username-login. Admin-related functions keep JWT verification enabled and check the caller's trusted role again.

**In `service-worker.js`:**

- The install handler caches the app resources.
- The activate handler removes older app cache versions.
- The fetch handler caches only same-origin, unauthenticated static requests; it bypasses Supabase/API traffic so authenticated responses are not stored in the app cache.
- Static app files can load from cache offline, but sign-in and shared data require a network connection.

## 6. Data storage

The shared class is stored as one JSONB row in Supabase `public.class_state`:

- Super Admin sessions read and write the full state, including score arrays.
- User sessions call `get_shared_class_for_user()`, which returns names and calculated averages without raw score arrays and records the result view.
- Monitoring Admin sessions cannot read `class_state`.
- RLS permits direct full-row reads and all writes only to Super Admins.
- Supabase Auth stores credentials. `public.profiles` stores each user's unique username and auth ID, not passwords.
- `public.admin_access_requests` holds pending/reviewed Admin requests; only Super Admins can read it.
- `public.audit_logs` stores sign-in, result-view, and administrative activity. Monitoring Admins and Super Admins can read it; the daily scheduled job removes records older than 90 days.
- Username-login rate-limit counters are only accessible to the service role.

The former `student-performance-analyzer-db` IndexedDB and localStorage records are retained only for an administrator-confirmed one-time import. They are no longer the shared source of truth. The importer checks that the shared class is empty and inserts, rather than overwrites, the data. The original browser-local records are not deleted.

## 7. How the system is built

This section describes the system's implementation process and how to work on it; it does not claim that the project uses a compilation or bundling pipeline.

1. **Choose the architecture:** Keep the frontend static but use Supabase Auth/Postgres/Edge Functions for shared accounts and data; GitHub Pages alone cannot run authentication logic.
2. **Create the interface:** Use `index.html` for email/username sign-in, user registration, Admin-access requests, Super Admin controls, the activity monitor, and read-only class results.
3. **Add presentation:** Use `styles.css` for responsive layouts and consistent visual states.
4. **Create backend schema and permissions:** Apply both Supabase migrations for profiles, role claims, shared class storage, sanitized user reads, Admin requests, audit logs, retention, and RLS.
5. **Implement auth endpoints:** Deploy the username-login, create-admin, and review-admin-request Edge Functions. Keep privileged keys in Supabase only.
6. **Connect the frontend:** Configure the public project URL/key, initialize Supabase Auth, and use authenticated queries for shared data.
7. **Enforce role boundaries:** Assign `user` on public signup, bootstrap one Super Admin as project owner, require Super Admin approval for Admin requests, and keep Admins read-only.
8. **Preserve old local data:** Offer an explicit one-time import without overwriting a shared class another admin already created.
9. **Add PWA support and deployment:** Cache the static resources and configure the Pages workflow with public Supabase repository variables.
10. **Validate:** Test registration, email confirmation, role isolation, Admin requests/approvals, audit logging, Super Admin-only RLS writes, shared data from another browser, calculations, and mobile layouts.

The frontend has no bundler. It loads the Supabase JavaScript client from jsDelivr. Supabase CLI is needed to apply migrations and deploy Edge Functions; Python 3 is needed only for the Windows local launcher.

## 8. Run the application locally

### Windows launcher

1. Set the Supabase project URL and publishable/anon key in `app-config.js`.
2. Install Python 3 if it is not already available.
3. Double-click `launch_app.bat`. It starts a server bound to `127.0.0.1:8000` and opens `http://127.0.0.1:8000/`.
4. Keep the command window open while using the app. Close it to stop the server.

### Run from VS Code or PowerShell

If Python is installed, open PowerShell in the project folder:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000` or `http://127.0.0.1:8000`. Add both `http://localhost:8000/**` and `http://127.0.0.1:8000/**` to Supabase Auth's allowed redirect URLs. Stop the server with Ctrl+C. Opening `index.html` as a `file://` URL is not supported for authentication.

## 9. Publish to GitHub Pages

### Configure the Supabase project

1. Create a Supabase project and save its project URL, publishable/anon key, and project reference.
2. In the Supabase Auth settings:
   - Enable email confirmations.
   - Set the minimum password length to 12.
   - Set the Site URL to `https://jamilace73-afk.github.io/student_perfomance/`.
   - Add `https://jamilace73-afk.github.io/student_perfomance/**`, `http://localhost:8000/**`, and `http://127.0.0.1:8000/**` to the redirect URL allowlist. The local entries allow confirmation links to return to either address used by the local launcher and development server.
   - Configure SMTP so confirmations and Admin invitations can be delivered.
3. In PowerShell, install or use the Supabase CLI, then link and apply the database migration:

   ```powershell
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

   For this already-connected project, versions `20261209180000` and `20261209220000` were applied through the Supabase SQL Editor, so the database does not yet have tracked migration history. Before using `supabase db push` on this project, mark both versions as applied with `supabase migration repair --status applied 20261209180000 20261209220000`; this prevents the CLI from trying to rerun them. Fresh projects should use `supabase db push` as shown.

4. Deploy the Edge Functions:

   ```powershell
   supabase functions deploy username-login
   supabase functions deploy create-admin
   supabase functions deploy review-admin-request
   ```

5. The functions use `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase Edge Function runtime. If the service-role value is not provided automatically for the project, configure it in Supabase's function secrets. **Never add it to `app-config.js`, GitHub, or browser code.**
6. Put the project URL and publishable/anon key in `app-config.js` for local work:

   ```js
   window.APP_CONFIG = {
     supabaseUrl: "https://YOUR_PROJECT_ID.supabase.co",
     supabaseAnonKey: "YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY",
   };
   ```

7. Open the local app at `http://localhost:8000` and create the account that will be the first Super Admin. Confirm its email.
8. In the Supabase SQL Editor, replace the example address with that account's confirmed email and run:

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
     || '{"role":"super_admin"}'::jsonb
   where lower(email) = lower('first-admin@example.com')
     and email_confirmed_at is not null
   returning id, email, raw_app_meta_data ->> 'role' as role;
   ```

   Verify exactly one row is returned with role `super_admin`. Sign out and back in so Supabase issues a session with the new role. Run this owner-only bootstrap once; do not make it available to public users.
9. Super Admins can review pending Admin requests, invite Admins directly, and manage class data. Admins can monitor activity only; public self-registration always assigns the user role.

### Configure GitHub Pages

The workflow at `.github/workflows/pages.yml`:

1. Runs on pushes to the `main` branch or a manual workflow run.
2. Checks out the repository.
3. Reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` from repository **Variables** and generates `app-config.js`.
4. Fails before publishing if either variable is missing.
5. Configures GitHub Pages and uploads the repository root as the site artifact.
6. Deploys the artifact to GitHub Pages.

To enable it:

1. Push the repository to GitHub.
2. Under **Settings → Secrets and variables → Actions → Variables**, add `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. These two frontend values are public; do not add `SUPABASE_SERVICE_ROLE_KEY` here.
4. Open **Settings → Pages** and select **GitHub Actions** as the deployment source.
5. Push a commit to `main`, or go to **Actions** and run **Deploy static app to GitHub Pages**.
6. Wait for the workflow to complete and open the Pages URL shown in repository settings or the workflow deployment.

The workflow publishes the static frontend; Supabase hosts the auth/database backend separately. Add the final Pages URL to Supabase Auth's allowed redirect URLs.

## 10. Suggested verification checklist

- Register a user and confirm email; verify both public signup paths initially assign the user role.
- Sign in with email and username.
- Verify Super Admin, monitoring Admin, and user accounts see only their appropriate panels.
- Verify Admin requests require confirmed email and Super Admin approval.
- Verify a monitoring Admin cannot directly read or write class data; users only receive calculated results.
- Verify only a Super Admin can approve requests or successfully call the invitation function.
- Invite an Admin and complete the email link flow.
- Verify user sign-ins, class-result views, and administrative changes appear in the audit log, and that logs older than 90 days are removed.
- Add students with valid scores and verify averages, grades, support status, and class statistics.
- Try a blank name, missing score, and score outside the 0–100 range.
- Edit and remove a student.
- Change the passing score and verify support status and pass rate update.
- Sort the Super Admin roster and download the CSV.
- Reload and sign in from a second browser to verify shared data persists.
- Confirm legacy local data is offered for import once to a Super Admin and cannot overwrite an existing shared class.
- Check the login, admin, and user views at desktop and mobile widths.
- Run the Pages workflow and verify that the generated frontend config reaches the published site.
- Confirm login and class data require a network connection.
