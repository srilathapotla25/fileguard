# FileGuard – Local File Integrity Checker

FileGuard is a browser-based tool that helps you keep track of your files and check whether they have been changed over time.

It works by creating a SHA-256 fingerprint for each selected file and saving it as part of a snapshot in your browser. Later, you can select the same files again and compare them with the saved snapshot to find out if anything has changed.

The main idea behind this project is to make file integrity checking simple while keeping the files and their contents private.

## Live Demo
[Open FileGuard Live](https://fileguard-liard.vercel.app)

![FileGuard Overview](screenshots/overview.png)

## Features

- Create Snapshots: Select multiple files or drag and drop them to create a snapshot with a name of your choice.
- SHA-256 Hashing: Generate a unique SHA-256 hash for each file using the browser's Web Crypto API.
- Save Snapshots Locally: Store file names, sizes, timestamps, and hashes in IndexedDB.
- Manage Snapshots: View saved snapshots, search for them, check file details, and delete snapshots when they are no longer needed.
- Verify Files: Compare selected files with a previously saved snapshot to check whether they have changed.
- Detect Changes: Identify files as Unchanged, Modified, Missing, or New.
- Handle Duplicate Names: Match files using their names and hashes to avoid incorrectly treating files with the same name as identical.
- Import and Export: Back up snapshots as JSON files and import them whenever needed.
- Verification Reports: Download a JSON report containing the results of a file verification.

## Technologies Used

- React – For building the user interface.
- Vite – For the development environment and production build.
- JavaScript – For application logic.
- CSS – For styling the application.
- Web Crypto API – For generating SHA-256 hashes.
- IndexedDB – For storing snapshots locally in the browser.

## How It Works

1. Select the files you want to keep track of.
2. FileGuard reads each file and generates its SHA-256 hash.
3. The file details and generated hashes are saved as a snapshot in IndexedDB.
4. Whenever you want to check your files, select a saved snapshot and choose the files again.
5. FileGuard compares the newly generated hashes with the saved ones.
6. The results show which files are unchanged, modified, missing, or newly added.

## Project Structure

```text
fileguard/
├── index.html
├── src/
│   ├── main.jsx
│   ├── index.css
│   ├── App.jsx
│   ├── App.css
│   └── services/
│       ├── hashService.js
│       ├── snapshotService.js
│       └── verificationService.js
└── vite.config.js
```

## Getting Started

To run FileGuard on your computer:

1. Clone the repository

```bash
git clone https://github.com/srilathapotla25/fileguard.git
```

2. Open the project folder

```bash
cd fileguard
```

3. Install the dependencies

```bash
npm install
```

4. Start the development server

```bash
npm run dev
```

Open the local URL displayed in your terminal (usually "http://localhost:5173/").

## Create a Production Build

To build the project for production:

```bash
npm run build
```

To preview the production build locally:

```bash
npm run preview
```

## How to Use

Creating a snapshot

1. Go to the Snapshots section.
2. Enter a name for your snapshot.
3. Select or drag and drop the files you want to include.
4. Click Save snapshot.

Checking a snapshot

1. Open the saved snapshot and click View details to see its file information and hashes.
2. To create a backup, click Export JSON.
3. Open the Verify Files section.
4. Select the snapshot you want to compare against.
5. Choose the files you want to verify.
6. Check the results and use the status filters to find specific changes.
7. Download the verification report if needed.

---

FileGuard – A simple way to check whether your files are still the same, without uploading them anywhere.