/**
 * @file provisionHackathonAccounts.js
 * @description Idempotent provisioning script for the 16 dedicated Hackathon Demo accounts
 * in Firebase project `nagarmitra-ai-233fa`.
 *
 * - 1 Hackathon Citizen (`hackathon.citizen@civicpulse.org`)
 * - 7 Hackathon Officers (`hackathon.officer.<dept>@civicpulse.org`)
 * - 7 Hackathon Department Admins (`hackathon.admin.<dept>@civicpulse.org`)
 * - 1 Hackathon Super Admin (`hackathon.superadmin@civicpulse.org`)
 *
 * Rules:
 * - Never overwrites existing accounts' passwords or claims.
 * - Never touches existing staff accounts.
 * - Sets `{ role, departmentId, department, isDemo: true }` custom claims on newly created accounts.
 */

import { auth, isConfiguredWithServiceAccount } from '../server/services/firebaseAdmin.js';

if (typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(); } catch {}
}

export const HACKATHON_ACCOUNTS = [
  // Citizen (1)
  {
    email: 'hackathon.citizen@civicpulse.org',
    password: 'HackCitizen@2026!',
    displayName: 'Hackathon Citizen (Demo)',
    role: 'citizen',
    departmentId: null,
  },
  // Officers (7)
  {
    email: 'hackathon.officer.roads@civicpulse.org',
    password: 'HackRoadsOff@2026!',
    displayName: 'Roads & Infrastructure Officer (Hackathon)',
    role: 'officer',
    departmentId: 'roads',
  },
  {
    email: 'hackathon.officer.drainage@civicpulse.org',
    password: 'HackDrainOff@2026!',
    displayName: 'Drainage & Sewerage Officer (Hackathon)',
    role: 'officer',
    departmentId: 'drainage',
  },
  {
    email: 'hackathon.officer.sanitation@civicpulse.org',
    password: 'HackSanitOff@2026!',
    displayName: 'Sanitation & Solid Waste Officer (Hackathon)',
    role: 'officer',
    departmentId: 'garbage',
  },
  {
    email: 'hackathon.officer.water@civicpulse.org',
    password: 'HackWaterOff@2026!',
    displayName: 'Water Supply & Quality Officer (Hackathon)',
    role: 'officer',
    departmentId: 'water',
  },
  {
    email: 'hackathon.officer.electricity@civicpulse.org',
    password: 'HackElecOff@2026!',
    displayName: 'Electricity & Streetlights Officer (Hackathon)',
    role: 'officer',
    departmentId: 'streetlights',
  },
  {
    email: 'hackathon.officer.works@civicpulse.org',
    password: 'HackWorksOff@2026!',
    displayName: 'Public Works & Infrastructure Officer (Hackathon)',
    role: 'officer',
    departmentId: 'infrastructure',
  },
  {
    email: 'hackathon.officer.general@civicpulse.org',
    password: 'HackGenOff@2026!',
    displayName: 'General Municipal Operations Officer (Hackathon)',
    role: 'officer',
    departmentId: 'other',
  },
  // Department Admins (7)
  {
    email: 'hackathon.admin.roads@civicpulse.org',
    password: 'HackRoadsAdm@2026!',
    displayName: 'Roads & Infrastructure Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'roads',
  },
  {
    email: 'hackathon.admin.drainage@civicpulse.org',
    password: 'HackDrainAdm@2026!',
    displayName: 'Drainage & Sewerage Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'drainage',
  },
  {
    email: 'hackathon.admin.sanitation@civicpulse.org',
    password: 'HackSanitAdm@2026!',
    displayName: 'Sanitation & Solid Waste Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'garbage',
  },
  {
    email: 'hackathon.admin.water@civicpulse.org',
    password: 'HackWaterAdm@2026!',
    displayName: 'Water Supply & Quality Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'water',
  },
  {
    email: 'hackathon.admin.electricity@civicpulse.org',
    password: 'HackElecAdm@2026!',
    displayName: 'Electricity & Streetlights Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'streetlights',
  },
  {
    email: 'hackathon.admin.works@civicpulse.org',
    password: 'HackWorksAdm@2026!',
    displayName: 'Public Works & Infrastructure Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'infrastructure',
  },
  {
    email: 'hackathon.admin.general@civicpulse.org',
    password: 'HackGenAdm@2026!',
    displayName: 'General Municipal Operations Admin (Hackathon)',
    role: 'department_admin',
    departmentId: 'other',
  },
  // Super Admin (1)
  {
    email: 'hackathon.superadmin@civicpulse.org',
    password: 'HackSuperAdm@2026!',
    displayName: 'Municipal Super Admin (Hackathon)',
    role: 'super_admin',
    departmentId: null,
  },
];

async function verifyPasswordSignIn(email, password, apiKey) {
  if (!apiKey) return { checked: false, valid: null, error: 'VITE_FIREBASE_API_KEY missing' };
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const data = await res.json().catch(() => ({}));
  return {
    checked: true,
    valid: Boolean(res.ok && data.idToken),
    error: res.ok ? null : (data.error?.message || `HTTP ${res.status}`),
  };
}

async function main() {
  if (!isConfiguredWithServiceAccount || !auth) {
    console.error('Firebase Admin SDK is not configured. Cannot provision hackathon accounts.');
    process.exit(1);
  }

  const apiKey = process.env.VITE_FIREBASE_API_KEY || '';
  const results = [];

  for (const acc of HACKATHON_ACCOUNTS) {
    let status = 'created';
    let uid = null;
    let claims = null;

    try {
      const existing = await auth.getUserByEmail(acc.email);
      status = 'existing_preserved';
      uid = existing.uid;
      claims = existing.customClaims || {};
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        const created = await auth.createUser({
          email: acc.email,
          password: acc.password,
          displayName: acc.displayName,
          emailVerified: true,
        });
        uid = created.uid;
        const targetClaims = {
          role: acc.role,
          departmentId: acc.departmentId,
          department: acc.departmentId,
          isDemo: true,
        };
        await auth.setCustomUserClaims(uid, targetClaims);
        claims = targetClaims;
      } else {
        results.push({ email: acc.email, status: 'error', error: err.message });
        continue;
      }
    }

    const pwdCheck = await verifyPasswordSignIn(acc.email, acc.password, apiKey);
    const claimsOk =
      claims?.role === acc.role &&
      (claims?.departmentId ?? null) === acc.departmentId &&
      claims?.isDemo === true;

    results.push({
      email: acc.email,
      uid,
      status,
      claimsOk,
      claims,
      pwdValid: pwdCheck.valid,
      pwdError: pwdCheck.error,
    });
  }

  console.log(JSON.stringify(results, null, 2));
}

const isDirect =
  process.argv[1] &&
  (process.argv[1].endsWith('provisionHackathonAccounts.js') ||
    process.argv[1].endsWith('provisionHackathonAccounts.mjs'));

if (isDirect) {
  main().catch((err) => {
    console.error('Provisioning failed:', err);
    process.exit(1);
  });
}
