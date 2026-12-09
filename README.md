# Student Academic Performance Analyzer

A browser-based tool for recording student scores, calculating academic performance, identifying students who need support, and exporting class data to CSV.

The frontend is a static website published with GitHub Pages. Supabase provides real account authentication, role enforcement, Edge Functions, and shared student data. Set up a Supabase project and configure the public project URL and key before running or deploying the connected app.

For the detailed system description, feature procedures, implementation overview, and deployment guide, see [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md).

## Features

- Add, edit, and remove students.
- Enter multiple scores separated by commas, semicolons, or spaces.
- Calculate a student's average and letter grade.
- Change the passing score for the class.
- View class average, median, highest score, pass rate, and grade distribution.
- Identify students who are below the passing score.
- Sort the roster by name, average, letter grade, or support status.
- Download the analyzed roster as a CSV file.
- Load a sample class or clear the current class.
- Store shared class state in Supabase Postgres.
- Offer a one-time, administrator-confirmed import of earlier browser-local data.
- Install as a mobile or PC app through supported browsers.
- Use the installed app as a standalone, app-like experience.
- Cache the static interface for repeat visits; sign-in and shared data require an internet connection.
- Display the uploaded icon as a fixed, translucent, blurred page background.
- Register a user account with username, email, and password.
- Sign in with email or username.
- Request an administrator account from the login page; requests remain user-only until a Super Admin approves them.
- Give Super Admins full class and account management while monitoring Admins can view activity logs only.
- Record user sign-ins, class-result views, and administrative changes in a 90-day audit log.
- Share class data between authenticated accounts while allowing only Super Admins to change it.
- Restrict user accounts to a safe class-results view; raw score lists are not returned to user-role sessions.
- Deploy the static frontend to GitHub Pages with the included GitHub Actions workflow.

### Accounts and security

Public registrations always receive the `user` role. A person may request monitoring Admin access during signup, but the account stays a user until a Super Admin approves it after email confirmation. The project owner bootstraps the first `super_admin` account in Supabase; no shared default credentials are created. See [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md).

The Supabase URL and publishable/anon key are public client configuration, not secrets. Database row-level security (RLS) enforces role permissions. The Supabase service-role key is used only by Supabase Edge Functions and must never be placed in the frontend or GitHub Pages variables.

The user panel displays class-wide student names and calculated results, but not raw score arrays. Monitoring Admins cannot read student records or change class data. Activity logs record user sign-ins, class-result views, and admin changes; they are deleted after 90 days. Review institutional privacy and retention requirements before use.

## System Structure

```text
student-performance-analyzer/
├── index.html            # Page structure and user interface
├── styles.css            # Responsive PC/mobile layout and states
├── app.js                # Supabase auth, dashboards, calculations, PWA install, and CSV export
├── database.js           # Shared Supabase state and legacy local data migration
├── app-config.js         # Local placeholder for the public Supabase URL and key
├── manifest.webmanifest  # Mobile and PC app-install metadata
├── service-worker.js     # Offline caching and PWA updates
├── .github/workflows/
│   └── pages.yml         # GitHub Pages deployment workflow
├── supabase/
│   ├── config.toml        # Edge Function authentication configuration
│   ├── migrations/        # Roles, shared class, RLS, access requests, and audit logs
│   └── functions/         # Username sign-in, Super Admin invitations, and request review
├── icon.svj.jpeg         # Uploaded system app icon
├── launch_app.bat        # Windows desktop launcher
├── .gitignore            # Files ignored by Git
├── README.md             # Project overview and quick setup
└── SYSTEM_GUIDE.md       # Full system and usage guide
```

### File responsibilities

**`index.html`**

Defines the login screen, user and Admin signup options, role-specific panels, Super Admin controls, activity log, and class results.

**`styles.css`**

Controls the visual layout and responsive behavior. It uses `icon.svj.jpeg` as a fixed blurred page background and applies translucent, frosted glass styling to interface panels. It also styles passing and support states, grade bars, table rows, and mobile layouts.

**`app.js`**

Owns the application behavior:

