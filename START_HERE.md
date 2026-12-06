# Shelf 3 — start here

1. Extract the entire ZIP into a folder.
2. Install Node.js 24 LTS (24.12 or later within version 24).
3. Open `app/Start Library.cmd` on Windows. It installs the required runtime packages on the first run, so an internet connection is needed once.
4. Open **http://localhost:3000** while the terminal remains open.
5. Choose **New here? Create an account** to create your student account, then sign in.

For a terminal on Windows, macOS or Linux:

```sh
cd app
npm ci
npm start
```

The first run also prints randomly generated demo passwords for `student`, `librarian`, and `admin`. Find them again in `app/data/demo-accounts.txt`. These roles let you demonstrate borrowing, staff handover confirmation, catalogue management, and account administration. Passwords are generated separately on your computer; this download contains no pre-created accounts or database.

The catalogue starts with 72 books. To start with an empty catalogue, set `SHELF_STARTER_CATALOGUE=0` before the first run.

## Scanning QR codes with a phone

1. Connect the computer and the phone to the same Wi-Fi network.
2. Open `app/Start Library (phone access).cmd`, or run `npm run start:phone`.
3. If Windows Firewall asks, allow Node.js on **private** networks.
4. The terminal prints a phone address such as `http://192.168.1.20:3000`, with a QR code for it. Book and card QR codes generated in this mode point to that address, so a phone's normal camera app opens them directly.
5. On the computer, keep using `http://localhost:3000`.

The in-app **Scan a QR code** button uses the camera. Browsers allow camera access only on `localhost` or HTTPS, so it works on the computer itself. On a phone over plain Wi-Fi, use the phone's own camera app instead. If no camera is available, the scanner always lets you type or paste the code.

To run all tests, install development packages with `npm ci`, then run `npm test` in `app`. The Windows launcher installs runtime packages only.

Read `submission/Shelf_3_Feature_Guide.md` for a feature-by-feature walkthrough and `submission/Shelf_3_Review.md` for analysis, technical changes, test results, and limitations.
