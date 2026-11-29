import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { USER_ROLES } from '../models/schema';
import { AppLayout } from '../components/layout/AppLayout';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { RoleGuard, ProtectedRoute } from './RoleGuard';

// Icons for sidebars
import {
  LayoutDashboard,
  PlusCircle,
  FileText,
  Inbox,
  Clock,
  CheckSquare,
  Building2,
  ListFilter,
  HardHat,
  Shield,
  Compass,
  BarChart3,
  Users,
  Sliders,
  Flame,
  ShieldAlert,
  MapPin,
  Star
} from 'lucide-react';

// Helper for lazy loading named exports
const lazyNamed = (factory, name) => React.lazy(() => factory().then(mod => ({ default: mod[name] })));

// Public & Auth Pages (Lazy loaded)
const LandingPage = lazyNamed(() => import('../pages/public/LandingPage'), 'LandingPage');
const PublicFeedPage = lazyNamed(() => import('../pages/public/PublicFeedPage'), 'PublicFeedPage');
const TrackGrievancePage = lazyNamed(() => import('../pages/public/TrackGrievancePage'), 'TrackGrievancePage');
const LoginPage = lazyNamed(() => import('../pages/auth/LoginPage'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('../pages/auth/RegisterPage'), 'RegisterPage');
const UnauthorizedPage = lazyNamed(() => import('../pages/auth/UnauthorizedPage'), 'UnauthorizedPage');
const NotFoundPage = lazyNamed(() => import('../pages/public/NotFoundPage'), 'NotFoundPage');

// Citizen Pages (Lazy loaded)
const CitizenDashboard = lazyNamed(() => import('../pages/citizen/CitizenDashboard'), 'CitizenDashboard');
const ReportGrievancePage = lazyNamed(() => import('../pages/citizen/ReportGrievancePage'), 'ReportGrievancePage');
const MyGrievancesPage = lazyNamed(() => import('../pages/citizen/MyGrievancesPage'), 'MyGrievancesPage');
const GrievanceDetailPage = lazyNamed(() => import('../pages/citizen/GrievanceDetailPage'), 'GrievanceDetailPage');

// Officer Pages (Lazy loaded)
const OfficerDashboard = lazyNamed(() => import('../pages/officer/OfficerDashboard'), 'OfficerDashboard');
const OfficerInboxPage = lazyNamed(() => import('../pages/officer/OfficerInboxPage'), 'OfficerInboxPage');
const OfficerActionPage = lazyNamed(() => import('../pages/officer/OfficerActionPage'), 'OfficerActionPage');

// Admin Pages (Lazy loaded)
const AdminDashboard = lazyNamed(() => import('../pages/admin/AdminDashboard'), 'AdminDashboard');
const AdminAnalyticsPage = lazyNamed(() => import('../pages/admin/AdminAnalyticsPage'), 'AdminAnalyticsPage');
const AdminDistrictsPage = lazyNamed(() => import('../pages/admin/AdminDistrictsPage'), 'AdminDistrictsPage');
const AdminHotspotsPage = lazyNamed(() => import('../pages/admin/AdminHotspotsPage'), 'AdminHotspotsPage');
const AdminFeedbackPage = lazyNamed(() => import('../pages/admin/AdminFeedbackPage'), 'AdminFeedbackPage');
const DepartmentsPage = lazyNamed(() => import('../pages/admin/DepartmentsPage'), 'DepartmentsPage');
const UserManagementPage = lazyNamed(() => import('../pages/admin/UserManagementPage'), 'UserManagementPage');
const SystemConfigurationPage = lazyNamed(() => import('../pages/admin/SystemConfigurationPage'), 'SystemConfigurationPage');
const SLAApprovalsPage = lazyNamed(() => import('../pages/admin/SLAApprovalsPage'), 'SLAApprovalsPage');
const VerificationQueuePage = lazyNamed(() => import('../pages/admin/VerificationQueuePage'), 'VerificationQueuePage');
const AuditLogsPage = lazyNamed(() => import('../pages/admin/AuditLogsPage'), 'AuditLogsPage');
const AdminAnomalyPage = lazyNamed(() => import('../pages/admin/AdminAnomalyPage'), 'AdminAnomalyPage');

const PageFallback = () => (
  <div className="flex items-center justify-center min-h-[300px] w-full" aria-busy="true">
    <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

// Navigation configurations for role-based dashboard sidebars
const citizenNav = [
  { to: '/citizen', label: 'Overview', labelKey: 'navigation.overview', icon: LayoutDashboard, end: true },
  { to: '/citizen/report', label: 'Report Grievance', labelKey: 'navigation.reportGrievance', icon: PlusCircle },
  { to: '/citizen/my-grievances', label: 'My Submissions', labelKey: 'navigation.mySubmissions', icon: FileText },
  { to: '/feed', label: 'Community Feed', labelKey: 'navigation.communityFeed', icon: Compass },
];

const officerNav = [
  { to: '/officer', label: 'Workstation Overview', labelKey: 'navigation.workstationOverview', icon: HardHat, end: true },
  { to: '/officer/inbox', label: 'Assigned Inbox', labelKey: 'navigation.assignedInbox', icon: Inbox },
];

const adminNav = [
  { to: '/admin', label: 'Command Overview', labelKey: 'navigation.commandOverview', icon: Shield, end: true },
  { to: '/admin/districts', label: 'District Intelligence', labelKey: 'navigation.districtIntelligence', icon: MapPin },
  { to: '/admin/anomalies', label: 'AI Anomaly Detection', labelKey: 'navigation.anomalyDetection', icon: ShieldAlert },
  { to: '/admin/hotspots', label: 'AI Location Hotspots', labelKey: 'navigation.locationHotspots', icon: Flame },
  { to: '/admin/analytics', label: 'Analytics & Intelligence', labelKey: 'navigation.analytics', icon: BarChart3 },
  { to: '/admin/feedback', label: 'Officer Feedback', labelKey: 'navigation.officerFeedback', icon: Star },
  { to: '/admin/departments', label: 'Departments', labelKey: 'navigation.departments', icon: Building2 },
  { to: '/admin/users', label: 'User Management', labelKey: 'navigation.userManagement', icon: Users },
  { to: '/admin/system-config', label: 'System Configuration', labelKey: 'navigation.systemConfig', icon: Sliders },
  { to: '/admin/sla-approvals', label: 'SLA Approvals', labelKey: 'navigation.slaApprovals', icon: Clock },
  { to: '/admin/verifications', label: 'Resolution Verifications', labelKey: 'navigation.verifications', icon: CheckSquare },
  { to: '/admin/audit-logs', label: 'System Audit Logs', labelKey: 'navigation.auditLogs', icon: ListFilter },
];

export const AppRoutes = () => {
  return (
    <React.Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Root Shell Layout */}
        <Route element={<AppLayout />}>
          {/* Public Landing & Auth Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Authenticated Community & Tracking Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/feed" element={<PublicFeedPage />} />
            <Route path="/track" element={<TrackGrievancePage />} />
          </Route>

          {/* Strictly Citizen Portal Routes */}
          <Route element={<RoleGuard allowedRoles={[USER_ROLES.CITIZEN]} />}>
            <Route path="/citizen" element={<DashboardLayout title="Citizen Portal" navItems={citizenNav} />}>
              <Route index element={<CitizenDashboard />} />
              <Route path="report" element={<ReportGrievancePage />} />
              <Route path="my-grievances" element={<MyGrievancesPage />} />
              <Route path="grievance/:id" element={<GrievanceDetailPage />} />
            </Route>
          </Route>

          {/* Strictly Department Officer Workstation Routes */}
          <Route element={<RoleGuard allowedRoles={[USER_ROLES.OFFICER]} />}>
            <Route path="/officer" element={<DashboardLayout title="Officer Workstation" navItems={officerNav} />}>
              <Route index element={<OfficerDashboard />} />
              <Route path="inbox" element={<OfficerInboxPage />} />
              <Route path="grievance/:id" element={<OfficerActionPage />} />
              <Route path="action/:id" element={<OfficerActionPage />} />
            </Route>
          </Route>

          {/* Department Admin & Super Admin Command Center Routes */}
          <Route
            element={
              <RoleGuard
                allowedRoles={[
                  USER_ROLES.DEPARTMENT_ADMIN,
                  USER_ROLES.SUPER_ADMIN,
                ]}
              />
            }
          >
            <Route path="/admin" element={<DashboardLayout title="Admin Command Center" navItems={adminNav} />}>
              <Route index element={<AdminDashboard />} />
              <Route path="districts" element={<AdminDistrictsPage />} />
              <Route path="anomalies" element={<AdminAnomalyPage />} />
              <Route path="hotspots" element={<AdminHotspotsPage />} />
              <Route path="analytics" element={<AdminAnalyticsPage />} />
              <Route path="feedback" element={<AdminFeedbackPage />} />
              <Route path="departments" element={<DepartmentsPage />} />
              <Route path="users" element={<UserManagementPage />} />
              <Route element={<RoleGuard allowedRoles={[USER_ROLES.SUPER_ADMIN]} />}>
                <Route path="system-config" element={<SystemConfigurationPage />} />
              </Route>
              <Route path="sla-approvals" element={<SLAApprovalsPage />} />
              <Route path="verifications" element={<VerificationQueuePage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
            </Route>
          </Route>

          {/* 404 Fallback */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </React.Suspense>
  );
};