- Uses Supabase Auth to register users, request Admin access, sign in, restore sessions, and sign out.
- Invokes Edge Functions for username sign-in, Super Admin invitations, and request approvals.
- Loads only the data allowed by the verified role and renders Super Admin, monitoring Admin, or user panels.
- Displays the 90-day activity log and pending Admin requests to authorized roles.
- Validates student names and scores.
- Calculates averages and letter grades.
- Calculates class statistics.
- Sorts and renders the roster.
- Handles editing and removing records.
- Creates and downloads CSV files.

**`database.js`**

Owns browser database operations:

- Loads and saves the shared class state through authenticated Supabase queries.
- Uses the role-limited `get_shared_class_for_user` database function for user sessions.
- Reads old local IndexedDB/localStorage state only when an admin explicitly chooses to import it.
- Validates and normalizes loaded class state before rendering.

**`app-config.js`**

Contains the public Supabase project URL and publishable/anon key. The committed values are placeholders for local development. The Pages workflow generates this file from the `SUPABASE_URL` and `SUPABASE_ANON_KEY` repository variables at deploy time.

**`supabase/migrations/20261209180000_accounts_and_shared_class.sql`**

Creates user profiles, a shared class-state row, role-based RLS policies, a user-profile signup trigger, a sanitized user-results function, and rate-limit storage for username sign-in.

**`supabase/migrations/20261209220000_role_hierarchy_and_audit.sql`**

Adds the `super_admin` role, pending Admin access requests, read-only monitoring policies, usage/admin audit events, and 90-day log cleanup.

**`supabase/functions/username-login/index.ts`**

Resolves a username to its auth account, applies a username/IP attempt limit, and delegates password verification to Supabase Auth.

**`supabase/functions/create-admin/index.ts`**

Checks the caller's trusted Super Admin claim before inviting a monitoring Admin and recording the invitation.

**`supabase/functions/review-admin-request/index.ts`**

Checks the caller's Super Admin claim before approving or rejecting an Admin access request. Approval requires a confirmed email and is recorded transactionally with the role change.

**`launch_app.bat`**

Starts a Python static server bound to `127.0.0.1:8000` and opens the app through `localhost`. Python 3 must be installed. Keep the server console open while using the app; closing it stops the local server.

**`manifest.webmanifest`**

Provides the app name, icon, start page, display mode, and color metadata required for installation on mobile and desktop browsers.

**`service-worker.js`**

Caches same-origin static app files for repeat visits and offline use. It bypasses cross-origin and authorization-bearing requests so authenticated Supabase responses are never stored in the app cache. Installation and service-worker features require HTTPS or `localhost`.

**`.github/workflows/pages.yml`**

Publishes the frontend when changes are pushed to `main` or the workflow is started manually. It requires the public Supabase URL and anon key to be configured as GitHub repository variables.

**`icon.svj.jpeg`**

Provides the uploaded Academic Analyzer icon displayed in browsers, app launchers, and installed-app menus.

## System Architecture

```mermaid
flowchart LR
    A[Static frontend on GitHub Pages] --> B[Supabase Auth]
    B -->|email/password| C[Authenticated session with trusted app role]
    B -->|username/password| D[Username Edge Function]
    D --> B
    C --> E{Role}
    E -->|super_admin| F[Super Admin management]
    E -->|admin| G[Read-only activity monitor]
    E -->|user| H[Read-only class results]
    F -->|RLS permits read/write| I[(Shared class_state)]
    H -->|sanitized RPC returns averages only| I
    F --> J[Admin approval/invitation functions]
    J -->|checks trusted super_admin claim| B
    G --> K[(90-day audit log)]
    H -->|sign-in and result-view events| K
    F -->|class/account changes| K
    C --> K[Postgres row-level security]
```

### Student entry flow

