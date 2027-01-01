# FrameCheck

A face-assisted attendance register for a small group, built for a teacher or team lead operating one phone or laptop. Track arrivals and departures, correct a day by hand and export a month of records.

**[Open FrameCheck](https://saumyathecoder.github.io/FrameCheck/)** · [Build and test status](https://github.com/Saumyathecoder/FrameCheck/actions)

![FrameCheck dashboard with a fictional roster](.github/overview.webp)

## First check-in

1. Explore the read-only **Sample data**. Those people, portraits and events are fictional. No sample face is enrolled.
2. Choose **Add person** and create a workspace password. This opens an empty roster. Save the password somewhere secure. There is no recovery service.
3. Enter a name, unique ID and start date. Group, role, phone and email are optional. The start date determines which past days can be recorded.
4. Select **Enroll face** only with the person's permission. Capture two samples of the same person, one at a time, with a small change in angle. Use **Skip for now** for a manual-only profile.
5. Select **Overview → Start camera** and allow camera access if your browser asks. People can step into view one at a time. After three consistent matches, FrameCheck saves the arrival automatically and shows just the name in green. Keep the camera open for the next person. Use **Stop camera** to finish.
6. For departures, use the separate **Check out** action. It appears when an enrolled person has an open attendance entry. It records one departure at a time. Repeated visits to the check-in camera never change the original arrival or create a departure.

Sample mode and workspaces with no face templates open a camera preview only. Existing enrollments remain compatible. Make sure each person has agreed to automatic attendance before starting the scanner. For manual attendance, use the three-dot button in the log. The camera stops if the tab is hidden, the workspace locks or the scanner closes.

The app uses the device's local date and clock. Change the 09:30 late threshold in **My workspace**. New check-ins after the threshold count as late. The checked-in percentage includes both on-time and late arrivals.

## Attendance history

- **Overview** shows today's log. Use the three-dot action to manually record or edit status, times and a note. The same controls work without camera permission.
- **People** lets you update details, remove a face template while keeping history, enroll again or permanently remove a person and all associated records from this workspace.
- **Attendance → Month** opens the calendar register. Go back one month with the left arrow. The first columns total present, late and absent days. Select a day cell for exact times, methods and notes. Dates before joining are blank. Unmarked days, including weekends, never become automatic absences.
- **Attendance → Day** lets you pick a specific date. **Export CSV** includes all matching people and days in the active view, including unmarked days. Clear filters to export everyone. CSV files contain readable personal information, including notes. Keep them private.

## Storage and device transfer

One workspace lives in this browser profile, encrypted with AES-GCM. Web Crypto derives the key from the password using PBKDF2-SHA256, a random salt and 600,000 iterations. Each save uses a new 96-bit nonce. The app locks after ten minutes without interaction or a new attendance event. Lock it explicitly before leaving a shared device.

Choose **My workspace → Download encrypted backup** regularly. To transfer a roster, securely move the `.framecheck` file to the other device and choose **Restore from backup** with its original password. Restoring replaces the destination workspace. Save its backup first. Keep one active copy because changes on different devices do not automatically sync or merge.

- Clearing site data, losing the password or using temporary browsing sessions can make records inaccessible. Browser storage quotas limit roster and history size.
- Backups include face templates and must be handled as sensitive files. Deleting a profile does not erase previous backups. CSV exports exclude templates, phone numbers and email addresses.
- Camera frames are processed locally. Enrollment retains two numerical descriptors and the consent date. The app has no analytics, remote recognition service or attendance database. It requests static assets from its host, including the models on the first camera use.
- Use a trusted device and trusted site origin. Other pages on the same origin share browser storage. An unlocked device, compromised browser or malicious site update can expose records. Keep real deployments isolated on a dedicated origin.

## Matching and limits

The [camera pipeline](site/vision.js) uses [@vladmandic/face-api](https://github.com/vladmandic/face-api). Tiny Face Detector handles the first pass. SSD MobileNet V1 checks the middle frame. If either detector finds no face, the other gets a second pass on that frame. The pipeline checks face count, size, detection confidence and head tilt before encoding. The 68-point alignment and 128-value face encoder preserve compatibility with earlier enrollments.

The [matcher](site/core.js) compares both enrollment samples. A candidate must be within a mean Euclidean distance of 0.46, within 0.53 of each sample, and at least 0.07 closer than the runner-up. The same person must win three consecutive fresh frames and the average of all three. Conflicting, stale or uncertain results reset the sequence. These thresholds are engineering choices for this prototype.

**Use this as a supervised attendance aid.** There is no liveness detection. A photo can fool the scanner. A wrong match can create a record automatically. Supervise the camera, review the log and correct mistakes. Lighting, occlusion, appearance and camera quality affect performance. Never treat a missed match as proof of absence. The automated tests use generated portraits and simulated video. They do not measure real-world accuracy or demographic performance.

## Run and test

If you have a release ZIP with a prebuilt `dist/` folder, extract it, run `python -m http.server 8000 --bind 127.0.0.1 --directory dist` from the extracted project directory and open [localhost](http://127.0.0.1:8000/).

Use Node.js 22 or newer.

```sh
npm ci --ignore-scripts
npm start
```

Open [the local app](http://127.0.0.1:4269/FrameCheck/). A camera needs HTTPS or localhost, a modern browser with Web Crypto and media capture support, and camera permission. A plain HTTP LAN address may disable these features.

```sh
npm test
npx playwright install chromium
npm run test:ui
```

The test suite covers date boundaries, missing records, duplicate scans, matching, CSV safety, workspace encryption, backup recovery, face enrollment, unknown faces, check-in, check-out, camera denial and responsive layouts from 320 to 1440 pixels. The simulated camera supplies generated portraits to the real face engine.

## Publish

In the new GitHub repository select **Settings → Pages → GitHub Actions** as the source. Push to `main` or run **Check and publish FrameCheck**. The [workflow](.github/workflows/pages.yml) tests the project and publishes only `dist/`. The same build can run on another HTTPS static server. Paths are relative so the app works under a project subdirectory.

The build copies the face models, [DM Sans](https://github.com/googlefonts/dm-fonts) and [Lucide](https://lucide.dev/) icons from pinned npm dependencies. Their license files are included in the built assets. The scanner illustration and fictional profile portraits were generated for this interface.
