# ECOSORT Project State

## Super Admin integration continuation (2026-11-17)

- The current directory has no `.git` metadata, so `git status` and `git diff` could not identify prior edits; the files on disk and the earlier notes below were used as the available baseline.
- Super Admin login now calls `api/auth/login.php` with `expected_role: Super Admin`; the server database role remains authoritative.
- The Super Admin dashboard cards, chart, category distribution, and recent activity now use MySQL data. Counts are sourced from `users`, `waste_types`, `dataset_items`, and `classification_history`.
- Model evaluation now loads dataset and evaluation history through the existing APIs, computes metrics from the loaded dataset, saves evaluations through `api/model-evaluations.php`, and submits the current session account only implicitly for server-side `evaluated_by`.
- Super Admin activity in Settings now reads `activity_logs` through `api/activity.php`; local preference storage is not used as the activity source.
- Same-origin checks were added to logout, preference updates, and classification-history mutations.
- Waste creation now associates the current session account with `waste_types.created_by` when that existing column is present; no schema was changed.
- PHP syntax checks, JavaScript syntax checks, inline module parsing, and mocked model/API tests passed. These checks do not prove a live database write or role-specific browser flow.
- Live database/schema and browser tests remain blocked: the configured XAMPP PHP PDO connection to `ecosort_db` returns MySQL access denied for `root` without a password, the MySQL CLI cannot load its configured authentication plugin, and Apache is not responding on localhost. No database rows were changed during this continuation.
- The actual `handling_guides.steps` column/type and `model_evaluations.evaluated_by` column could not be inspected against the live schema. `evaluated_by` is now explicitly used by the evaluation insert; confirm that column exists before using the endpoint. Guide steps remain unverified and require schema access before safely changing their representation.
- Prior database counts and Sub Admin/User QA results in the sections below are historical notes from 2026-11-16 and were not re-run in this continuation.

## Database and data protection

- Database: `ecosort_db`, using the existing PDO connection.
- No schema changes, database resets, or destructive SQL were run.
- Live counts on 2026-11-16, after the latest verification: 26 users, 154 activity logs, 8 classification records, 26 user preferences, 4 waste types, 3 handling guides, 1 map point, 0 dataset items, and 0 app settings.
- User statuses: 16 active Users, 4 inactive Users, 3 active Sub Admins, and 3 inactive Sub Admins.
- Earlier QA account rows (user IDs 13, 15, 21, 22, and 24-26) and QA content rows remain in the database with status `Nonaktif`. Existing guide foreign keys were preserved; the new category-wide QA guide uses the schema's nullable `waste_type_id`. No records were deleted.

## Sub Admin database integration

- Sub Admin APIs revalidate the PHP Session user ID, current database role, and active status. Mutations also require a same-origin request.
- `api/waste-types.php` and `api/handling-guides.php` read and write the existing MySQL tables using prepared statements, validation, duplicate checks, and transactions.
- Guide-to-waste-type references use the existing foreign key and must have matching categories. A guide may remain category-wide when no type is selected.
- Delete actions are non-destructive: they set the record status to `Nonaktif`.
- Content create, update, and archive actions are recorded in `activity_logs`.
- `api/subadmin-dashboard.php` reads waste-type and guide counts, classification aggregates, and recent Sub Admin content activity from MySQL. The pending-review statistic remains unavailable and is shown as such.
- The existing data-management JavaScript uses these APIs for Sub Admin waste and guide pages. The existing HTML and CSS files were not changed.
- `api/auth/register.php` validates and stores the role selected in the existing registration form (`User` or `Sub Admin`) and rejects `Super Admin`; it hashes passwords, creates default preferences, and logs registration. Sub Admin self-registration is therefore currently enabled by that existing form.
- `api/auth/login.php` takes the authenticated role from `users.role`; the selected login role is checked as an expected role and cannot set or elevate the database role. A mismatch is rejected before creating a PHP Session.
- `api/auth/check-session.php` reloads the active account from MySQL on every session check and refreshes the session identity and role from that row.
- User and Sub Admin dashboards refresh their browser-side session cache from the PHP Session before rendering or redirecting.
- Authentication form state handling preserves entered registration fields when changing the selected role and clears credentials when switching from login to registration; no visual markup or styling changes were made for this behavior.

## User-to-Sub Admin classification synchronization