```mermaid
flowchart TD
    A[Submit Add or Update student] --> B{Is name empty?}
    B -->|Yes| C[Show Enter the student's name]
    B -->|No| D{Are scores present?}
    D -->|No| E[Show Enter at least one score]
    D -->|Yes| F[Split scores by comma, semicolon, or space]
    F --> G{Are all scores numbers from 0 to 100?}
    G -->|No| H[Show the invalid score]
    G -->|Yes| I{Is a student being edited?}
    I -->|Yes| J[Replace the existing student]
    I -->|No| K[Create a student with a random ID]
    J --> L[Calculate average and letter grade]
    K --> L
    L --> M[Determine support status]
    M --> N[Save shared class state to Supabase as Super Admin]
    N --> O[Postgres RLS verifies super_admin role]
    O --> P[Refresh dashboards after successful save]
    C --> A
    E --> A
    H --> A
```

Supabase Auth owns account credentials and sessions. Postgres row-level security allows only Super Admins to read or change the full class state. Monitoring Admins can read the audit log but cannot view student records or perform management actions. User sessions can read the class only through a database function that returns student names and calculated averages, not raw score arrays. The service-role key is only available to Edge Functions.

User registrations are always assigned the `user` role. An Admin-access request does not change that role; a Super Admin must approve the request after email confirmation. Only the project owner bootstraps the first Super Admin. The user panel shows class-wide results and is not associated with a single student account.

## Data Model

The application stores the following state:

```text
{
  passingScore: number,
  sort: {
    key: "name" | "average" | "letter" | "status",
    dir: "asc" | "desc"
  },
  students: [
    {
      id: string,
      name: string,
      scores: number[]
    }
  ]
}
```

The live copy of this JSON state is stored as one row in the Supabase `public.class_state` table. Super Admin saves replace the single shared row. A database policy permits reads by the user-results function but restricts direct full-state reads and all writes to Super Admins.

## Legacy IndexedDB Format

The app retains the previous local IndexedDB reader only to offer a one-time, admin-confirmed import into Supabase. The local database is no longer the live source of class data. Its former structure was:

```text
Database: student-performance-analyzer-db
Database version: 2

Table: settings
Primary key: key
Columns: key, passingScore, sort

Table: students
Primary key: id
Columns: id, name

Table: scores
Primary key: id
Index: studentId
Columns: id, studentId, position, value
```

### Settings table

```text
{
  key: "class",
  passingScore: number,
  sort: {
    key: "name" | "average" | "letter" | "status",
    dir: "asc" | "desc"
  }
}
```

### Students table

```text
{
  id: string,
  name: string
}
```

### Scores table

```text
{
  id: string,
  studentId: string,
  position: number,
  value: number
}
```

### Relationships

`studentId` in the scores table references `id` in the students table. Scores are ordered by `position` inside each student's record.

### Database migration

1. The application opens database version 2.
2. It creates or upgrades the `settings`, `students`, and `scores` tables.
3. It checks the new tables for saved student and setting records.
4. If the new tables are empty, it checks the version 1 `application-state` object store.
5. If no version 1 record exists, it checks the legacy `student-performance-analyzer` localStorage key.
6. Legacy student names and score arrays are split into normalized student and score records.
7. Settings are stored separately in the settings table.
8. The legacy localStorage record is removed after migration.
9. A Super Admin can explicitly import the previous browser state into the Supabase shared-class row. The original browser records are not deleted by the import.

## Calculations

### Student average

The average is the sum of the student's scores divided by the number of scores.

$$
\text{Average} = \frac{\text{Sum of scores}}{\text{Number of scores}}
$$

The result is rounded to one decimal place.

### Letter grade

| Letter | Minimum average |
|---|---:|
| A | 90 |
| B | 80 |
| C | 70 |
| D | 60 |
| F | Below 60 |

### Support status

A student needs support when the student's average is below the configured passing score.

### Class statistics

- **Class average:** The arithmetic mean of student averages.
- **Median:** The middle student average after all averages are sorted.
- **Highest:** The largest student average.
- **Pass rate:** The percentage of students at or above the passing score.
- **Grade spread:** The number of students in each letter-grade band.

## Step-by-Step Procedure

### 1. Open the system

