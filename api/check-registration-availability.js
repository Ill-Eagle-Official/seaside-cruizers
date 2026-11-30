import { google } from 'googleapis';
import dotenv from 'dotenv';

dotenv.config();

let sheets = null;
let auth = null;
(function initializeGoogleSheets() {
  try {
    if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
      auth = new google.auth.GoogleAuth({
        credentials: {
          client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        },
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      sheets = google.sheets('v4');
    }
  } catch (err) {
    console.error('Google Sheets integration disabled - error:', err.message);
  }
})();

function registrationMax() {
  const parsed = parseInt(process.env.REGISTRATION_MAX_LIMIT || '500', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 500;
}

function countEntrants(values) {
  if (!values || values.length <= 1) return 0;
  return values.length - 1;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed. Use GET.' });
  }

  const maxLimit = registrationMax();

  if (process.env.REGISTRATION_CLOSED === 'true') {
    return res.status(200).json({
      available: false,
      currentCount: null,
      maxLimit,
      remaining: 0,
      message: 'Registration is closed.'
    });
  }

  if (!sheets || !auth) {
    return res.status(200).json({
      available: true,
      currentCount: 0,
      maxLimit,
      remaining: maxLimit,
      message: 'Google Sheets not configured - assuming available'
    });
  }

  try {
    const authClient = await auth.getClient();
    const accessToken = await authClient.getAccessToken();

    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${process.env.GOOGLE_SHEETS_ID}/values/Sheet1!A:A`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken.token}`,
      }
    });

    if (!response.ok) {
      throw new Error(`Google Sheets API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const currentCount = countEntrants(data.values);
    const remaining = Math.max(0, maxLimit - currentCount);
    const available = remaining > 0;

    return res.status(200).json({
      available,
      currentCount,
      maxLimit,
      remaining,
      message: available
        ? `${remaining} registration spots remaining`
        : 'Registration is full'
    });
  } catch (err) {
    console.error('Error checking registration availability:', err);
    return res.status(200).json({
      available: true,
      currentCount: 0,
      maxLimit,
      remaining: maxLimit,
      message: 'Unable to check availability - assuming available',
      error: err.message
    });
  }
}