- User classifications are persisted once in `classification_history`; `api/history.php` derives the owner from the PHP Session and returns only that user's history. The `users` foreign key supplies the user relationship; category is stored on the history row, not copied into `waste_types`.
- `api/subadmin-dashboard.php` returns joined User classification records for Sub Admin monitoring and period-based reports. Report category totals, daily counts, and export rows use the same role and date filters; daily SQL groups by `DATE(classification_history.created_at)` and periods end before the next database date.
- The existing dashboard activity list in `js/core/dashboard.js` includes recent classifications. The inline JavaScript in `pages/reports.html` loads MySQL report totals, category distribution, daily activity, and export rows; the report page layout and styles were not changed.
- QA database evidence: history ID 6 belongs to User ID 24 (`Organik`, created `2026-11-16 19:23:00`); history ID 7 belongs to User ID 25 (`Anorganik`, created `2026-11-16 19:23:17`). MySQL read-back confirmed one row and one distinct ID for each; both history rows remain after the temporary accounts were set to `Nonaktif`.
- Live report evidence on 2026-11-16: MySQL returned 8 User classifications for the 30-day range, all on 2026-11-16 (3 Organik, 5 Anorganik, 0 B3, 0 Residu). The API returned matching totals for periods 7, 30, and all; the daily counts summed to 8. `classification_history.category` supports the enum values `Organik`, `Anorganik`, `B3`, and `Residu`; there are currently no B3 rows.
- The report page displayed total 8, category cards 3/5/0, daily bar value 8 for 16/11, and Y-axis ticks 8/6/4/2/0. The donut displayed 38%/62%/0% (sum 100%). Refresh retained the same values; filters rendered 7, 30, and all-time daily points. B3 is included in totals and the donut and is added to the existing category card/legend only when its count is positive; that conditional branch has no live B3 record to exercise.
- Invalid report periods and invalid `includeRecords` values returned HTTP 422. The report page's CSV action fetched joined records and displayed its success notification; the actual downloaded file contents were not inspected.
- User history reads returned only the authenticated user's record; User B's request with a forged `user_id=24` query parameter still returned only User B's row. User A's dashboard displayed its saved classification. The Sub Admin dashboard displayed both test records with matching names, categories, and timestamps.
- The temporary test accounts (IDs 24-26) were deactivated with targeted updates after verification; no classification rows or user records were deleted.

## Known integration limitation

- The Map interface still stores managed points in browser localStorage through `js/modules/map-data.js`. There is no `api/map-points.php` endpoint in the current project, and the inline Map handlers in `pages/map.html` were not changed because the UI files are protected from modification. The existing `map_points` row was not modified. Map CRUD is therefore not verified as database-backed.
- Registration, User features, Settings, and other Sub Admin pages outside waste types, guides, and dashboard were not changed as part of this backend integration.

## Verification

- PHP lint passed for `api/auth/register.php`, `api/auth/login.php`, `api/auth/logout.php`, and `api/handling-guides.php`. Node syntax checks passed for `js/core/auth.js`, `js/components/auth-view.js`, and `js/modules/data-page.js`; browser-loaded login and dashboard modules also executed successfully.
- Browser tests with an active Sub Admin PHP Session verified API reads (HTTP 200), create (201), update (200), and archive (200) for waste types and guides; the pages displayed the database rows after refresh.
- Empty and wrongly typed fields, invalid IDs, invalid guide references, and duplicates were rejected with HTTP 422 or 409 as appropriate. Waste and guide rows were read back after updates and retained as `Nonaktif` after archive.
- The dashboard endpoint returned HTTP 200 with live database counts, classification aggregates, and recent activity.
- Unauthenticated API requests returned HTTP 401. A logged-in User's session check returned HTTP 200 with role `User`; the waste, guide, and Sub Admin dashboard APIs each returned HTTP 403. Logout returned HTTP 200 and the subsequent session check returned HTTP 401.
- Authentication regression tests verified Sub Admin login/session role and dashboard routing, and User registration/login/dashboard routing. Registration field values survived role selection, while switching from login to registration cleared the email and password. A public attempt to register as `Super Admin` was rejected with HTTP 422. The `subadmin@gmail.com` database role remained `Sub Admin`; its password was not available for a direct login test. The existing Super Admin demo login and dashboard remain frontend-simulated rather than PHP-Session authenticated.
- Final MySQL verification confirmed QA account IDs 21, 22, and 24-26 are retained as `Nonaktif`, QA waste/guide rows remain as `Nonaktif`, and registration, login, logout, and content-management activity rows are present. No HTML/CSS layout or styling changes were made; `pages/login.html` only received mode-switch state handling.
- Overall status: core waste, guide, dashboard, and role-guard verification succeeded; full Sub Admin integration is **PARTIALLY VERIFIED** because Map CRUD remains localStorage-backed.
- User-to-Sub Admin classification synchronization and report chart alignment are **VERIFIED SUCCESSFULLY** for live MySQL persistence, per-user history isolation, joined Sub Admin dashboard/report reads, daily bar counts, category totals, percentages, refresh, and period filters. The B3 display branch and downloaded CSV file contents remain **PARTIALLY VERIFIED** because no live B3 row exists and the downloaded file itself was not inspected.