1. Configure the Supabase project and frontend as described in [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md).
2. Open the hosted HTTPS app or run `launch_app.bat` (Python 3 required) to use `http://localhost`.
3. Select **Create a user account** or **Request an admin account** and provide a username, email, and password, or sign in with an existing email or username.
4. Confirm the email if Supabase email confirmation is enabled.
   When signing up locally, keep the local server running and open the confirmation link on the same computer, using the same `localhost` or `127.0.0.1` address.
5. Self-registered accounts receive the user role. Admin requests stay user-only until the Super Admin approves them. The project owner must bootstrap the first Super Admin.

### Configure Supabase

1. Create a Supabase project and apply both migrations in `supabase/migrations/`.
2. Deploy the `username-login`, `create-admin`, and `review-admin-request` Edge Functions from the `supabase/` directory.
3. Enable email confirmation, set the minimum password length to 12, configure SMTP for confirmation/invitation emails, and add `http://localhost:8000/**`, `http://127.0.0.1:8000/**`, and the GitHub Pages app URL to the Auth redirect allowlist.
4. Set the project URL and publishable/anon key in `app-config.js` for local work.
5. Register and confirm the account that will be the first Super Admin. Use the Supabase SQL Editor bootstrap in [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md), then sign out and back in.
6. Super Admins can approve access requests or invite Admins. Admins can monitor activity but cannot change class data.

Full CLI commands, SQL bootstrap example, and deployment settings are in [SYSTEM_GUIDE.md](SYSTEM_GUIDE.md).

### 2. Set the passing score

1. Find the **Passing score** field in the Scores panel.
2. Enter a whole number from `0` to `100`.
3. The score is applied as soon as the field changes.
4. Students with averages below this value are marked for support.

### 3. Add a student

1. Enter the student's name in **Student name**.
2. Enter one or more scores in **Scores**.
3. Separate scores with commas, semicolons, or spaces.
4. Make sure every score is between `0` and `100`.
5. Select **Add student**.
6. The system recalculates the summary and updates the roster.

Example:

```text
Name: Amira Hassan
Scores: 92, 88, 95
```

The student's average is:

```text
(92 + 88 + 95) / 3 = 91.7
```

### 4. Edit a student

1. Find the student in the roster.
2. Select **Edit**.
3. Update the name or scores in the Scores panel.
4. Select **Update student**.
5. Select **Cancel** to leave edit mode without saving changes.

### 5. Remove a student

1. Select **Remove** in the student's row.
2. Confirm the deletion prompt.
3. The roster and class summary update automatically.

### 6. Review the class summary

The Class summary panel shows:

- Class average.
- Median student average.
- Highest student average.
- Pass rate.
- Grade spread.
- Students who may need extra support.

Support is based on the current passing score and is recalculated after every score or threshold change.

### 7. Sort the roster

Select a roster column header to sort by:

- Name.
- Average.
- Letter grade.
- Support status.

Selecting the same header again reverses the sort direction.

### 8. Load example data

1. Select **Load sample class**.
2. Confirm when the system asks to replace the current roster.
3. The sample class and a passing score of `70` are loaded.

### 9. Clear the class

1. Select **Clear class**.
2. Confirm the removal prompt.
3. Every student is removed from the local state.

### 10. Download CSV

1. Select **Download CSV**.
2. The browser downloads `class-performance.csv`.
3. The file contains name, scores, average, letter grade, and status columns.

CSV fields containing quotes or line breaks are escaped automatically.

## Running the Project

The static frontend needs a modern browser and an internet connection to reach Supabase Auth, Edge Functions, and the shared database. The legacy data import also reads IndexedDB/localStorage. The Supabase JavaScript client is loaded from jsDelivr.

### PC website

Open the configured GitHub Pages HTTPS URL in Chrome, Edge, Firefox, or another modern browser. The app cannot authenticate when opened as a local `file://` page.

### Windows application launcher

Double-click `launch_app.bat` in the project folder.

The launcher performs these operations:

1. Changes into the project folder automatically.
2. Starts a Python 3 HTTP server on `127.0.0.1:8000`.
3. Opens the localhost site in the default browser.
4. Keep the server console open while using the app; close it to stop the server.

