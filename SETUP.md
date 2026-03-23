# Deal Flow Reporter — Setup Guide

## What this does
Runs a Node.js script on Render (free) that automatically emails you a deal flow
report on the last day of every month, pulling data directly from Airtable.

---

## Step 1 — Get your Airtable API Key
1. Go to https://airtable.com/create/tokens
2. Click "Create new token"
3. Name it "Deal Flow Reporter"
4. Add scope: `data.records:read`
5. Add your base under "Access"
6. Copy the token (starts with `pat...`)

---

## Step 2 — Set up Gmail App Password
Gmail requires an "App Password" instead of your real password.

1. Go to https://myaccount.google.com/security
2. Make sure 2-Step Verification is ON
3. Search for "App passwords" at the top
4. Create one named "Deal Flow Reporter"
5. Copy the 16-character password (e.g. `abcd efgh ijkl mnop`)

---

## Step 3 — Deploy to Render (free)

### 3a. Push code to GitHub
1. Go to https://github.com and create a free account if needed
2. Create a new repository called `dealflow-reporter`
3. Upload the three files: `index.js`, `package.json`, `.env.example`

### 3b. Create a Render account
1. Go to https://render.com and sign up free
2. Click "New +" → "Web Service"
3. Connect your GitHub account and select the `dealflow-reporter` repo
4. Set these options:
   - **Environment:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free

### 3c. Add environment variables in Render
In your Render service, go to **Environment** and add each variable:

| Key | Value |
|-----|-------|
| AIRTABLE_API_KEY | your pat... token |
| AIRTABLE_BASE_ID | your app... base ID |
| AIRTABLE_TABLE_NAME | exact table name |
| FIELD_DATE | exact column name for date |
| FIELD_GEO | exact column name for geography |
| FIELD_SECTOR | exact column name for sector |
| FIELD_RAISE | exact column name for raise amount |
| FIELD_STAGE | exact column name for stage |
| FIELD_STATUS | exact column name for status |
| EMAIL_FROM | your Gmail address |
| EMAIL_PASSWORD | your 16-char App Password |
| EMAIL_TO | email(s) to receive report |

Click **Save Changes** — Render will redeploy automatically.

---

## Step 4 — Test it
To trigger a test report immediately without waiting for end of month:

1. In `index.js`, find this line at the bottom:
   ```
   // generateReport().catch(console.error);
   ```
2. Remove the `//` at the start to uncomment it
3. Push to GitHub — Render will redeploy and send a test email

---

## How it works
- The script runs 24/7 on Render's free tier
- Every day at 8 AM, it checks if tomorrow is the 1st of the month
- If yes, it fetches all deals from Airtable for the current month
- It builds an HTML report with bar charts for every dimension
- It emails the report to whoever is in EMAIL_TO

---

## Troubleshooting
- **No email received:** Check Render logs for errors. Make sure your Gmail App Password is correct.
- **No deals in report:** Check that FIELD_DATE matches exactly the column name in Airtable (case-sensitive).
- **Airtable error:** Double-check AIRTABLE_BASE_ID (from the URL) and AIRTABLE_TABLE_NAME.
