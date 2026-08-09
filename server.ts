import express from 'express';
import path from 'path';
import multer from 'multer';
import JSZip from 'jszip';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { extractTableWithMetadata, parseTextFallbackTableSegments } from './src/lib/extractWordTable';
import { optionalAuth, AuthRequest } from './src/middleware/auth.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB file limit
});

function parseFallbackTextTable(text: string): { location: string | null; date: string | null; table: any[] } {
  let location: string | null = null;
  let date: string | null = null;

  const locMatch = text.match(/Location\s*[:\-\=]\s*([^\r\n;]+)/i);
  if (locMatch) location = locMatch[1].trim();

  const dateMatch = text.match(/Date\s*\(?s?\)?\s*[:\-\=]\s*([^\r\n;]+)/i);
  if (dateMatch) date = dateMatch[1].trim();

  const table = parseTextFallbackTableSegments(text);

  return { location, date, table };
}

async function extractDocContentText(buffer: Buffer): Promise<string> {
  // Check if ZIP / DOCX (50 4B 03 04)
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const docXmlEntry = zip.file('word/document.xml');
      if (docXmlEntry) {
        const xmlText = await docXmlEntry.async('string');
        return xmlText;
      }
    } catch (e) {
      console.warn('JSZip extraction in server fallback failed:', e);
    }
  }

  // Binary .doc or fallback text extraction
  const strUtf8 = buffer.toString('utf-8').replace(/[^\x20-\x7E\t\r\n]/g, ' ');
  const strUtf16 = buffer.toString('utf-16le').replace(/[^\x20-\x7E\t\r\n]/g, ' ');

  const cleanUtf8 = strUtf8.split(/\s+/).filter((s) => s.length > 1).join(' ');
  const cleanUtf16 = strUtf16.split(/\s+/).filter((s) => s.length > 1).join(' ');

  return `[UTF-8 Extracted Text]\n${cleanUtf8.slice(0, 40000)}\n\n[UTF-16 Extracted Text]\n${cleanUtf16.slice(0, 40000)}`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Enable trust proxy so express-rate-limit accurately identifies client IPs behind reverse proxies (nginx/Cloud Run)
  app.set('trust proxy', 1);

  // 1. Security Headers (Helmet) - Protect against XSS, MIME-sniffing, clickjacking while allowing iframe preview
  app.use(
    helmet({
      contentSecurityPolicy: false, // Disabled CSP so iframe preview & inline scripts work smoothly
      frameguard: false, // Allowed preview rendering inside iframe
      crossOriginEmbedderPolicy: false,
      hidePoweredBy: true,
      xssFilter: true,
      noSniff: true,
    })
  );

  // 2. Anti-DDoS Rate Limiters
  // Global API Rate Limiter: Max 300 requests per 15 minutes per IP
  const globalApiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { trustProxy: false },
    message: { error: 'Too many requests from this IP, please try again after 15 minutes.' },
  });

  // Document Upload Rate Limiter: Max 20 parsing requests per 15 mins to prevent CPU/Gemini API abuse
  const docParseLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { trustProxy: false },
    message: { error: 'Upload rate limit exceeded. You can parse up to 20 documents per 15 minutes.' },
  });

  // DB Write / Mutation Rate Limiter: Max 60 write requests per 15 mins
  const dbMutationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { trustProxy: false },
    message: { error: 'Database mutation rate limit reached. Please wait a few minutes before saving or deleting again.' },
  });

  // Apply general API rate limiter
  app.use('/api/', globalApiLimiter);

  // 3. Request Body Limit - Protect against large payload buffer flooding (10MB JSON max)
  app.use(express.json({ limit: '10mb' }));

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // User Authentication & RBAC Endpoints
  app.post('/api/login', async (req, res) => {
    try {
      const { userid, password } = req.body || {};
      const { validateLoginCredentials } = await import('./src/db/userAuthStore.ts');
      const result = await validateLoginCredentials(userid || '', password || '');

      if (result.success && result.user) {
        return res.json({
          status: 'success',
          user: {
            id: result.user.id,
            userid: result.user.userid,
            role: result.user.role,
          },
        });
      } else {
        return res.status(401).json({ error: result.error || 'Invalid User ID or Password' });
      }
    } catch (err: any) {
      console.error('API POST /api/login error:', err);
      return res.status(500).json({ error: 'Server authentication error' });
    }
  });

  app.get('/api/user-role', async (req, res) => {
    try {
      const queryUser = (req.query.email as string) || (req.query.userid as string) || '';
      const { normalizeUserid } = await import('./src/db/userAuthStore.ts');
      const useridKey = normalizeUserid(queryUser);

      let role = 'viewer';
      if (useridKey === 'admin') role = 'admin';
      else if (useridKey === 'admin user') role = 'admin_user';
      else if (useridKey === 'user') role = 'viewer';

      return res.json({ status: 'success', userid: useridKey, role });
    } catch (err: any) {
      console.error('API GET /api/user-role error:', err);
      return res.status(500).json({ error: 'Failed to determine user role' });
    }
  });

  app.get('/api/admin-users', async (req, res) => {
    try {
      const { getAllUserAccounts } = await import('./src/db/userAuthStore.ts');
      const users = await getAllUserAccounts();
      return res.json({ status: 'success', users });
    } catch (err: any) {
      console.error('API GET /api/admin-users error:', err);
      return res.status(500).json({ error: 'Failed to fetch admin users' });
    }
  });

  app.post('/api/admin-users', dbMutationLimiter, async (req, res) => {
    try {
      const { username, role, password } = req.body;
      if (!username || !role) {
        return res.status(400).json({ error: 'User ID and role are required' });
      }

      const { addUserAccount } = await import('./src/db/userAuthStore.ts');
      const newUser = await addUserAccount(username, password || 'pmhbl12345', role as any);
      return res.json({ status: 'success', user: newUser });
    } catch (err: any) {
      console.error('API POST /api/admin-users error:', err);
      return res.status(500).json({ error: err.message || 'Failed to save user' });
    }
  });

  app.delete('/api/admin-users/:id', dbMutationLimiter, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return res.status(400).json({ error: 'Invalid user ID' });
      }

      const { deleteUserAccount } = await import('./src/db/userAuthStore.ts');
      await deleteUserAccount(id);
      return res.json({ status: 'success', deleted: true });
    } catch (err: any) {
      console.error('API DELETE /api/admin-users/:id error:', err);
      return res.status(500).json({ error: err.message || 'Failed to delete admin user' });
    }
  });

  // Studer Portal Location Authentication Credentials DB Endpoints
  app.get('/api/admin/studer-locations', async (req, res) => {
    try {
      const { getAllStuderLocationCredentials } = await import('./src/db/userAuthStore.ts');
      const list = await getAllStuderLocationCredentials();
      return res.json({ status: 'success', locations: list });
    } catch (err: any) {
      console.error('API GET /api/admin/studer-locations error:', err);
      return res.status(500).json({ error: 'Failed to fetch Studer location credentials from Admin DB' });
    }
  });

  app.post('/api/admin/studer-locations', dbMutationLimiter, async (req, res) => {
    try {
      const { station, email, password } = req.body || {};
      if (!station || !email || !password) {
        return res.status(400).json({ error: 'Location/Station code, email, and password are required' });
      }

      const { saveStuderLocationCredential } = await import('./src/db/userAuthStore.ts');
      const saved = await saveStuderLocationCredential(station, email, password);
      return res.json({
        status: 'success',
        location: saved,
        message: `Studer Portal credentials for location ${saved.station} successfully saved in Admin DB`,
      });
    } catch (err: any) {
      console.error('API POST /api/admin/studer-locations error:', err);
      return res.status(500).json({ error: err.message || 'Failed to save Studer location credentials' });
    }
  });

  app.delete('/api/admin/studer-locations/:id', dbMutationLimiter, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return res.status(400).json({ error: 'Invalid location credential ID' });
      }

      const { deleteStuderLocationCredential } = await import('./src/db/userAuthStore.ts');
      await deleteStuderLocationCredential(id);
      return res.json({ status: 'success', message: 'Location credential deleted successfully' });
    } catch (err: any) {
      console.error('API DELETE /api/admin/studer-locations error:', err);
      return res.status(500).json({ error: err.message || 'Failed to delete Studer location credentials' });
    }
  });

  // Cloud SQL Records Endpoints
  app.get('/api/records/options', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { getDistinctYearsAndLocations } = await import('./src/db/inspectionRecords.ts');
      const options = await getDistinctYearsAndLocations();
      return res.json({ status: 'success', ...options });
    } catch (err: any) {
      console.error('API GET /api/records/options error:', err);
      return res.status(500).json({ error: err.message || 'Failed to fetch options' });
    }
  });

  app.get('/api/records/compare', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { year, location } = req.query;
      const { getComparisonRecords } = await import('./src/db/inspectionRecords.ts');
      const records = await getComparisonRecords(
        typeof year === 'string' ? year : undefined,
        typeof location === 'string' ? location : undefined
      );
      return res.json({ status: 'success', count: records.length, records });
    } catch (err: any) {
      console.error('API GET /api/records/compare error:', err);
      return res.status(500).json({ error: err.message || 'Failed to fetch comparison records' });
    }
  });

  app.get('/api/records', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { year, location, season } = req.query;
      const { getInspectionRecords } = await import('./src/db/inspectionRecords.ts');
      const records = await getInspectionRecords(
        typeof year === 'string' ? year : undefined,
        typeof location === 'string' ? location : undefined,
        typeof season === 'string' ? season : undefined
      );
      return res.json({ status: 'success', count: records.length, records });
    } catch (err: any) {
      console.error('API GET /api/records error:', err);
      return res.status(500).json({ error: err.message || 'Failed to retrieve database records' });
    }
  });

  app.post('/api/records', dbMutationLimiter, optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { records } = req.body;
      if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'Request body must contain non-empty "records" array' });
      }

      const { upsertInspectionRecords } = await import('./src/db/inspectionRecords.ts');
      const result = await upsertInspectionRecords(records);
      return res.json({
        status: 'success',
        count: result.saved.length,
        totalReceived: result.totalReceived,
        uniqueRecordsProcessed: result.deduplicatedCount,
        records: result.saved
      });
    } catch (err: any) {
      console.error('API POST /api/records error:', err);
      return res.status(500).json({ error: err.message || 'Failed to save records to PostgreSQL database' });
    }
  });

  app.delete('/api/records', dbMutationLimiter, optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { records: batchRecords, year, location, earthPitNo, season } = req.body;

      // Handle batch deletion if array of records is provided
      if (Array.isArray(batchRecords) && batchRecords.length > 0) {
        let totalDeletedCount = 0;
        const allDeletedRecords: any[] = [];
        const errors: string[] = [];

        for (const item of batchRecords) {
          const itemPit = item.earthPitNo || item.earth_pit_no;
          if (!itemPit) continue;

          try {
            let itemDeleted = 0;
            let itemRecords: any[] = [];

            try {
              const { deleteInspectionRecordWithPrisma } = await import('./src/db/prisma.ts');
              const prismaRes = await deleteInspectionRecordWithPrisma(
                item.year,
                item.location,
                itemPit,
                item.season
              );
              itemDeleted = prismaRes.count;
              if (prismaRes.records) itemRecords = prismaRes.records;
            } catch {
              const { deleteInspectionRecord } = await import('./src/db/inspectionRecords.ts');
              const result = await deleteInspectionRecord(
                item.year,
                item.location,
                itemPit,
                item.season
              );
              itemDeleted = result ? result.length : 0;
              itemRecords = result || [];
            }

            if (itemDeleted === 0) {
              const { deleteInspectionRecord } = await import('./src/db/inspectionRecords.ts');
              const fallbackRes = await deleteInspectionRecord(
                item.year,
                item.location,
                itemPit,
                item.season
              );
              itemDeleted = fallbackRes ? fallbackRes.length : 0;
              itemRecords = fallbackRes || [];
            }

            totalDeletedCount += itemDeleted;
            if (itemRecords.length > 0) {
              allDeletedRecords.push(...itemRecords);
            }
          } catch (err: any) {
            errors.push(`Failed to delete ${itemPit}: ${err.message}`);
          }
        }

        return res.json({
          status: 'success',
          deletedCount: totalDeletedCount,
          tableName: 'inspection_records',
          deleted: allDeletedRecords,
          errors: errors.length > 0 ? errors : undefined,
        });
      }

      // Single record deletion
      if (!earthPitNo) {
        return res.status(400).json({ error: 'Missing required parameter: earthPitNo or records array' });
      }

      console.log(`[DELETE /api/records] Delete requested for table "inspection_records" with primary key fields:`, {
        tableName: 'inspection_records',
        primaryKeyColumns: ['year', 'location', 'season', 'earth_pit_no'],
        year,
        location,
        earthPitNo,
        season,
      });

      let deletedCount = 0;
      let deletedRecords: any[] = [];

      try {
        const { deleteInspectionRecordWithPrisma } = await import('./src/db/prisma.ts');
        const prismaRes = await deleteInspectionRecordWithPrisma(year, location, earthPitNo, season);
        deletedCount = prismaRes.count;
        if (prismaRes.records) {
          deletedRecords = prismaRes.records;
        }
      } catch (prismaErr) {
        console.warn('[DELETE /api/records] Prisma query failed, using Drizzle fallback:', prismaErr);
        const { deleteInspectionRecord } = await import('./src/db/inspectionRecords.ts');
        const result = await deleteInspectionRecord(year, location, earthPitNo, season);
        deletedCount = result ? result.length : 0;
        deletedRecords = result || [];
      }

      if (deletedCount === 0) {
        // Final fallback: try Drizzle if Prisma returned 0 deleted
        const { deleteInspectionRecord } = await import('./src/db/inspectionRecords.ts');
        const fallbackRes = await deleteInspectionRecord(year, location, earthPitNo, season);
        deletedCount = fallbackRes ? fallbackRes.length : 0;
        deletedRecords = fallbackRes || [];
      }

      if (deletedCount === 0) {
        return res.status(404).json({ error: `No matching record found to delete for Earth Pit "${earthPitNo}".` });
      }

      return res.json({
        status: 'success',
        deletedCount,
        tableName: 'inspection_records',
        primaryKeyUsed: { year, location, season, earthPitNo },
        deleted: deletedRecords,
      });
    } catch (err: any) {
      console.error('API DELETE /api/records error:', err);
      return res.status(500).json({ error: err.message || 'Failed to delete record from inspection_records' });
    }
  });

  // Server-side document parsing endpoint
  app.post('/api/parse-doc', docParseLimiter, (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: `File upload error: ${err.message}` });
      }
      next();
    });
  }, async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded. Please select a valid document.' });
      }

      const buffer = req.file.buffer;
      const fileName = req.file.originalname || 'uploaded_document.docx';

      // 1. Try standard XML extraction first
      try {
        const result = await extractTableWithMetadata(buffer, {
          dedupeRepeatedHeaderRows: true,
        });

        if (result && result.table && result.table.length > 0) {
          return res.json({
            location: result.location,
            date: result.date,
            table: result.table,
            fileName,
            source: 'xml-extractor',
          });
        }
      } catch (xmlError) {
        console.log('Standard XML extractor notice/fallback:', (xmlError as Error).message);
      }

      // 2. AI Fallback using Gemini API if key is available
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(422).json({
          error: 'Standard extraction could not read table and GEMINI_API_KEY is not configured for AI fallback.',
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const docContent = await extractDocContentText(buffer);

      const prompt = `You are an expert document parser. Below is the raw content/XML extracted from a Word document (${fileName}).
Extract the Inspection Location, Date, and Table data accurately.

Return ONLY a valid JSON object matching this exact schema:
{
  "location": "Location string if found, or null",
  "date": "Date string(s) if found, or null",
  "table": [
    {
      "Earth Pit No.": "EP-01",
      "Description": "Security room & street light Earth Grid",
      "EP. Value in ohm": "1.53",
      "Grid. Value in ohm": "0.58",
      "Check for External Damages": "Good",
      "Check for availability of Pit Markers": "Available",
      "Check continuity of Earthing conductors": "OK",
      "Remarks": ""
    }
  ]
}

Ensure all table column headers and all table row values are captured accurately without omitting any data rows.

Document Content:
${docContent}`;

      const CANDIDATE_MODELS = ['gemini-3.6-flash'];
      let responseText = '';

      for (const modelName of CANDIDATE_MODELS) {
        let attempts = 0;
        const maxAttempts = 2;

        while (attempts < maxAttempts && !responseText) {
          attempts++;
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              },
            });

            if (response.text) {
              responseText = response.text;
              break;
            }
          } catch (mErr: any) {
            console.warn(`Gemini model ${modelName} (attempt ${attempts}/${maxAttempts}) notice:`, mErr?.message || mErr);
            if (attempts < maxAttempts) {
              await new Promise((r) => setTimeout(r, 1000 * attempts));
            }
          }
        }

        if (responseText) break;
      }

      let parsedJson: any = { location: null, date: null, table: [] };

      if (responseText) {
        responseText = responseText.replace(/```json\s*/g, '').replace(/```\s*$/g, '').trim();
        try {
          parsedJson = JSON.parse(responseText);
        } catch (parseErr) {
          console.error('Failed to parse Gemini response as JSON:', responseText);
        }
      } else {
        console.warn('All Gemini candidate models failed/unavailable. Using heuristic text extractor fallback.');
        parsedJson = parseFallbackTextTable(docContent);
      }

      return res.json({
        location: parsedJson.location || null,
        date: parsedJson.date || null,
        table: Array.isArray(parsedJson.table) ? parsedJson.table : [],
        fileName,
        source: responseText ? 'gemini-ai' : 'regex-fallback',
      });
    } catch (err: any) {
      console.error('Document parsing error:', err);
      return res.status(500).json({
        error: err.message || 'Failed to parse document.',
      });
    }
  });

  // Helper function to authenticate with Studer Portal and extract session cookies
  async function loginStuderPortal(email?: string, password?: string, installationId?: string): Promise<string> {
    const userEmail = (email && email.trim()) ? email.trim() : 'lokeshsanil@petronetmhbl.com';
    const userPassword = (password && password.trim()) ? password.trim() : 'Studerneriya@123#';

    const params = new URLSearchParams();
    params.append('Email', userEmail);
    params.append('Password', userPassword);
    params.append('SessionActive', 'false');

    const response = await fetch('https://portal.studer-innotec.com/User/Login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
      },
      body: params.toString(),
      redirect: 'manual',
    });

    let rawCookies: string[] = [];
    if (typeof (response.headers as any).getSetCookie === 'function') {
      rawCookies = (response.headers as any).getSetCookie();
    } else {
      const header = response.headers.get('set-cookie');
      if (header) rawCookies = [header];
    }

    if (!rawCookies || rawCookies.length === 0) {
      throw new Error('No authentication cookies received from Studer Portal. Please verify your email and password.');
    }

    const cookiePairs: string[] = [];
    for (const c of rawCookies) {
      const firstPart = c.split(';')[0];
      if (firstPart && firstPart.includes('=')) {
        cookiePairs.push(firstPart.trim());
      }
    }

    let cookieHeader = cookiePairs.join('; ');
    if (!cookieHeader.includes('studerGdpr')) {
      cookieHeader += '; studerGdpr=1';
    }

    if (!cookieHeader.includes('.ASPXAUTH')) {
      throw new Error('Authentication failed on Studer Portal: Invalid email or password.');
    }

    // Initialize installation context in ASP.NET session
    try {
      if (installationId) {
        await fetch(`https://portal.studer-innotec.com/Installation/Select/${installationId}`, {
          method: 'GET',
          headers: {
            'Cookie': cookieHeader,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
          },
          redirect: 'manual',
        });
      }

      await fetch('https://portal.studer-innotec.com/Datalog/Index', {
        method: 'GET',
        headers: {
          'Cookie': cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
        },
        redirect: 'manual',
      });
    } catch (selErr) {
      console.warn('Installation selection warning:', selErr);
    }

    return cookieHeader;
  }

  // Dedicated Studer Login Endpoint
  app.post('/api/studer/login', async (req, res) => {
    try {
      const { getStuderPortalCredentials } = await import('./src/db/userAuthStore.ts');
      const dbCreds = await getStuderPortalCredentials();
      const email = req.body?.email || dbCreds.email;
      const password = req.body?.password || dbCreds.password;

      const sessionCookie = await loginStuderPortal(email, password);
      return res.json({
        status: 'success',
        sessionCookie,
        message: 'Successfully authenticated with Studer Innotec Portal',
      });
    } catch (err: any) {
      console.error('API /api/studer/login error:', err);
      return res.status(401).json({ error: err.message || 'Failed to authenticate with Studer portal' });
    }
  });

  // Studer Portal Solar Data API Proxy Endpoint
  app.all('/api/studer/solar', async (req, res) => {
    try {
      const body = req.body || {};
      const query = req.query || {};

      let startDateStr = body.startDate || query.startDate || '2026-06-01';
      let endDateStr = body.endDate || query.endDate || '2026-06-30';

      let startUnix = Math.floor(new Date(`${startDateStr}T00:00:00Z`).getTime() / 1000);
      let endUnix = Math.floor(new Date(`${endDateStr}T23:59:00Z`).getTime() / 1000);

      if (isNaN(startUnix)) startUnix = 1780272000;
      if (isNaN(endUnix)) endUnix = 1782863940;

      const requestedStation = body.station || body.installationId || query.station || query.installationId || 'SV-03';

      // Station / Installation Selection Mapping
      const stationMap: Record<string, string> = {
        'SV-01': '15545',
        'SV-1': '15545',
        'SV-02': '15578',
        'SV-2': '15578',
        'SV-03': '15540',
        'SV-3': '15540',
        'SV-04': '14099',
        'SV-4': '14099',
        'SV-05': '15581',
        'SV-5': '15581',
        'SV-06': '15534',
        'SV-6': '15534',
        'SV-07': '15538',
        'SV-7': '15538',
        'SV-08': '15543',
        'SV-8': '15543',
        'SV-09': '12712',
        'SV-9': '12712',
        'SV-10': '14114',
        '15545': '15545',
        '15578': '15578',
        '15540': '15540',
        '14099': '14099',
        '15581': '15581',
        '15534': '15534',
        '15538': '15538',
        '15543': '15543',
        '12712': '12712',
        '14114': '14114',
      };
      const targetInstallationId = stationMap[requestedStation.toUpperCase()] || stationMap[requestedStation] || '15540';

      // Step 1: Fetch location-specific credentials from Studer Portal Location Credentials table
      const { getStuderCredentialsByStation } = await import('./src/db/userAuthStore.ts');
      const locCreds = await getStuderCredentialsByStation(requestedStation);

      const email = (body.useCustomCredentials && body.email) ? body.email : locCreds.email;
      const password = (body.useCustomCredentials && body.password) ? body.password : locCreds.password;

      // Obtain a fresh session ID for the location credentials freshly on every request
      let activeCookie: string;
      try {
        activeCookie = await loginStuderPortal(email, password, targetInstallationId);
      } catch (authErr: any) {
        console.warn(`Authentication for station ${requestedStation} with email ${email} failed, trying admin/station fallbacks:`, authErr.message);
        try {
          activeCookie = await loginStuderPortal('rajasekaran@petronetmhbl.com', 'Admin@123', targetInstallationId);
        } catch (fbErr1: any) {
          try {
            activeCookie = await loginStuderPortal('ee.dkn@petronetmhbl.com', 'Petronet@123', targetInstallationId);
          } catch (fbErr2: any) {
            activeCookie = await loginStuderPortal('ee.mlr@petronetmhbl.com', 'Solar@123', targetInstallationId);
          }
        }
      }

      // Step 1: Set Date Range on Studer portal
      let setRangeRes = await fetch('https://portal.studer-innotec.com/Datalog/SetRangeDate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'Cookie': activeCookie,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({
          StartDate: startUnix,
          EndDate: endUnix,
        }),
      });

      // If session expired, retry once with fresh login
      if (!setRangeRes.ok) {
        console.warn(`Studer Portal SetRangeDate failed (${setRangeRes.status}). Attempting fresh login...`);
        activeCookie = await loginStuderPortal(email, password, targetInstallationId);
        setRangeRes = await fetch('https://portal.studer-innotec.com/Datalog/SetRangeDate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'Cookie': activeCookie,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
          },
          body: JSON.stringify({
            StartDate: startUnix,
            EndDate: endUnix,
          }),
        });
      }

      if (!setRangeRes.ok) {
        throw new Error(`Studer Portal SetRangeDate HTTP ${setRangeRes.status}`);
      }

      // Step 2: Fetch System Energy Analytics Summary (GetXtSysEA)
      let getDataRes = await fetch('https://portal.studer-innotec.com/Datalog/GetXtSysEA', {
        method: 'GET',
        headers: {
          'Accept': 'application/json, text/plain, */*',
          'X-Requested-With': 'XMLHttpRequest',
          'Cookie': activeCookie,
          'Referer': 'https://portal.studer-innotec.com/Datalog/Index',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
        },
      });

      let rawText = await getDataRes.text();

      // Fetch System Daily Energy time series (GetXtSysE) for bar charts
      let dailySeriesList: any[] = [];
      try {
        const getDailyRes = await fetch('https://portal.studer-innotec.com/Datalog/GetXtSysE', {
          method: 'GET',
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'X-Requested-With': 'XMLHttpRequest',
            'Cookie': activeCookie,
            'Referer': 'https://portal.studer-innotec.com/Datalog/Index',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
          },
        });
        if (getDailyRes.ok) {
          const dailyRawText = await getDailyRes.text();
          const parsedDailyStr = JSON.parse(dailyRawText);
          const parsedDaily = typeof parsedDailyStr === 'string' ? JSON.parse(parsedDailyStr) : parsedDailyStr;
          dailySeriesList = parsedDaily.series || [];
        }
      } catch (err) {
        console.warn('Failed to fetch GetXtSysE daily series:', err);
      }

      // If portal returned HTML (error page / redirect) or non-200, re-login and try again
      if (!getDataRes.ok || rawText.trim().startsWith('<')) {
        activeCookie = await loginStuderPortal(email, password, targetInstallationId);

        // Re-select target installation
        try {
          await fetch(`https://portal.studer-innotec.com/Installation/Select/${targetInstallationId}`, {
            method: 'GET',
            headers: {
              'Cookie': activeCookie,
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
            },
            redirect: 'manual',
          });
        } catch (e) {
          // ignore
        }

        // Re-apply range date
        await fetch('https://portal.studer-innotec.com/Datalog/SetRangeDate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'Cookie': activeCookie,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
          },
          body: JSON.stringify({
            StartDate: startUnix,
            EndDate: endUnix,
          }),
        });

        getDataRes = await fetch('https://portal.studer-innotec.com/Datalog/GetXtSysEA', {
          method: 'GET',
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'X-Requested-With': 'XMLHttpRequest',
            'Cookie': activeCookie,
            'Referer': 'https://portal.studer-innotec.com/Datalog/Index',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0.0.0 Safari/537.36',
          },
        });

        rawText = await getDataRes.text();
      }

      if (!getDataRes.ok || rawText.trim().startsWith('<')) {
        throw new Error('Studer portal returned an invalid HTML error response. Please check account credentials.');
      }

      let parsedData: any;
      try {
        const rawJsonString = JSON.parse(rawText);
        parsedData = typeof rawJsonString === 'string' ? JSON.parse(rawJsonString) : rawJsonString;
      } catch (jsonErr: any) {
        throw new Error('Failed to parse solar data JSON from Studer portal.');
      }

      // Extract specific solar values from series
      const seriesList = parsedData.series || [];

      let eAllSolar: number | null = null;
      let eAllConsumer: number | null = null;
      let eAllSrcConsumed: number | null = null;
      let solarCoveragePercent: number | null = null;
      let dateRangeText = '';
      let daysText = '';

      for (const item of seriesList) {
        if (item.userRef === 'text-e-solar' || item.name === 'eAllSolar') {
          eAllSolar = item.points?.[0]?.y ?? null;
        } else if (item.userRef === 'text-e-consumer' || item.name === 'eAllConsumer') {
          eAllConsumer = item.points?.[0]?.y ?? null;
        } else if (item.userRef === 'text-e-src' || item.name === 'eAllSrcConsumed') {
          eAllSrcConsumed = item.points?.[0]?.y ?? null;
        } else if (item.userRef === 'Solar coverage') {
          solarCoveragePercent = item.points?.[0]?.y ?? null;
        } else if (item.userRef === 'text-e-dates') {
          dateRangeText = item.name || '';
        } else if (item.userRef === 'text-e-days') {
          daysText = item.name || '';
        }
      }

      return res.json({
        status: 'success',
        sessionCookie: activeCookie,
        data: {
          eAllSolar,
          eAllConsumer,
          eAllSrcConsumed,
          solarCoveragePercent,
          dateRangeText,
          daysText,
          timestamp: new Date().toISOString(),
          series: seriesList,
          dailySeries: dailySeriesList,
        },
      });
    } catch (err: any) {
      console.error('API /api/studer/solar error:', err);
      return res.status(500).json({ error: err.message || 'Failed to fetch solar data from Studer portal' });
    }
  });

  // Catch-all API error handler to guarantee JSON error output
  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Express Server Error:', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error occurred.',
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Doc to Excel server running on http://0.0.0.0:${PORT}`);
    try {
      const { seedDatabaseIfEmptyOrNull } = await import('./src/db/seed.ts');
      await seedDatabaseIfEmptyOrNull();
    } catch (e) {
      console.error('Initial DB seed attempt failed:', e);
    }
  });
}

startServer();