The launcher requires Python 3. Alternatively, use VS Code Live Server or the hosted HTTPS website.

### Install on Android

1. Open the hosted GitHub Pages website in Chrome or another supported browser.
2. Wait until the page finishes loading.
3. Select **Install app** from the page or open the browser menu.
4. Select **Install** or **Add to Home screen**.
5. Open the application from the Android home screen or app drawer.

### Install on iPhone or iPad

1. Open the hosted GitHub Pages website in Safari.
2. Select the Share button.
3. Select **Add to Home Screen**.
4. Confirm the name and select **Add**.
5. Open the app from the Home Screen. iPhone installation may not show the in-page install button because Apple uses the Safari Share menu.

### Install on Windows or macOS

1. Open the hosted website in Chrome or Edge.
2. Select **Install app** on the page or use the install icon in the browser address bar.
3. Confirm **Install**.
4. Launch the application from the Start menu, Applications folder, desktop shortcut, or browser app list.

### Host as a public website

The repository includes `.github/workflows/pages.yml`. First configure Supabase and set these **Actions repository variables** under **Settings → Secrets and variables → Actions → Variables**:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

These are public frontend settings; never put the Supabase service-role key in GitHub or the frontend. The workflow fails instead of publishing a broken configuration if either variable is missing.

1. Open the repository on GitHub.
2. Select **Settings**.
3. Select **Pages** under Code and automation.
4. Under Build and deployment, select **GitHub Actions** as the source.
5. Push a commit to `main`, or run **Deploy static app to GitHub Pages** from the Actions tab.
6. Open the GitHub Pages URL shown in Settings after the workflow completes.

The public website URL is generally:

```text
https://jamilace73-afk.github.io/student_perfomance/
```

### Run from VS Code

1. Open the project folder in VS Code.
2. Install or use the Live Server extension.
3. Start Live Server from `index.html` or the status bar. Add the exact Live Server origin to the Supabase Auth redirect allowlist.
4. Open the URL shown by Live Server.

You can also serve the folder with Python:

```powershell
cd c:\Users\Don\student-performance-analyzer
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

## Testing Checklist

- Register a user and confirm its email.
- Sign in with both email and username.
- Verify public registration and Admin-access requests initially receive the user role.
- Verify only a Super Admin can approve requests or send admin invitations.
- Confirm administrator invitation links open the correct site after email confirmation.
- Verify Admins can see activity logs but cannot read or write class data.
- Verify users can only see class results and cannot read audit logs or write class data.
- Bootstrap the initial Super Admin using the Supabase SQL Editor; verify Admin requests require confirmed email and approval.
- Confirm that a user or monitoring Admin cannot invoke Super Admin functions.
- Verify user sign-ins, result views, and administrative changes appear in the audit log and older entries expire after 90 days.
- Add a valid student and confirm the average.
- Try an empty name and an invalid score.
- Edit an existing student.
- Remove a student after confirming the prompt.
- Change the passing score above and below a student's average.
- Load and clear the sample class.
- Sort each roster column in both directions.
- Reload and sign in from a second browser to confirm shared data is available.
- Confirm old local browser data is offered for import once by a Super Admin.
- Download CSV and open it in a spreadsheet program.
- Check the layout at desktop and mobile widths.
- Open the hosted website over HTTPS and confirm the install button appears where supported.
- Install the PWA on Android or iPhone and open it from the home screen.
- Install the PWA on Windows or macOS and open it as a standalone app.
- Confirm shared authentication and data require a network connection.

## Browser Data Notes

- Supabase Auth stores accounts; the Supabase database stores the shared class state.
- The frontend publishable/anon key is public and is safe only when RLS policies and API permissions are correctly applied.
- The service-role key is privileged and must remain in the Supabase Edge Function environment.
- Legacy IndexedDB/localStorage data remains in its original browser until an administrator explicitly imports it.
- User sessions can read the sanitized user-results function but cannot directly select the full class-state row or write class data.
- This project is not automatically compliant with school or student-data privacy requirements. Review institutional policy before storing real student records.
