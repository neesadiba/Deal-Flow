const Airtable = require('airtable');
const nodemailer = require('nodemailer');
const cron = require('node-cron');

// ─── CONFIG ───────────────────────────────────────────────
const CONFIG = {
  airtable: {
    apiKey: process.env.AIRTABLE_API_KEY,
    baseId: process.env.AIRTABLE_BASE_ID,
    tableName: process.env.AIRTABLE_TABLE_NAME,
  },
  fields: {
    date:     process.env.FIELD_DATE     || 'Date',
    geo:      process.env.FIELD_GEO      || 'Geography',
    sector:   process.env.FIELD_SECTOR   || 'Sector',
    raise:    process.env.FIELD_RAISE    || 'Requested Raise',
    stage:    process.env.FIELD_STAGE    || 'Stage',
    status:   process.env.FIELD_STATUS   || 'Status',
  },
  email: {
    from:     process.env.EMAIL_FROM,       // your Gmail address
    password: process.env.EMAIL_PASSWORD,   // Gmail App Password
    to:       process.env.EMAIL_TO,         // recipient(s), comma-separated
  }
};
// ──────────────────────────────────────────────────────────

// Fetch all records from Airtable
async function fetchRecords() {
  const base = new Airtable({ apiKey: CONFIG.airtable.apiKey }).base(CONFIG.airtable.baseId);
  const records = [];
  await base(CONFIG.airtable.tableName).select({ pageSize: 100 }).eachPage((page, next) => {
    records.push(...page);
    next();
  });
  return records;
}

// Filter records to a specific month
function filterByMonth(records, year, month) {
  return records.filter(r => {
    const raw = r.fields[CONFIG.fields.date];
    if (!raw) return false;
    const d = new Date(raw);
    return d.getFullYear() === year && d.getMonth() === month;
  });
}

