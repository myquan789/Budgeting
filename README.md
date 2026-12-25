# Budget

A private budget dashboard that runs in your web browser. It shows where your money goes each month, how close you are to your budgets, income and spending over the past year, savings goals and net worth.

There is no account, no server and no bank login. Your data is encrypted with a passcode and stays in the browser on your device. This repository holds only the code and made-up sample data.

**Your dashboard:** https://myquan789.github.io/Budgeting/

## Turn the website on (once)

Both steps happen on github.com, signed in to your account.

1. Make the repository public. Open the repository, then **Settings**, **General**. Scroll to **Danger Zone**, choose **Change visibility**, then **Public**. This makes the code visible to anyone. Your financial data is never in the repository.
2. Turn on the website. In **Settings**, choose **Pages**. Under **Source** pick **Deploy from a branch**. Under **Branch** pick **main** and **/ (root)**, then **Save**.

The link starts working after a few minutes.

## First visit

1. Open the link and choose a passcode of at least 8 characters. A few unrelated words are strong and easy to remember.
2. Write the passcode down and keep it somewhere safe. Nobody can reset it.
3. Choose **Look around with sample data** to try everything with invented numbers. **Remove sample data** takes it all out again.

If your browser offers to save the passcode, consider saying no. A saved passcode lets anyone who can use your browser open the dashboard.

## Add your transactions

**From your bank:** sign in to your bank's website, open the account, find **Download** or **Export**, and pick **CSV**. In the dashboard choose **Import CSV** and select the file. Check the preview: money you spent should have a minus sign. Then add the transactions.

- The dashboard remembers your choices for each bank.
- Importing overlapping dates is fine. Rows you already have are skipped.
- Delete the CSV from your Downloads folder afterwards. That file is not encrypted.

**By hand:** choose **Add transaction**. This suits cash and one-off costs.

**Categories:** many merchants are sorted for you. When you change a category, the dashboard offers to always do the same for that merchant.

**Transfers:** moving money between your own accounts, or paying a credit card bill, uses the category **Transfer**. It is left out of income and spending, so nothing is counted twice.

## Budgets, goals and net worth

- **Budgets:** type a monthly limit beside a category. It applies to every month until you change it.
- **Goals:** add a target and a date to see how much to put aside each month.
- **Net worth:** add accounts you own or owe on, then update the balances about once a month. Use nicknames and leave out account numbers.

## Back up your data

Your data exists only in one browser on one device. Clearing your browsing data deletes it. A backup is the only way to get it back.

1. In **Settings**, choose **Export backup** and set a password.
2. Keep the file somewhere you trust. It is encrypted, so iCloud, Google Drive or email are fine.
3. Do this about once a month. The dashboard reminds you after 30 days.

**Export transactions as CSV** is different. That file can be read by anyone who opens it.

## Use it on your phone

**iPhone:** open the link in Safari, tap **Share**, then **Add to Home Screen**. Set the passcode and add your data in that home screen app, not in Safari. The two keep separate data, and Safari can delete a website's data after 7 days without a visit.

**Android:** open the link in Chrome, open the menu, then choose **Add to Home screen**.

**Move your data over:** export a backup on the first device and send the file to the other one. There, choose **I have a backup file** on the first screen. The two devices do not stay in step, so pick one as your main device.

## How your privacy is protected

- **Encryption:** everything saved is encrypted with AES-256. The key is made from your passcode with PBKDF2 (SHA-512, 600,000 rounds), which makes guessing slow. The passcode itself is never saved.
- **Locking:** the dashboard locks after 5 minutes without activity, when the page is closed or reloaded, and when you choose **Lock**. Locking clears your data from the page.
- **No sending:** the page tells the browser to refuse background requests, form posts and anything loaded from other websites. This is a strong second layer and not an absolute guarantee, because it does not stop a page from opening another address. The code has no analytics, ads or outside links.

What it cannot protect against:

- Someone looking at the screen, or using the device, while the dashboard is unlocked.
- Browser extensions, which can read any open page. Use a browser profile with few extensions.
- Malware on your device.
- Someone taking over your GitHub account and changing the code. Turn on two-factor sign-in at **github.com, Settings, Password and authentication**.
- Other websites published from the same GitHub account share this browser storage. They would see only encrypted data.
- GitHub sees the internet address (IP address) of whoever opens the page, as every website does. It never receives your data.

Never upload real bank statements to this repository, and never paste them into a chat. If an import goes wrong, the first line of the file (the column names) is enough to work out why.

## Change something later

Open Claude Code, pick this repository, and say what you want in plain English, such as "add a chart for groceries". The website updates once the change is merged into `main`.

## For developers

Plain HTML, CSS and JavaScript with no build step. Open `index.html` directly or serve the folder. Run the tests from the repository root with `node --test` (Node 22 or newer).

| File | Purpose |
|---|---|
| `js/core.js` | Dates, amounts, CSV reading, duplicates, categories, totals. No browser access. |
| `js/crypto.js` | Key derivation, encryption, file format. |
| `js/store.js` | The only file that reads or writes browser storage. |
| `js/lock.js` | Passcode screens and automatic locking. |
| `js/import.js` | Bank CSV import. |
| `js/view-*.js` | One file for each tab. |
| `js/ui.js`, `js/charts.js`, `js/app.js` | Shared interface pieces, charts, and the frame. |
| `vendor/` | Chart.js and Papa Parse, unmodified, with their licenses. |
