import React, { useState, useEffect } from 'react';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { systemAdminService } from '../../services/firebase/systemAdminService.js';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, USER_ROLES } from '../../models/schema.js';
import {
  Users,
  Shield,
  Search,
  Filter,
  RotateCw,
  UserCheck,
  UserPlus,
  Building2,
  Mail,
  AlertTriangle,
  FolderOpen,
  Ban,
  CheckCircle2,
} from 'lucide-react';

export const UserManagementPage = () => {
  const { currentUser, isDepartmentAdmin, isSuperAdmin } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);

  // Account provisioning form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingUid, setUpdatingUid] = useState(null);
  const [newAccount, setNewAccount] = useState({
    displayName: '',
    email: '',
    password: '',
    role: USER_ROLES.OFFICER,
    departmentId: 'water',
  });

  // Filters
  const [selectedRole, setSelectedRole] = useState('all');
  const [selectedDept, setSelectedDept] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchUsers = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const data = await systemAdminService.getUsers(currentUser, {
        role: selectedRole,
        departmentId: isDepartmentAdmin ? currentUser.departmentId : selectedDept,
        searchTerm,
      });
      setUsers(data);
    } catch (err) {
      console.error('Error loading users:', err);
      setError(err.message || 'Failed to load user directory.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchUsers();
    }
  }, [currentUser, selectedRole, selectedDept, searchTerm]);

  const handleOpenCreateForm = () => {
    setNewAccount({
      displayName: '',
      email: '',
      password: '',
      role: USER_ROLES.OFFICER,
      departmentId: isDepartmentAdmin ? currentUser.departmentId || 'water' : 'water',
    });
    setActionMessage(null);
    setShowCreateForm((prev) => !prev);
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setCreating(true);
    setActionMessage(null);

    try {
      const created = await systemAdminService.createManagedAccount(currentUser, {
        displayName: newAccount.displayName,
        email: newAccount.email,
        password: newAccount.password,
        role: isDepartmentAdmin ? USER_ROLES.OFFICER : newAccount.role,
        departmentId: isDepartmentAdmin ? currentUser.departmentId : newAccount.departmentId,
      });

      setActionMessage({
        type: 'success',
        text: `Provisioned ${created.role.replace('_', ' ')} account (${created.email}) for ${created.departmentId} department.`,
      });
      setShowCreateForm(false);
      setNewAccount((prev) => ({ ...prev, displayName: '', email: '', password: '' }));
      await fetchUsers(true);
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err.message || 'Failed to provision account.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (targetUser) => {
    const nextStatus = targetUser.accountStatus === 'suspended' ? 'active' : 'suspended';
    setUpdatingUid(targetUser.uid);
    setActionMessage(null);

    try {
      await systemAdminService.updateAccountStatus(currentUser, targetUser, nextStatus);
      setActionMessage({
        type: 'success',
        text: `Updated ${targetUser.email} status to ${nextStatus.toUpperCase()}.`,
      });
      await fetchUsers(true);
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err.message || 'Failed to update account status.',
      });
    } finally {
      setUpdatingUid(null);
    }
  };

  const canManageTargetUser = (targetUser) => {
    if (!targetUser || targetUser.uid === currentUser?.uid) return false;
    if (targetUser.role === USER_ROLES.SUPER_ADMIN) return false;
    if (isSuperAdmin) return true;
    if (isDepartmentAdmin) {
      return (
        targetUser.role === USER_ROLES.OFFICER &&
        targetUser.departmentId === currentUser?.departmentId
      );
    }
    return false;
  };

  const getRoleBadgeVariant = (role) => {
    switch (role) {
      case USER_ROLES.SUPER_ADMIN:
        return 'danger';
      case USER_ROLES.DEPARTMENT_ADMIN:
        return 'primary';
      case USER_ROLES.OFFICER:
        return 'warning';
      case USER_ROLES.CITIZEN:
        return 'info';
      default:
        return 'neutral';
    }
  };

  const getDepartmentLabel = (deptId) => {
    if (!deptId) return 'General / Citizen';
    const cat = Object.values(CATEGORIES).find((c) => c.id === deptId);
    return cat ? cat.departmentName : deptId.toUpperCase();
  };

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.75rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.75rem', margin: 0 }}>User & Role Directory</h1>
            <span className="badge badge-primary" style={{ fontSize: '0.75rem' }}>
              <Shield size={12} style={{ marginRight: '4px' }} />
              {isDepartmentAdmin
                ? `${currentUser?.departmentId?.toUpperCase()} Department Scope`
                : 'Executive Super Admin'}
            </span>
          </div>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem', margin: 0 }}>
            Authorized platform personnel, department assignments, and account role verification.
          </p>
        </div>

        {/* Action & Refresh Buttons */}
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          {(isSuperAdmin || isDepartmentAdmin) && (
            <Button
              variant="primary"
              size="sm"
              icon={UserPlus}
              onClick={handleOpenCreateForm}
            >
              {showCreateForm
                ? 'Close Provisioning Form'
                : isDepartmentAdmin
                ? 'Add Department Officer'
                : 'Provision Dept / Officer Account'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={RotateCw}
            loading={refreshing}
            disabled={loading || refreshing}
            onClick={() => fetchUsers(true)}
          >
            {refreshing ? 'Refreshing Directory...' : 'Refresh Users'}
          </Button>
        </div>
      </div>

      {actionMessage && (
        <div
          role="status"
          style={{
            marginBottom: '1.25rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.875rem',
            fontWeight: 500,
            background: actionMessage.type === 'success' ? 'var(--success-bg)' : 'var(--danger-bg)',
            color: actionMessage.type === 'success' ? 'var(--success-text)' : 'var(--danger-text)',
            border: `1px solid ${actionMessage.type === 'success' ? 'var(--success-solid)' : 'var(--danger-solid)'}`,
          }}
        >
          {actionMessage.text}
        </div>
      )}

      {showCreateForm && (
        <Card style={{ marginBottom: '1.5rem', border: '1px solid var(--primary-200)', background: 'var(--slate-50)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <div>
              <h2 style={{ fontSize: '1.05rem', margin: 0, color: 'var(--slate-900)' }}>
                {isDepartmentAdmin
                  ? `Provision New Officer (${currentUser?.departmentId?.toUpperCase()} Department)`
                  : 'Provision Department Admin or Officer Account'}
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--slate-600)', margin: '0.2rem 0 0 0' }}>
                {isDepartmentAdmin
                  ? 'Department Admins can create Officer accounts strictly within their own municipal department.'
                  : 'Super Admins can assign Department Admins and Officers across any active municipal department.'}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleCreateAccount}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)', marginBottom: '0.25rem' }}>
                Full Name
              </label>
              <input
                type="text"
                required
                className="form-input"
                placeholder="e.g., Field Inspector Priya"
                value={newAccount.displayName}
                onChange={(e) => setNewAccount((prev) => ({ ...prev, displayName: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)', marginBottom: '0.25rem' }}>
                Official Email
              </label>
              <input
                type="email"
                required
                className="form-input"
                placeholder="officer.name@civicpulse.org"
                value={newAccount.email}
                onChange={(e) => setNewAccount((prev) => ({ ...prev, email: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)', marginBottom: '0.25rem' }}>
                Initial Password (min 6 chars)
              </label>
              <input
                type="password"
                required
                minLength={6}
                className="form-input"
                placeholder="Strong temporary password"
                value={newAccount.password}
                onChange={(e) => setNewAccount((prev) => ({ ...prev, password: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)', marginBottom: '0.25rem' }}>
                Role
              </label>
              <select
                className="form-select"
                disabled={isDepartmentAdmin}
                value={isDepartmentAdmin ? USER_ROLES.OFFICER : newAccount.role}
                onChange={(e) => setNewAccount((prev) => ({ ...prev, role: e.target.value }))}
              >
                <option value={USER_ROLES.OFFICER}>Field Officer</option>
                {isSuperAdmin && (
                  <option value={USER_ROLES.DEPARTMENT_ADMIN}>Department Admin</option>
                )}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-700)', marginBottom: '0.25rem' }}>
                Department
              </label>
              <select
                className="form-select"
                disabled={isDepartmentAdmin}
                value={isDepartmentAdmin ? currentUser?.departmentId || '' : newAccount.departmentId}
                onChange={(e) => setNewAccount((prev) => ({ ...prev, departmentId: e.target.value }))}
              >
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.departmentName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Button type="submit" variant="primary" size="sm" icon={UserPlus} loading={creating}>
                {creating ? 'Creating...' : 'Create Account'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter Control Bar */}
      <Card style={{ marginBottom: '1.75rem', padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Filter size={16} style={{ color: 'var(--primary-700)' }} />
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-800)' }}>
            User Search & Filter Controls
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
            alignItems: 'center',
          }}
        >
          {/* Search Input */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Search Name or Email
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder="Search user profile..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem 0.4rem 2rem' }}
              />
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '0.6rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--slate-400)',
                }}
              />
            </div>
          </div>

          {/* Role Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Filter by Role
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem' }}
            >
              <option value="all">All Roles</option>
              <option value={USER_ROLES.OFFICER}>Department Officers</option>
              <option value={USER_ROLES.DEPARTMENT_ADMIN}>Department Administrators</option>
              {isSuperAdmin && <option value={USER_ROLES.SUPER_ADMIN}>Super Administrators</option>}
              {isSuperAdmin && <option value={USER_ROLES.CITIZEN}>Citizens</option>}
            </select>
          </div>

          {/* Department Filter (Super Admin only) */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Department Scope
            </label>
            {isSuperAdmin ? (
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="form-select"
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem' }}
              >
                <option value="all">All Departments</option>
                {Object.values(CATEGORIES).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.departmentName}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                disabled
                value={getDepartmentLabel(currentUser?.departmentId)}
                className="form-input"
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem', background: 'var(--slate-100)' }}
              />
            )}
          </div>
        </div>
      </Card>

      {/* Main Users Table */}
      {loading ? (
        <LoadingSpinner message="Retrieving authorized user profiles..." />
      ) : error ? (
        <Card style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <AlertTriangle size={40} style={{ color: 'var(--danger-solid)', margin: '0 auto 0.75rem auto' }} />
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>User Directory Error</h3>
          <p style={{ color: 'var(--slate-600)', marginBottom: '1.25rem' }}>{error}</p>
          <Button variant="primary" onClick={() => fetchUsers()}>
            Retry Loading
          </Button>
        </Card>
      ) : users.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
          <FolderOpen size={44} style={{ color: 'var(--slate-400)', margin: '0 auto 0.75rem auto' }} />
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.35rem', color: 'var(--slate-800)' }}>
            No users found
          </h3>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem', maxWidth: '420px', margin: '0 auto 1.25rem auto' }}>
            No user profiles match your currently selected filters.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSelectedRole('all');
              setSelectedDept('all');
              setSearchTerm('');
            }}
          >
            Reset Filters
          </Button>
        </Card>
      ) : (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)' }}>
              Displaying <strong>{users.length}</strong> registered accounts
            </span>
          </div>

          <div className="table-responsive" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', margin: 0, border: 'none', borderRadius: 0, boxShadow: 'none' }}>
            <table style={{ width: '100%', minWidth: '780px', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--slate-200)', textAlign: 'left' }}>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '180px' }}>User / Identity</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '120px' }}>Role</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '150px' }}>Department Allocation</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '100px', textAlign: 'center' }}>Account Status</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '110px', textAlign: 'right' }}>Joined / Active</th>
                  <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', minWidth: '120px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.uid || user.email} style={{ borderBottom: '1px solid var(--slate-100)' }}>
                    <td style={{ padding: '0.75rem 0.5rem' }}>
                      <div style={{ fontWeight: 700, color: 'var(--navy-deep)' }}>
                        {user.displayName || 'NagarMitra AI User'}
                      </div>
                      <div style={{ fontSize: '0.775rem', color: 'var(--slate-500)', fontFamily: 'var(--font-mono)' }}>
                        {user.email}
                      </div>
                    </td>

                    <td style={{ padding: '0.75rem 0.5rem' }}>
                      <Badge variant={getRoleBadgeVariant(user.role)} size="sm">
                        {user.role?.toUpperCase()}
                      </Badge>
                    </td>

                    <td style={{ padding: '0.75rem 0.5rem' }}>
                      {user.departmentId ? (
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--slate-800)' }}>
                            {getDepartmentLabel(user.departmentId)}
                          </div>
                          <span style={{ fontSize: '0.725rem', fontFamily: 'var(--font-mono)', color: 'var(--slate-400)' }}>
                            ID: {user.departmentId}
                          </span>
                        </div>
                      ) : user.role === USER_ROLES.SUPER_ADMIN ? (
                        <span style={{ color: 'var(--danger-text)', fontWeight: 600, fontSize: '0.8rem' }}>
                          Global Municipal Authority
                        </span>
                      ) : (
                        <span style={{ color: 'var(--slate-400)', fontSize: '0.8rem' }}>
                          Public Resident Submitter
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                      <Badge variant={user.accountStatus === 'active' ? 'success' : 'danger'} size="sm">
                        {user.accountStatus ? user.accountStatus.toUpperCase() : 'ACTIVE'}
                      </Badge>
                    </td>

                    <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right', color: 'var(--slate-500)', fontSize: '0.775rem' }}>
                      {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Active'}
                    </td>

                    <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>
                      {canManageTargetUser(user) ? (
                        <Button
                          variant={user.accountStatus === 'suspended' ? 'primary' : 'outline'}
                          size="sm"
                          icon={user.accountStatus === 'suspended' ? CheckCircle2 : Ban}
                          loading={updatingUid === user.uid}
                          disabled={updatingUid === user.uid}
                          onClick={() => handleToggleStatus(user)}
                        >
                          {user.accountStatus === 'suspended' ? 'Activate' : 'Suspend'}
                        </Button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
