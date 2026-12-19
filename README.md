<p align="center">
  <img src="public/icon-192.png" width="96" alt="SimpleSafeBanking icon">
</p>

<h1 align="center">SimpleSafeBanking</h1>

<p align="center">
  Private, local-first personal finance for Revolut users.<br>
  No account, no bank connection, no server holding your data.
</p>

<p align="center">
  <a href="https://ssb-phone.acdumitrescu.com"><strong>Open the app</strong></a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="#docs">Docs</a>
</p>

<p align="center">
  <a href="https://github.com/acdumitrescu/revolut-spending-tracker/actions/workflows/ci.yml"><img src="https://github.com/acdumitrescu/revolut-spending-tracker/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-blue" alt="License: CC BY-NC-SA 4.0"></a>
</p>

![Dashboard with synthetic demo data](docs/images/dashboard.png)

## Features

- **Import** Revolut CSV files, with a review step and duplicate detection
- **See** spending by month, category, vendor and day
- **Plan** budgets, goals, subscriptions and accounts in RON, EUR or USD
- **Take it with you**: installs on iPhone and works offline
- **Own your data**: JSON backup and Excel export

## Get started

1. [Open the app](https://ssb-phone.acdumitrescu.com) and try the synthetic demo data.
2. Export a CSV statement from Revolut.
3. In **Import & backup**, choose the CSV, review it and confirm.

### On iPhone

1. Open the app in Safari, tap **Share**, then **Add to Home Screen**.
2. On your computer, open **Import & backup**, copy the password and choose **Create sync file**.
3. AirDrop the `.ssbsnap` file to the iPhone.
4. In the iPhone app, tap **Receive from Mac**, pick the file and enter the password.

## Privacy

- Your data is stored in your own browser. The hosted app is code only.
- The sync file is encrypted (AES-256-GCM).
- No analytics. Exchange rates come from `api.frankfurter.dev`.

## Run it yourself

Needs Node.js 24 or newer.

```bash
git clone https://github.com/acdumitrescu/revolut-spending-tracker.git
cd revolut-spending-tracker
npm ci
npm run dev
```

With Docker: `scripts/public-test.sh start`, then open `http://127.0.0.1:3178`.

## Docs

[Self-host for iPhone](docs/deploy-public-vps.md) ·
[Private setup](docs/local-workflow.md) ·
[CSV format](docs/normalized-csv.md) ·
[Sync file format](docs/snapshot-format.md) ·
[Security checklist](docs/security-checklist.md)

## License

[CC BY-NC-SA 4.0](LICENSE). Non-commercial use only.
