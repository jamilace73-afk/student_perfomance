# Student Academic Performance Analyzer

A browser-based tool for recording student scores, calculating academic performance, identifying students who need support, and exporting class data to CSV.

The system is entirely static and runs in a browser. Student data is stored in the browser with IndexedDB; it is not sent to a server.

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
- Preserve data in the browser using IndexedDB.
- Automatically migrate data saved by earlier versions in localStorage.
- Install as a mobile or PC app through supported browsers.
- Use the installed app as a standalone, app-like experience.
- Continue opening the core interface offline after the PWA resources are cached.
- Display the uploaded icon as a fixed, translucent, blurred page background.

## System Structure

```text
student-performance-analyzer/
├── index.html            # Page structure and user interface
├── styles.css            # Responsive PC/mobile layout and states
├── app.js                # State, calculations, PWA install, and CSV export
├── database.js           # IndexedDB storage, migration, and data validation
├── manifest.webmanifest  # Mobile and PC app-install metadata
├── service-worker.js     # Offline caching and PWA updates
├── icon.svj.jpeg         # Uploaded system app icon
├── launch_app.bat        # Windows desktop launcher
├── .gitignore            # Files ignored by Git
└── README.md             # System documentation
```

### File responsibilities

**`index.html`**

Defines the passing-score field, student form, class summary, support list, roster table, and action buttons.

**`styles.css`**

Controls the visual layout and responsive behavior. It uses `icon.svj.jpeg` as a fixed blurred page background and applies translucent, frosted glass styling to interface panels. It also styles passing and support states, grade bars, table rows, and mobile layouts.

**`app.js`**

Owns the application behavior:

- Loads state through `database.js` before the first render.
- Validates student names and scores.
- Calculates averages and letter grades.
- Calculates class statistics.
- Sorts and renders the roster.
- Handles editing and removing records.
- Creates and downloads CSV files.

**`database.js`**

Owns browser database operations:

- Opens the `student-performance-analyzer-db` IndexedDB database.
- Uses separate `settings`, `students`, and `scores` object stores.
- Reads and validates each database table before rendering.
- Migrates data from the version 1 `application-state` store and legacy localStorage key.
- Replaces the table records atomically whenever application state is saved.
- Provides fresh-state defaults when no saved database record exists.

**`launch_app.bat`**

Opens `index.html` directly in the default Windows browser and does not depend on a local web server.

**`manifest.webmanifest`**

Provides the app name, icon, start page, display mode, and color metadata required for installation on mobile and desktop browsers.

**`service-worker.js`**

Caches the application files for repeat visits and offline use. Installation and service-worker features require HTTPS or `localhost`.

**`icon.svj.jpeg`**

Provides the uploaded Academic Analyzer icon displayed in browsers, app launchers, and installed-app menus.

## System Architecture

```mermaid
flowchart TD
    A[Open index.html] --> B[Open IndexedDB database]
    B --> C{Saved data valid?}
    C -->|Yes| D[Restore passing score, sort, and students]
    C -->|No| E[Create fresh state]
    D --> F[Analyze and sort students]
    E --> F
    F --> G[Render class summary and roster]
    G --> H{User action}

    H -->|Add or edit student| I[Submit student form]
    H -->|Change passing score| J[Update passing score]
    H -->|Sort roster| K[Update sort settings]
    H -->|Load sample or clear| L[Update student list]
    H -->|Remove student| M[Confirm and remove student]
    H -->|Download CSV| N[Generate and download CSV]

    I --> O[Validate name and scores]
    O -->|Invalid| P[Show form error]
    P --> G
    O -->|Valid| Q[Save student and update state]
    J --> Q
    K --> Q
    L --> Q
    M --> Q

    Q --> R[Save state to IndexedDB]
    R --> F
    N --> G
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
    M --> N[Save state to IndexedDB and rerender]
    C --> A
    E --> A
    H --> A
```

The browser is the system boundary. The application uses browser IndexedDB for persistent local data. It has no API, authentication, or server-side database in the current static deployment.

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

## IndexedDB Database Structure

The browser database uses one database with three separate tables:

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
9. New, edited, sorted, or removed records update all affected tables together in one transaction.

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

1. Open `index.html` in a modern browser.
2. The class summary and roster are initially empty unless data is already saved in this browser.
3. If no local server is used, open the file directly from VS Code or File Explorer.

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

No installation is required for direct browser use. The application needs a modern browser that supports IndexedDB, `crypto.randomUUID()`, `localStorage` for one-time migration, and ES6 JavaScript features.

### PC website

Open `index.html` directly in Chrome, Edge, Firefox, or another modern browser. For the best PWA installation and offline behavior, serve or host the project over HTTPS or `localhost`.

### Windows application launcher

Double-click `launch_app.bat` in the project folder.

The launcher performs these operations:

1. Changes into the project folder automatically.
2. Opens `index.html` directly in the default browser.
3. Does not require Python, PHP, Node.js, or a running web server.

The direct-browser method avoids connection errors at `127.0.0.1:8000` or `localhost:8000`. If the browser blocks local file access, use a local server or the hosted website option below.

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

The repository can be published with GitHub Pages:

1. Open the repository on GitHub.
2. Select **Settings**.
3. Select **Pages** under Code and automation.
4. Under Build and deployment, select **Deploy from a branch**.
5. Select the `main` branch and `/ (root)` folder.
6. Select **Save**.
7. Open the GitHub Pages URL shown in Settings after deployment completes.

The public website URL is generally:

```text
https://jamilace73-afk.github.io/student_perfomance/
```

### Option 1: Open directly

Open `index.html` in Chrome, Edge, Firefox, or another modern browser.

### Option 2: Run from VS Code

1. Open the project folder in VS Code.
2. Install or use the Live Server extension.
3. Start Live Server from `index.html` or the status bar.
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

- Add a valid student and confirm the average.
- Try an empty name and an invalid score.
- Edit an existing student.
- Remove a student after confirming the prompt.
- Change the passing score above and below a student's average.
- Load and clear the sample class.
- Sort each roster column in both directions.
- Reload the browser and confirm that data remains in the settings, students, and scores tables.
- Add a student, close the browser, reopen the app, and confirm it persists.
- Clear the browser data for this origin and confirm the database can be recreated.
- Download CSV and open it in a spreadsheet program.
- Check the layout at desktop and mobile widths.
- Open the hosted website over HTTPS and confirm the install button appears where supported.
- Install the PWA on Android or iPhone and open it from the home screen.
- Install the PWA on Windows or macOS and open it as a standalone app.
- Reload the app while offline after the service worker has cached it.
- Confirm that adding or editing students still works in the installed app.

## Browser Data Notes

- Data remains in the current browser profile and origin.
- IndexedDB stores settings, students, and scores in separate tables; clearing site data removes the database and roster.
- LocalStorage is used only once to migrate data from older versions.
- Opening the file by a different method or in a different browser may use separate storage.
- This system is suitable for local demonstrations and coursework, not as a secure multi-user student record system.