// Count records by a field
function countBy(records, field) {
  const counts = {};
  records.forEach(r => {
    let val = r.fields[field];
    if (Array.isArray(val)) val = val.join(', ');
    val = val ? String(val).trim() : 'Unknown';
    counts[val] = (counts[val] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

// Parse raise value to number
function parseRaise(val) {
  if (!val) return null;
  if (typeof val === 'number') return val;
  const n = parseFloat(String(val).replace(/[^0-9.]/g, ''));
  return isNaN(n) ? null : n;
}

function formatMoney(n) {
  if (!n) return 'N/A';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
  return '$' + n.toFixed(0);
}

function raiseBuckets(records) {
  const b = { '<$1M': 0, '$1M–5M': 0, '$5M–15M': 0, '$15M–50M': 0, '>$50M': 0 };
  records.forEach(r => {
    const n = parseRaise(r.fields[CONFIG.fields.raise]);
    if (n === null) return;
    if (n < 1e6) b['<$1M']++;
    else if (n < 5e6) b['$1M–5M']++;
    else if (n < 15e6) b['$5M–15M']++;
    else if (n < 50e6) b['$15M–50M']++;
    else b['>$50M']++;
  });
  return Object.entries(b);
}

// Build the HTML email report
function buildReport(records, monthLabel) {
  const total = records.length;
  const raises = records.map(r => parseRaise(r.fields[CONFIG.fields.raise])).filter(v => v !== null);
  const avgRaise = raises.length ? raises.reduce((a, b) => a + b, 0) / raises.length : null;
  const totalRaise = raises.reduce((a, b) => a + b, 0);
  const geoData   = countBy(records, CONFIG.fields.geo);
  const sectorData = countBy(records, CONFIG.fields.sector);
  const stageData  = countBy(records, CONFIG.fields.stage);
  const statusData = countBy(records, CONFIG.fields.status);
  const raiseData  = raiseBuckets(records);

  const barRow = (label, count, max, color) => `
    <tr>
      <td style="padding:4px 10px 4px 0;font-size:13px;color:#555;white-space:nowrap;min-width:120px">${label}</td>
      <td style="padding:4px 0">
        <div style="background:#eee;border-radius:4px;height:18px;width:100%;max-width:300px">
          <div style="background:${color};border-radius:4px;height:18px;width:${Math.round((count/max)*100)}%"></div>
        </div>
      </td>
      <td style="padding:4px 0 4px 10px;font-size:13px;font-weight:600;color:#222">${count}</td>
    </tr>`;

  const section = (title, rows, color = '#5a9e3f') => `
    <div style="margin-bottom:28px">
      <h3 style="margin:0 0 12px;font-size:15px;font-weight:600;color:#222;border-left:3px solid ${color};padding-left:10px">${title}</h3>
      <table style="width:100%;border-collapse:collapse">
        ${rows.map(([label, count]) => barRow(label, count, rows[0][1], color)).join('')}
      </table>
    </div>`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6f4;font-family:'Helvetica Neue',Arial,sans-serif">
  <div style="max-width:640px;margin:0 auto;padding:32px 16px">

    <!-- Header -->
    <div style="background:#1a2e10;border-radius:12px;padding:28px 32px;margin-bottom:24px">
      <div style="font-size:11px;letter-spacing:0.1em;color:#7ab648;text-transform:uppercase;margin-bottom:6px">Monthly Deal Flow Report</div>
      <h1 style="margin:0;font-size:26px;color:#e8eddf;font-weight:700">${monthLabel}</h1>
      <div style="font-size:13px;color:#7a8c6e;margin-top:6px">Generated automatically on ${new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</div>
    </div>

    <!-- Stats -->
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:24px">
      ${[
        ['Total Deals', total, '#1a2e10'],
        ['Avg Raise', formatMoney(avgRaise), '#1a3a2e'],
        ['Total Raise Ask', formatMoney(totalRaise || null), '#2e1a2e'],
      ].map(([label, val, bg]) => `
        <div style="background:${bg};border-radius:10px;padding:16px 18px;display:inline-block;min-width:0">
          <div style="font-size:10px;letter-spacing:0.08em;color:#7a8c6e;text-transform:uppercase;margin-bottom:6px">${label}</div>
          <div style="font-size:22px;font-weight:700;color:#e8eddf">${val}</div>
        </div>`).join('')}
    </div>

    <!-- Charts -->
    <div style="background:#fff;border-radius:12px;padding:28px 32px;margin-bottom:16px">
      ${section('By Geography', geoData, '#5a9e3f')}
      ${section('By Sector', sectorData, '#3f7a9e')}
      ${section('By Stage', stageData, '#9e7a3f')}
      ${section('By Status', statusData, '#9e3f5a')}
      ${section('By Raise Size', raiseData, '#3f5a9e')}
    </div>

    <!-- Footer -->
    <div style="text-align:center;font-size:12px;color:#aaa;padding:16px 0">
      Generated by your Deal Flow Report Engine · Data from Airtable
    </div>
  </div>
</body>
</html>`;
}

// Send the email
async function sendEmail(html, monthLabel) {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: CONFIG.email.from,
      pass: CONFIG.email.password,
    }
  });

  await transporter.sendMail({
    from: `Deal Flow Reports <${CONFIG.email.from}>`,
    to: CONFIG.email.to,
    subject: `📊 Deal Flow Report — ${monthLabel}`,
    html,
  });

  console.log(`✅ Report sent for ${monthLabel}`);
}

// Main: generate and send the report
async function generateReport() {
  console.log('Fetching Airtable records...');
  const allRecords = await fetchRecords();

  // Report for the PREVIOUS month (since we run on last day)
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // current month index
  const monthLabel = now.toLocaleString('default', { month: 'long', year: 'numeric' });

  const monthly = filterByMonth(allRecords, year, month);
  console.log(`Found ${monthly.length} deals for ${monthLabel}`);

  if (monthly.length === 0) {
    console.log('No deals found for this month — skipping email.');
    return;
  }

  const html = buildReport(monthly, monthLabel);
  await sendEmail(html, monthLabel);
}

// ─── SCHEDULER ────────────────────────────────────────────
// Runs at 8:00 AM on the last day of every month
// Cron: minute hour day-of-month month day-of-week
// "Last day of month" trick: run on 28,29,30,31 and check if tomorrow is the 1st
cron.schedule('0 8 28-31 * *', () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (tomorrow.getDate() === 1) {
    console.log('Last day of month — generating report...');
    generateReport().catch(console.error);
  }
});

console.log('🗓  Deal Flow Reporter is running. Waiting for end of month...');

// Uncomment the line below to test immediately without waiting for the schedule:
// generateReport().catch(console.error);
