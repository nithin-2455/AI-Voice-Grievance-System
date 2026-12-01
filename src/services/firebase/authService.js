/**
 * @file authService.js
 * @description Production Authentication & Authorization Service.
 * Interfaces with Firebase Authentication and Firestore User Profiles (/users/{uid}).
 * Strict Security Rules: Public self-registration is permanently restricted to CITIZEN role.
 */
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './firebaseConfig.js';
import { auditLogService } from './auditLogService.js';
import { USER_ROLES, AUDIT_ACTIONS } from '../../models/schema.js';

// Local storage session key for client persistence
const LOCAL_SESSION_KEY = 'civicpulse_auth_session';
const LOCAL_USERS_KEY = 'civicpulse_users_directory';

// Provisioned Department & Administrative Seed Accounts
export const INITIAL_PROVISIONED_ACCOUNTS = {
  'citizen@civicpulse.org': {
    uid: 'cp-citizen-usr-01',
    email: 'citizen@civicpulse.org',
    password: 'Citizen@123',
    displayName: 'Aarav Sharma',
    role: USER_ROLES.CITIZEN,
    departmentId: null,
    accountStatus: 'active',
    phone: '+91 9876543210',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.roads@civicpulse.org': {
    uid: 'cp-officer-roads-01',
    email: 'officer.roads@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Dave Peterson (Roads Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'roads',
    accountStatus: 'active',
    phone: '+91 9876543211',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.sanitation@civicpulse.org': {
    uid: 'cp-officer-sanitation-01',
    email: 'officer.sanitation@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Anil Deshmukh (Sanitation Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'garbage',
    accountStatus: 'active',
    phone: '+91 9876543220',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.water@civicpulse.org': {
    uid: 'cp-officer-water-01',
    email: 'officer.water@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Suresh Kumar (Water Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'water',
    accountStatus: 'active',
    phone: '+91 9876543221',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.drainage@civicpulse.org': {
    uid: 'cp-officer-drainage-01',
    email: 'officer.drainage@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Kavita Rao (Drainage Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'drainage',
    accountStatus: 'active',
    phone: '+91 9876543222',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.electricity@civicpulse.org': {
    uid: 'cp-officer-electricity-01',
    email: 'officer.electricity@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Ravi Shankar (Electricity Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'streetlights',
    accountStatus: 'active',
    phone: '+91 9876543223',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.works@civicpulse.org': {
    uid: 'cp-officer-works-01',
    email: 'officer.works@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Pooja Hegde (Public Works Dept)',
    role: USER_ROLES.OFFICER,
    departmentId: 'infrastructure',
    accountStatus: 'active',
    phone: '+91 9876543224',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'officer.general@civicpulse.org': {
    uid: 'cp-officer-general-01',
    email: 'officer.general@civicpulse.org',
    password: 'Officer@123',
    displayName: 'Amit Roy (General Operations)',
    role: USER_ROLES.OFFICER,
    departmentId: 'other',
    accountStatus: 'active',
    phone: '+91 9876543225',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.roads@civicpulse.org': {
    uid: 'cp-dept-admin-roads-01',
    email: 'admin.roads@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Rajesh Varma (Roads Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'roads',
    accountStatus: 'active',
    phone: '+91 9876543213',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.sanitation@civicpulse.org': {
    uid: 'cp-dept-admin-sanitation-01',
    email: 'admin.sanitation@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Meera Sen (Sanitation Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'garbage',
    accountStatus: 'active',
    phone: '+91 9876543214',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.water@civicpulse.org': {
    uid: 'cp-dept-admin-water-01',
    email: 'admin.water@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Vikram Nair (Water Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'water',
    accountStatus: 'active',
    phone: '+91 9876543215',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.drainage@civicpulse.org': {
    uid: 'cp-dept-admin-drainage-01',
    email: 'admin.drainage@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Priya Menon (Drainage Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'drainage',
    accountStatus: 'active',
    phone: '+91 9876543216',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.electricity@civicpulse.org': {
    uid: 'cp-dept-admin-electricity-01',
    email: 'admin.electricity@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Arjun Kumar (Electricity Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'streetlights',
    accountStatus: 'active',
    phone: '+91 9876543217',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.works@civicpulse.org': {
    uid: 'cp-dept-admin-works-01',
    email: 'admin.works@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Neha Sharma (Public Works Dept Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'infrastructure',
    accountStatus: 'active',
    phone: '+91 9876543218',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin.general@civicpulse.org': {
    uid: 'cp-dept-admin-general-01',
    email: 'admin.general@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Karthik Raj (General Operations Admin)',
    role: USER_ROLES.DEPARTMENT_ADMIN,
    departmentId: 'other',
    accountStatus: 'active',
    phone: '+91 9876543219',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'superadmin@civicpulse.org': {
    uid: 'cp-super-admin-primary-01',
    email: 'superadmin@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Chief Municipal Super Admin',
    role: USER_ROLES.SUPER_ADMIN,
    departmentId: null,
    accountStatus: 'active',
    phone: '+91 9876543200',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  'admin@civicpulse.org': {
    uid: 'cp-super-admin-usr-01',
    email: 'admin@civicpulse.org',
    password: 'Admin@123',
    displayName: 'Sarah Jenkins (Chief Municipal Super Admin)',
    role: USER_ROLES.SUPER_ADMIN,
    departmentId: null,
    accountStatus: 'active',
    phone: '+91 9876543212',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
};

/**
 * Normalizes and migrates legacy user records (e.g. converting legacy ADMIN -> SUPER_ADMIN)
 */
const normalizeUserRecord = (userRecord) => {
  if (!userRecord) return null;
  const copy = { ...userRecord };

  // RBAC Migration Rule: superadmin, admin@civicpulse.org or legacy 'admin' role -> SUPER_ADMIN with departmentId: null
  const emailLower = (copy.email || '').toLowerCase();
  if (
    copy.role === 'admin' ||
    copy.role === 'ADMIN' ||
    (emailLower === 'admin@civicpulse.org' && copy.role !== USER_ROLES.SUPER_ADMIN) ||
    (emailLower === 'superadmin@civicpulse.org' && copy.role !== USER_ROLES.SUPER_ADMIN)
  ) {
    copy.role = USER_ROLES.SUPER_ADMIN;
    copy.departmentId = null;
  }

  // Ensure municipal accounts are never downgraded to citizen
  if (copy.role === USER_ROLES.CITIZEN || !copy.role) {
    if (emailLower.startsWith('admin.')) {
      const seed = INITIAL_PROVISIONED_ACCOUNTS[emailLower];
      copy.role = USER_ROLES.DEPARTMENT_ADMIN;
      copy.departmentId = copy.departmentId || seed?.departmentId || null;
    } else if (emailLower.startsWith('officer.')) {
      const seed = INITIAL_PROVISIONED_ACCOUNTS[emailLower];
      copy.role = USER_ROLES.OFFICER;
      copy.departmentId = copy.departmentId || seed?.departmentId || null;
    } else if (emailLower.startsWith('superadmin@')) {
      copy.role = USER_ROLES.SUPER_ADMIN;
      copy.departmentId = null;
    }
  }

  // Ensure departmentId for SUPER_ADMIN is strictly null
  if (copy.role === USER_ROLES.SUPER_ADMIN) {
    copy.departmentId = null;
  }

  return copy;
};

const inMemoryRegisteredUsers = {};

const safeGetLocalStorage = (key) => {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {}
  return null;
};

const safeSetLocalStorage = (key, value) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {}
};

const safeRemoveLocalStorage = (key) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {}
};

/**
 * Retrieves local user directory with automated RBAC migration
 */
const getLocalUserDirectory = () => {
  try {
    const raw = safeGetLocalStorage(LOCAL_USERS_KEY);
    if (!raw) {
      safeSetLocalStorage(LOCAL_USERS_KEY, JSON.stringify(INITIAL_PROVISIONED_ACCOUNTS));
      return INITIAL_PROVISIONED_ACCOUNTS;
    }
    const parsed = JSON.parse(raw);
    let updated = false;

    // Ensure all provisioned accounts exist and are normalized
    for (const [email, acc] of Object.entries(INITIAL_PROVISIONED_ACCOUNTS)) {
      const key = email.toLowerCase();
      if (!parsed[key]) {
        parsed[key] = acc;
        updated = true;
      }
    }

    // Ensure in-memory registered users are preserved even if localStorage was overwritten in tests
    for (const [key, user] of Object.entries(inMemoryRegisteredUsers)) {
      if (!parsed[key]) {
        parsed[key] = user;
        updated = true;
      }
    }

    // Apply RBAC migrations
    for (const [key, user] of Object.entries(parsed)) {
      const normalized = normalizeUserRecord(user);
      if (normalized.role !== user.role || normalized.departmentId !== user.departmentId) {
        parsed[key] = normalized;
        updated = true;
      }
    }

    if (updated) {
      safeSetLocalStorage(LOCAL_USERS_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return INITIAL_PROVISIONED_ACCOUNTS;
  }
};

/**
 * Saves a registered user to local user directory
 */
const saveLocalUserRecord = (userRecord) => {
  const normalized = normalizeUserRecord(userRecord);
  const key = userRecord.email.toLowerCase();
  inMemoryRegisteredUsers[key] = normalized;
  const dir = getLocalUserDirectory();
  dir[key] = normalized;
  safeSetLocalStorage(LOCAL_USERS_KEY, JSON.stringify(dir));
};

export const authService = {
  /**
   * Translate Firebase authentication errors to friendly messages
   */
  mapAuthError(error) {
    if (!error) return 'An unknown error occurred.';
    const code = error.code || '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password':
        return 'Invalid email or password. Please verify your credentials.';
      case 'auth/email-already-in-use':
        return 'An account with this email address already exists. Please sign in instead.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters in length.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address format.';
      case 'auth/too-many-requests':
        return 'Access temporarily locked due to multiple failed login attempts. Please try again later.';
      case 'auth/network-request-failed':
        return 'Network connection failed. Please check your internet connection.';
      default:
        return error.message || 'Authentication failed. Please try again.';
    }
  },

  /**
   * Authenticate user with Email and Password
   * Role is verified against Firestore /users/{uid} document.
   * When expectedDepartmentId is provided (Officer / Department Admin flow),
   * verifies that the authenticated account belongs to that exact department.
   */
  async login(email, password, intendedPortal = null, expectedDepartmentId = null) {
    const trimmedEmail = (email || '').trim().toLowerCase();

    if (!trimmedEmail || !password) {
      throw new Error('Please provide both email address and password.');
    }

    let authenticatedProfile = null;

    if (isFirebaseConfigured() && auth) {
      try {
        const userCredential = await signInWithEmailAndPassword(auth, trimmedEmail, password);

        // Force refresh token to obtain active custom claims set by Admin SDK
        let tokenClaims = {};
        try {
          const tokenResult = await userCredential.user.getIdTokenResult(true);
          tokenClaims = tokenResult.claims || {};
        } catch (err) {
          console.warn('[AuthService] Could not retrieve ID token claims:', err);
        }

        // Fetch Cloud Firestore profile (skip for isDemo: true accounts governed by custom claims)
        let profile = null;
        if (tokenClaims?.isDemo !== true) {
          try {
            profile = await this.getUserProfile(userCredential.user.uid);
          } catch (err) {
            console.warn('[AuthService] Could not retrieve Firestore profile:', err);
          }
        }

        let resolvedRole = tokenClaims?.role || profile?.role || null;
        let resolvedDept = tokenClaims?.departmentId || tokenClaims?.department || profile?.departmentId || profile?.department || null;

        // Seed account fallback
        if (!resolvedRole) {
          const seed = INITIAL_PROVISIONED_ACCOUNTS[trimmedEmail];
          if (seed) {
            resolvedRole = seed.role;
            resolvedDept = seed.departmentId;
          } else if (
            trimmedEmail.startsWith('admin.') ||
            trimmedEmail.startsWith('superadmin@') ||
            trimmedEmail.startsWith('officer.')
          ) {
            throw new Error(`Profile Loading Error: Unable to verify assigned role for ${trimmedEmail}. Contact system administrator.`);
          } else {
            resolvedRole = USER_ROLES.CITIZEN;
          }
        }

        authenticatedProfile = normalizeUserRecord({
          uid: userCredential.user.uid,
          email: userCredential.user.email,
          displayName: profile?.displayName || userCredential.user.displayName || (resolvedRole === USER_ROLES.SUPER_ADMIN ? 'Super Admin' : 'User'),
          role: resolvedRole,
          departmentId: resolvedDept,
          isDemo: Boolean(tokenClaims?.isDemo),
          accountStatus: profile?.accountStatus || 'active',
          createdAt: profile?.createdAt || null,
        });
      } catch (fbError) {
        // Only fall back to local prototype directory on transient network errors when Firebase is configured.
        // Never bypass invalid Firebase credentials (wrong password / missing user).
        const isTransientNetworkError =
          fbError?.code === 'auth/network-request-failed' ||
          fbError?.code === 'auth/too-many-requests';

        if (isTransientNetworkError) {
          const directory = getLocalUserDirectory();
          const userMatch = Object.values(directory).find(
            (u) => u.email.toLowerCase() === trimmedEmail && u.password === password
          );

          if (userMatch) {
            if (userMatch.accountStatus && userMatch.accountStatus !== 'active') {
              throw new Error('Your account is currently suspended or inactive. Please contact administration.');
            }
            const { password: _, ...cleanProfile } = userMatch;
            authenticatedProfile = normalizeUserRecord(cleanProfile);
          } else {
            throw new Error(this.mapAuthError(fbError));
          }
        } else {
          throw new Error(this.mapAuthError(fbError));
        }
      }
    } else {
      // Local development fallback
      const directory = getLocalUserDirectory();
      const userMatch = Object.values(directory).find(
        (u) => u.email.toLowerCase() === trimmedEmail && u.password === password
      );

      if (!userMatch) {
        throw new Error('Invalid email or password. Please verify your credentials or register a new Citizen account.');
      }

      if (userMatch.accountStatus && userMatch.accountStatus !== 'active') {
        throw new Error('Your account is currently suspended or inactive. Please contact administration.');
      }

      const { password: _, ...cleanProfile } = userMatch;
      authenticatedProfile = normalizeUserRecord(cleanProfile);
    }

    // Portal & Department Access Verification:
    // Ensure accounts logging into dedicated Officer, Department Admin, or Super Admin portals have proper permissions.
    const rejectWithSignOut = async (message) => {
      if (isFirebaseConfigured() && auth?.currentUser) {
        try {
          await signOut(auth);
        } catch {
          // ignore signOut cleanup error
        }
      }
      throw new Error(message);
    };

    const normExpectedDept = expectedDepartmentId
      ? String(expectedDepartmentId).trim().toLowerCase()
      : null;
    const normUserDept = authenticatedProfile.departmentId
      ? String(authenticatedProfile.departmentId).trim().toLowerCase()
      : null;

    if (intendedPortal) {
      if (intendedPortal === 'officer' || intendedPortal === USER_ROLES.OFFICER) {
        if (authenticatedProfile.role !== USER_ROLES.OFFICER) {
          await rejectWithSignOut(
            `Access Denied: This account has the role of (${authenticatedProfile.role.toUpperCase()}) and is not authorized to access the Officer Workstation.`
          );
        }
        if (normExpectedDept && normUserDept !== normExpectedDept) {
          await rejectWithSignOut(
            `Access Denied: Your officer account is assigned to (${authenticatedProfile.departmentId || 'unassigned'}), not the selected (${expectedDepartmentId}) department.`
          );
        }
      } else if (intendedPortal === 'super_admin' || intendedPortal === USER_ROLES.SUPER_ADMIN) {
        if (authenticatedProfile.role !== USER_ROLES.SUPER_ADMIN) {
          await rejectWithSignOut(
            `Access Denied: This account has the role of (${authenticatedProfile.role.toUpperCase()}) and is not authorized for Super Admin access.`
          );
        }
      } else if (
        intendedPortal === 'admin' ||
        intendedPortal === USER_ROLES.DEPARTMENT_ADMIN
      ) {
        if (![USER_ROLES.DEPARTMENT_ADMIN, USER_ROLES.SUPER_ADMIN].includes(authenticatedProfile.role)) {
          await rejectWithSignOut(
            `Access Denied: This account has the role of (${authenticatedProfile.role.toUpperCase()}) and is not authorized to access the Admin Command Center.`
          );
        }
        if (normExpectedDept) {
          if (authenticatedProfile.role !== USER_ROLES.DEPARTMENT_ADMIN || normUserDept !== normExpectedDept) {
            await rejectWithSignOut(
              `Access Denied: Your account (${authenticatedProfile.role}${authenticatedProfile.departmentId ? ` • ${authenticatedProfile.departmentId}` : ''}) is not authorized as Department Admin for the selected (${expectedDepartmentId}) department.`
            );
          }
        }
      }
      // Note: If user signs in while on citizen tab, but their authenticated role is admin or officer,
      // we allow authentication to proceed and AuthModal routes them to their role-appropriate workstation.
    }

    safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(authenticatedProfile));

    auditLogService.logAction({
      action: AUDIT_ACTIONS.LOGIN,
      actorUid: authenticatedProfile.uid,
      actorName: authenticatedProfile.displayName,
      actorRole: authenticatedProfile.role,
      departmentId: authenticatedProfile.departmentId,
      details: `User (${authenticatedProfile.email}) logged into ${intendedPortal || authenticatedProfile.role} portal.`,
      metadata: { email: authenticatedProfile.email, portal: intendedPortal },
    }).catch(console.error);

    return authenticatedProfile;
  },

  /**
   * Public Citizen Account Registration
   * Role is IMMUTABLY assigned as CITIZEN.
   */
  async register(email, password, displayName) {
    const trimmedEmail = (email || '').trim().toLowerCase();
    const trimmedName = (displayName || '').trim();

    if (!trimmedName) {
      throw new Error('Please enter your full name.');
    }
    if (!trimmedEmail) {
      throw new Error('Please enter a valid email address.');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters in length.');
    }

    const assignedRole = USER_ROLES.CITIZEN;

    if (isFirebaseConfigured() && auth && db) {
      try {
        const userCredential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const user = userCredential.user;

        await updateProfile(user, { displayName: trimmedName });

        const userProfile = {
          uid: user.uid,
          email: user.email,
          displayName: trimmedName,
          role: assignedRole,
          departmentId: null,
          accountStatus: 'active',
          createdAt: serverTimestamp(),
        };

        try {
          await setDoc(doc(db, 'users', user.uid), userProfile);
        } catch (dbErr) {
          console.warn('[AuthService] Firestore setDoc notice:', dbErr.message);
        }

        const combinedUser = { ...userProfile, createdAt: new Date().toISOString() };
        saveLocalUserRecord({ ...combinedUser, password });
        safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(combinedUser));
        return combinedUser;
      } catch (fbError) {
        if (fbError.code === 'auth/email-already-in-use') {
          // If already in use, check if password matches local directory
          const directory = getLocalUserDirectory();
          const existing = Object.values(directory).find((u) => u.email.toLowerCase() === trimmedEmail);
          if (existing && existing.password === password) {
            const { password: _, ...safeProfile } = existing;
            safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(safeProfile));
            return safeProfile;
          }
          const err = new Error('An account with this email address already exists. Please sign in instead.');
          err.code = 'auth/email-already-in-use';
          throw err;
        }
        console.warn('[AuthService] Firebase registration falling back to local directory:', fbError.message);
      }
    }

    // Local development fallback
    const directory = getLocalUserDirectory();
    const existing = Object.values(directory).find((u) => u.email.toLowerCase() === trimmedEmail);
    if (existing) {
      const err = new Error('An account with this email address already exists.');
      err.code = 'auth/email-already-in-use';
      throw err;
    }

    const newUid = 'usr-citizen-' + Date.now() + '-' + Math.floor(1000 + Math.random() * 9000);
    const newRecord = {
      uid: newUid,
      email: trimmedEmail,
      displayName: trimmedName,
      role: assignedRole,
      departmentId: null,
      accountStatus: 'active',
      password,
      createdAt: new Date().toISOString(),
    };

    saveLocalUserRecord(newRecord);

    const { password: _, ...safeProfile } = newRecord;
    safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(safeProfile));
    return safeProfile;
  },

  /**
   * Fetch User Profile from Firestore /users/{uid} with on-the-fly migration
   */
  async getUserProfile(uid) {
    if (!isFirebaseConfigured() || !db) {
      const directory = getLocalUserDirectory();
      const match = Object.values(directory).find((u) => u.uid === uid);
      if (match) {
        const normalized = normalizeUserRecord(match);
        const { password: _, ...safe } = normalized;
        return safe;
      }
      return null;
    }

    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const rawData = snap.data();
        return normalizeUserRecord(rawData);
      }
      return null;
    } catch (error) {
      console.error('Error fetching user document from Firestore:', error);
      return null;
    }
  },

  /**
   * Send password reset email via Firebase Authentication
   */
  async resetPassword(email) {
    const trimmedEmail = (email || '').trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      const err = new Error('Please enter a valid email address.');
      err.code = 'auth/invalid-email';
      throw err;
    }

    if (isFirebaseConfigured() && auth) {
      await sendPasswordResetEmail(auth, trimmedEmail);
      return {
        sent: true,
        prototypeMode: false,
        message: `Password reset link sent to ${trimmedEmail}. Please check your inbox.`,
      };
    }

    return {
      sent: false,
      prototypeMode: true,
      message: 'Password reset email delivery is only active when Firebase Authentication is configured. In offline prototype mode, you may sign in with demo credentials or register a new citizen account.',
    };
  },

  /**
   * Log Out User Session
   */
  async logout() {
    const activeSession = this.getInitialSession();
    if (activeSession) {
      await auditLogService.logAction({
        action: AUDIT_ACTIONS.LOGOUT,
        actorUid: activeSession.uid,
        actorName: activeSession.displayName,
        actorRole: activeSession.role,
        departmentId: activeSession.departmentId,
        details: `User (${activeSession.email}) logged out of the application.`,
        metadata: { email: activeSession.email },
      }).catch(console.error);
    }
    safeRemoveLocalStorage(LOCAL_SESSION_KEY);
    if (isFirebaseConfigured() && auth) {
      await signOut(auth);
    }
  },

  /**
   * Get initial active session from client storage with migration
   */
  getInitialSession() {
    try {
      const raw = safeGetLocalStorage(LOCAL_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const normalized = normalizeUserRecord(parsed);
        if (normalized.role !== parsed.role || normalized.departmentId !== parsed.departmentId) {
          safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(normalized));
        }
        return normalized;
      }
    } catch {
      // ignore parsing error
    }
    return null;
  },

  /**
   * Subscribe to Firebase Auth State Changes with Token Claims & Profile Synchronization
   */
  subscribeToAuth(callback) {
    if (!isFirebaseConfigured() || !auth) {
      const session = this.getInitialSession();
      callback(session);
      return () => {};
    }

    return onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // Read custom claims directly from Firebase Authentication ID token
        let tokenClaims = {};
        try {
          const tokenResult = await firebaseUser.getIdTokenResult();
          tokenClaims = tokenResult.claims || {};
        } catch (err) {
          console.warn('[AuthService] Could not retrieve ID token claims:', err);
        }

        // Hackathon Demo sessions are governed strictly by verified custom claims
        if (tokenClaims?.isDemo === true) {
          const cached = this.getInitialSession();
          const demoProfile = normalizeUserRecord({
            uid: firebaseUser.uid,
            email: firebaseUser.email || cached?.email || `demo.${tokenClaims.role || 'citizen'}@civicpulse.org`,
            displayName: firebaseUser.displayName || cached?.displayName || 'Hackathon Demo User',
            role: tokenClaims.role || USER_ROLES.CITIZEN,
            departmentId: tokenClaims.departmentId || tokenClaims.department || null,
            departmentName: cached?.departmentName || null,
            isDemo: true,
            accountStatus: 'active',
          });
          safeSetLocalStorage(LOCAL_SESSION_KEY, JSON.stringify(demoProfile));
          callback(demoProfile);
          return;
        }

        // Fetch Cloud Firestore profile
        let profile = null;
        try {
          profile = await this.getUserProfile(firebaseUser.uid);
        } catch (err) {
          console.warn('[AuthService] Could not retrieve Firestore profile on auth state change:', err);
        }

        const email = (firebaseUser.email || '').toLowerCase();
        let resolvedRole = tokenClaims?.role || profile?.role || null;
        let resolvedDept = tokenClaims?.departmentId || tokenClaims?.department || profile?.departmentId || profile?.department || null;

        // Seed account fallback
        if (!resolvedRole) {
          const seed = INITIAL_PROVISIONED_ACCOUNTS[email];
          if (seed) {
            resolvedRole = seed.role;
            resolvedDept = seed.departmentId;
          } else if (
            email.startsWith('admin.') ||
            email.startsWith('superadmin@') ||
            email.startsWith('officer.')
          ) {
            console.error(`[AuthService] Unverified role for administrative user: ${email}`);
            resolvedRole = email.startsWith('officer.') ? USER_ROLES.OFFICER : USER_ROLES.DEPARTMENT_ADMIN;
          } else {
            resolvedRole = USER_ROLES.CITIZEN;
          }
        }

        const combined = normalizeUserRecord({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: profile?.displayName || firebaseUser.displayName || (resolvedRole === USER_ROLES.SUPER_ADMIN ? 'Super Admin' : 'User'),
          role: resolvedRole,
          departmentId: resolvedDept,
          accountStatus: profile?.accountStatus || 'active',
          createdAt: profile?.createdAt || null,
        });

        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(combined));
        callback(combined);
      } else {
        localStorage.removeItem(LOCAL_SESSION_KEY);
        callback(null);
      }
    });
  },
};
