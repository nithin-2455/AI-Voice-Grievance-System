import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { feedbackService } from '../../services/governance/feedbackService.js';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, USER_ROLES } from '../../models/schema.js';
import { getDistricts } from '../../models/locationMaster.js';
import {
  Star,
  Shield,
  Award,
  Users,
  Building2,
  MapPin,
  CheckCircle2,
  Clock,
  Sparkles,
  Info,
  RotateCw,
  Search,
  Filter,
  ChevronDown,
  ChevronUp,
  FileText,
  MessageSquare,
  AlertCircle,
  ThumbsUp,
  UserCheck,
} from 'lucide-react';

/**
 * StarRatingDisplay helper to render star icons with numerical score
 */
const StarRatingDisplay = ({ score, max = 5, size = 16, showScore = true }) => {
  const rounded = Math.round(Number(score || 0) * 10) / 10;
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
      {[...Array(max)].map((_, i) => {
        const starNum = i + 1;
        const isFilled = rounded >= starNum;
        const isHalf = !isFilled && rounded >= starNum - 0.5;
        return (
          <Star
            key={i}
            size={size}
            fill={isFilled ? '#eab308' : isHalf ? '#fde047' : 'none'}
            stroke={isFilled || isHalf ? '#ca8a04' : '#94a3b8'}
            strokeWidth={1.75}
          />
        );
      })}
      {showScore && (
        <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-700)', marginLeft: '0.25rem' }}>
          {rounded > 0 ? `${rounded} / ${max}` : 'N/A'}
        </span>
      )}
    </div>
  );
};

export const AdminFeedbackPage = () => {
  const { currentUser, isSuperAdmin, isDepartmentAdmin } = useAuth();

  // Primary Data State
  const [feedbackList, setFeedbackList] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Filter States
  const [selectedDept, setSelectedDept] = useState(
    isDepartmentAdmin && currentUser?.departmentId ? currentUser.departmentId : 'all'
  );
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [selectedOfficer, setSelectedOfficer] = useState('all');
  const [selectedRating, setSelectedRating] = useState('all'); // 'all' | '5' | '4' | '3' | '2' | '1'
  const [searchTerm, setSearchTerm] = useState('');

  // Accordion Expand State for Individual Feedback Cards
  const [expandedCards, setExpandedCards] = useState({});

  const districts = useMemo(() => getDistricts(), []);

  // Sync department filter if user is department admin
  useEffect(() => {
    if (isDepartmentAdmin && currentUser?.departmentId) {
      setSelectedDept(currentUser.departmentId);
    }
  }, [isDepartmentAdmin, currentUser]);

  const toggleExpand = (feedbackId) => {
    setExpandedCards((prev) => ({
      ...prev,
      [feedbackId]: !prev[feedbackId],
    }));
  };

  const expandAll = () => {
    const all = {};
    feedbackList.forEach((f) => {
      all[f.id || f.feedbackId] = true;
    });
    setExpandedCards(all);
  };

  const collapseAll = () => {
    setExpandedCards({});
  };

  // Fetch actual submitted feedback and officer analytics
  const loadFeedbackData = async (isManual = false) => {
    if (isManual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      // 1. Fetch individual feedback submissions
      const rawFeedback = await feedbackService.getAllFeedback(currentUser, {
        departmentId: selectedDept,
        district: selectedDistrict,
        officerId: selectedOfficer,
      });

      // 2. Fetch officer performance summary
      const analyticsData = await feedbackService.getOfficerPerformanceAnalytics(currentUser, {
        departmentId: selectedDept,
        district: selectedDistrict,
        officerId: selectedOfficer,
        dateRange: 'all_time',
      });

      setFeedbackList(rawFeedback || []);
      setAnalytics(analyticsData || null);
    } catch (err) {
      console.error('Error fetching admin officer feedback:', err);
      setError(err.message || 'Failed to load officer feedback records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadFeedbackData();
    }
  }, [currentUser, selectedDept, selectedDistrict, selectedOfficer]);

  // Client-side filtering for rating and search query
  const filteredFeedbackList = useMemo(() => {
    return feedbackList.filter((item) => {
      // Rating filter
      if (selectedRating !== 'all') {
        const targetRating = Number(selectedRating);
        const avgStar = Math.round(item.computedScores?.averageStarRating || item.responses?.q1_service_rating || 0);
        if (avgStar !== targetRating) return false;
      }

      // Search term filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const cid = (item.complaintId || '').toLowerCase();
        const offName = (item.officerName || '').toLowerCase();
        const offId = (item.assignedOfficerId || '').toLowerCase();
        const citizen = (item.citizenName || '').toLowerCase();
        const deptName = (item.departmentName || '').toLowerCase();
        const district = (item.district || '').toLowerCase();

        return (
          cid.includes(term) ||
          offName.includes(term) ||
          offId.includes(term) ||
          citizen.includes(term) ||
          deptName.includes(term) ||
          district.includes(term)
        );
      }

      return true;
    });
  }, [feedbackList, selectedRating, searchTerm]);

  // Unique officers derived from actual stored feedback
  const uniqueOfficers = useMemo(() => {
    const map = new Map();
    feedbackList.forEach((f) => {
      if (f.assignedOfficerId && !map.has(f.assignedOfficerId)) {
        map.set(f.assignedOfficerId, f.officerName || f.assignedOfficerId);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [feedbackList]);

  // Reset all filters
  const resetFilters = () => {
    if (isSuperAdmin) {
      setSelectedDept('all');
    }
    setSelectedDistrict('all');
    setSelectedOfficer('all');
    setSelectedRating('all');
    setSearchTerm('');
  };

  if (loading) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '1400px', margin: '0 auto' }}>
        <Card style={{ padding: '3rem', textAlign: 'center' }}>
          <LoadingSpinner message="Retrieving verified citizen feedback and officer evaluations..." />
        </Card>
      </div>
    );
  }

  const officerBreakdown = analytics?.officerBreakdown || [];
  const totalSubmissions = feedbackList.length;

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header Section */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Award size={26} style={{ color: 'var(--primary-700, #1d4ed8)' }} />
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0, color: 'var(--slate-900)' }}>
              Officer Feedback & Performance
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '0.25rem 0.6rem',
                borderRadius: '9999px',
                background: isSuperAdmin ? 'var(--purple-100, #f3e8ff)' : 'var(--blue-100, #dbeafe)',
                color: isSuperAdmin ? 'var(--purple-800, #6b21a8)' : 'var(--blue-800, #1e40af)',
                border: isSuperAdmin ? '1px solid var(--purple-200)' : '1px solid var(--blue-200)',
              }}
            >
              {isSuperAdmin ? 'Super Admin (All Departments)' : `Dept Admin (${currentUser?.departmentId?.toUpperCase()})`}
            </span>
          </div>
          <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.9rem', color: 'var(--slate-600)' }}>
            Inspect verified citizen feedback ratings, officer service quality evaluations, and resolution experience reports for closed grievances.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={RotateCw}
          loading={refreshing}
          disabled={loading || refreshing}
          onClick={() => loadFeedbackData(true)}
        >
          {refreshing ? 'Refreshing...' : 'Refresh Feedback'}
        </Button>
      </div>

      {/* Governance & Protocol Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.75rem',
          padding: '0.85rem 1.15rem',
          borderRadius: 'var(--radius-md, 8px)',
          background: 'var(--blue-50, #eff6ff)',
          border: '1px solid var(--blue-200, #bfdbfe)',
          color: 'var(--blue-900, #1e3a8a)',
          fontSize: '0.825rem',
          marginBottom: '1.5rem',
          lineHeight: '1.45',
        }}
      >
        <Shield size={18} style={{ color: 'var(--blue-600, #2563eb)', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Role-Based Administrative Transparency:</strong> Citizen feedback is captured strictly after formal administrative closure of complaints. Individual responses are tamper-proof and immutable. Officers are denied feedback read access to prevent retaliation against citizens. All analytics and submitted records below reflect actual stored data.
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <Card style={{ marginBottom: '1.5rem', border: '1px solid var(--danger-border)', background: 'var(--danger-bg)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger-text)', fontWeight: 600 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        </Card>
      )}

      {/* Interactive Filters Bar */}
      <Card style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Filter size={16} style={{ color: 'var(--primary-700)' }} />
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-800)' }}>
            Feedback Filters
          </span>
          {(selectedDept !== 'all' || selectedDistrict !== 'all' || selectedOfficer !== 'all' || selectedRating !== 'all' || searchTerm) && (
            <button
              onClick={resetFilters}
              style={{
                marginLeft: 'auto',
                background: 'none',
                border: 'none',
                color: 'var(--primary-700)',
                fontSize: '0.8rem',
                cursor: 'pointer',
                fontWeight: 600,
                textDecoration: 'underline',
              }}
            >
              Reset Filters
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
            alignItems: 'center',
          }}
        >
          {/* Department Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Department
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
                value={
                  Object.values(CATEGORIES).find((c) => c.id === currentUser?.departmentId)?.departmentName ||
                  currentUser?.departmentId?.toUpperCase()
                }
                className="form-input"
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem', background: 'var(--slate-100)' }}
              />
            )}
          </div>

          {/* District Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              District
            </label>
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem' }}
            >
              <option value="all">All Districts</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Officer Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Assigned Officer
            </label>
            <select
              value={selectedOfficer}
              onChange={(e) => setSelectedOfficer(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem' }}
            >
              <option value="all">All Officers & Queues</option>
              {uniqueOfficers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.id})
                </option>
              ))}
            </select>
          </div>

          {/* Rating Filter */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Star Rating
            </label>
            <select
              value={selectedRating}
              onChange={(e) => setSelectedRating(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem' }}
            >
              <option value="all">All Ratings</option>
              <option value="5">★ 5 Stars (Excellent)</option>
              <option value="4">★ 4 Stars (Good)</option>
              <option value="3">★ 3 Stars (Average)</option>
              <option value="2">★ 2 Stars (Needs Improvement)</option>
              <option value="1">★ 1 Star (Unsatisfactory)</option>
            </select>
          </div>

          {/* Search Query */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: '0.2rem' }}>
              Search Complaint / Officer / Citizen
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.6rem 0.4rem 1.8rem' }}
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
        </div>
      </Card>

      {/* KPI Summary Cards (Backed only by actual stored data) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <Card style={{ borderLeft: '4px solid var(--primary-600, #2563eb)' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
            Verified Submissions
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--slate-900)', marginTop: '0.25rem' }}>
            {totalSubmissions}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            {filteredFeedbackList.length} matching current filter
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #eab308' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
            Overall Service (Q1)
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#ca8a04', marginTop: '0.25rem' }}>
            ★ {analytics?.averageServiceRating ? analytics.averageServiceRating : '0.0'}
            <span style={{ fontSize: '0.85rem', color: 'var(--slate-400)', fontWeight: 500 }}> / 5</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Officer service satisfaction
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
            Professionalism (Q3)
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#059669', marginTop: '0.25rem' }}>
            ★ {analytics?.averageProfessionalism ? analytics.averageProfessionalism : '0.0'}
            <span style={{ fontSize: '0.85rem', color: 'var(--slate-400)', fontWeight: 500 }}> / 5</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Politeness & conduct rating
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #6366f1' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
            Resolution Satisfaction (Q5)
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#4f46e5', marginTop: '0.25rem' }}>
            ★ {analytics?.averageResolutionSatisfaction ? analytics.averageResolutionSatisfaction : '0.0'}
            <span style={{ fontSize: '0.85rem', color: 'var(--slate-400)', fontWeight: 500 }}> / 5</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Outcome & repair satisfaction
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #8b5cf6' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
            Overall Experience (Q7)
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#7c3aed', marginTop: '0.25rem' }}>
            ★ {analytics?.averageOverallExperience ? analytics.averageOverallExperience : '0.0'}
            <span style={{ fontSize: '0.85rem', color: 'var(--slate-400)', fontWeight: 500 }}> / 5</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            End-to-end civic experience
          </div>
        </Card>
      </div>

      {/* Officer-Wise Performance Summary Table (Shown only when supported by actual stored data) */}
      {officerBreakdown.length > 0 && (
        <Card style={{ marginBottom: '1.75rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users size={18} style={{ color: 'var(--primary-700)' }} />
              <h3 style={{ fontSize: '1.15rem', margin: 0, fontWeight: 700 }}>
                Officer Performance Summaries (Actual Stored Ratings)
              </h3>
            </div>
            <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
              {officerBreakdown.length} {officerBreakdown.length === 1 ? 'Officer evaluated' : 'Officers evaluated'}
            </span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--slate-200)', textAlign: 'left', background: 'var(--slate-50)' }}>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700 }}>Officer Name & ID</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Department</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Responses</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Service (Q1)</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Polite (Q3)</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Satisfaction (Q5)</th>
                  <th style={{ padding: '0.65rem 0.75rem', color: 'var(--slate-700)', fontWeight: 700, textAlign: 'center' }}>Experience (Q7)</th>
                </tr>
              </thead>
              <tbody>
                {officerBreakdown.map((off) => (
                  <tr key={off.officerId || 'unassigned'} style={{ borderBottom: '1px solid var(--slate-100)' }}>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ fontWeight: 600, color: 'var(--slate-900)' }}>{off.officerName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--slate-400)', fontFamily: 'var(--font-mono)' }}>
                        {off.officerId || 'Unassigned / Queue'}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                      <Badge variant="neutral" size="sm">
                        {off.departmentId?.toUpperCase()}
                      </Badge>
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 700 }}>
                      {off.responseCount}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: off.averageServiceRating >= 4 ? 'var(--success-text)' : 'var(--slate-700)' }}>
                      ★ {off.averageServiceRating}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600 }}>
                      ★ {off.averageProfessionalism}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 600, color: off.averageResolutionSatisfaction >= 4 ? 'var(--primary-700)' : 'var(--slate-700)' }}>
                      ★ {off.averageResolutionSatisfaction}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'center', fontWeight: 700, color: '#f59e0b' }}>
                      ★ {off.averageOverallExperience}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Submitted Feedback Records Section */}
      <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <MessageSquare size={20} style={{ color: 'var(--primary-700)' }} />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--slate-900)' }}>
            Actual Submitted Feedback Records ({filteredFeedbackList.length})
          </h2>
        </div>

        {filteredFeedbackList.length > 0 && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Button variant="ghost" size="sm" onClick={expandAll}>
              Expand All
            </Button>
            <Button variant="ghost" size="sm" onClick={collapseAll}>
              Collapse All
            </Button>
          </div>
        )}
      </div>

      {/* Feedback List Cards */}
      {filteredFeedbackList.length === 0 ? (
        <Card style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'var(--slate-100)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem auto',
            }}
          >
            <Star size={28} style={{ color: 'var(--slate-400)' }} />
          </div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--slate-800)' }}>
            No Citizen Feedback Records Found
          </h3>
          <p style={{ fontSize: '0.875rem', color: 'var(--slate-500)', maxWidth: '520px', margin: '0 auto', lineHeight: 1.5 }}>
            {feedbackList.length === 0
              ? 'No citizen feedback has been recorded in the database yet. Citizen feedback is submitted after a grievance is formally CLOSED by administration.'
              : 'No feedback records match your selected filters. Try resetting the filters above to view all records.'}
          </p>
          {(selectedDept !== 'all' || selectedDistrict !== 'all' || selectedOfficer !== 'all' || selectedRating !== 'all' || searchTerm) && (
            <div style={{ marginTop: '1.25rem' }}>
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear All Filters
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {filteredFeedbackList.map((item) => {
            const fid = item.id || item.feedbackId;
            const isExpanded = !!expandedCards[fid];
            const resp = item.responses || {};
            const avgStar = item.computedScores?.averageStarRating || resp.q1_service_rating || 0;
            const comment =
              item.comment ||
              item.comments ||
              item.remarks ||
              item.feedbackText ||
              resp.comment ||
              resp.comments ||
              resp.remarks ||
              null;

            const formattedDate = item.createdAt
              ? new Date(item.createdAt).toLocaleString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Date Unavailable';

            return (
              <Card
                key={fid}
                style={{
                  padding: '1.25rem',
                  border: isExpanded ? '1px solid var(--primary-300, #93c5fd)' : '1px solid var(--slate-200)',
                  transition: 'border-color 0.15s ease',
                }}
              >
                {/* Header Row */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono, monospace)',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        color: 'var(--primary-700)',
                        background: 'var(--primary-50, #eff6ff)',
                        padding: '0.2rem 0.5rem',
                        borderRadius: '4px',
                        border: '1px solid var(--primary-200)',
                      }}
                    >
                      {item.complaintId}
                    </span>
                    <Badge variant="primary" size="sm">
                      {item.departmentName || item.departmentId?.toUpperCase()}
                    </Badge>
                    {item.district && (
                      <Badge variant="neutral" size="sm">
                        <MapPin size={12} />
                        {item.district}
                        {item.village ? `, ${item.village}` : ''}
                      </Badge>
                    )}
                  </div>

                  {/* Rating Badge & Expand Toggle */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#fefce8',
                        border: '1px solid #fef08a',
                        padding: '0.25rem 0.6rem',
                        borderRadius: '6px',
                      }}
                    >
                      <Star size={16} fill="#eab308" stroke="#ca8a04" />
                      <span style={{ fontWeight: 800, fontSize: '0.9rem', color: '#854d0e' }}>
                        {avgStar} / 5
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(fid)}
                      style={{
                        background: 'none',
                        border: '1px solid var(--slate-200)',
                        borderRadius: '6px',
                        padding: '0.3rem 0.5rem',
                        cursor: 'pointer',
                        color: 'var(--slate-600)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                      }}
                    >
                      {isExpanded ? (
                        <>
                          Hide Details <ChevronUp size={14} />
                        </>
                      ) : (
                        <>
                          View All 7 Answers <ChevronDown size={14} />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Metadata Row: Officer, Citizen, Submission Date */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '0.75rem',
                    padding: '0.75rem',
                    background: 'var(--slate-50)',
                    borderRadius: 'var(--radius-md, 6px)',
                    fontSize: '0.825rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.725rem', fontWeight: 600 }}>
                      EVALUATED OFFICER
                    </span>
                    <strong style={{ color: 'var(--slate-900)' }}>
                      {item.officerName || 'Unassigned / Queue'}
                    </strong>
                    <span style={{ display: 'block', color: 'var(--slate-400)', fontSize: '0.725rem', fontFamily: 'var(--font-mono)' }}>
                      ID: {item.assignedOfficerId || 'Unassigned'}
                    </span>
                  </div>

                  <div>
                    <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.725rem', fontWeight: 600 }}>
                      SUBMITTED BY CITIZEN
                    </span>
                    <strong style={{ color: 'var(--slate-900)' }}>
                      {item.citizenName || 'Verified Citizen'}
                    </strong>
                    <span style={{ display: 'block', color: 'var(--slate-400)', fontSize: '0.725rem', fontFamily: 'var(--font-mono)' }}>
                      UID: {item.citizenId ? `${item.citizenId.substring(0, 12)}...` : 'N/A'}
                    </span>
                  </div>

                  <div>
                    <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.725rem', fontWeight: 600 }}>
                      SUBMISSION DATE & TIME
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--slate-700)', marginTop: '2px' }}>
                      <Clock size={13} style={{ color: 'var(--slate-400)' }} />
                      <span>{formattedDate}</span>
                    </div>
                  </div>
                </div>

                {/* Comments Section (Displayed when comments are present or structured note) */}
                <div
                  style={{
                    fontSize: '0.825rem',
                    padding: '0.6rem 0.85rem',
                    background: comment ? '#f8fafc' : '#f8fafc',
                    borderRadius: '6px',
                    border: '1px solid var(--slate-200)',
                    marginBottom: isExpanded ? '0.85rem' : '0',
                  }}
                >
                  <strong style={{ color: 'var(--slate-700)', marginRight: '0.5rem' }}>
                    Citizen Comments / Remarks:
                  </strong>
                  {comment ? (
                    <span style={{ color: 'var(--slate-900)', fontStyle: 'italic' }}>"{comment}"</span>
                  ) : (
                    <span style={{ color: 'var(--slate-400)', fontStyle: 'italic' }}>
                      Structured Civic Evaluation (7 standardized questions completed without free-text comments)
                    </span>
                  )}
                </div>

                {/* Expandable 7-Question Breakdown */}
                {isExpanded && (
                  <div
                    style={{
                      borderTop: '1px dashed var(--slate-200)',
                      paddingTop: '0.85rem',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: '0.75rem',
                    }}
                  >
                    {/* Q1 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q1. Overall Service Rating
                      </div>
                      <div style={{ marginTop: '0.25rem' }}>
                        <StarRatingDisplay score={resp.q1_service_rating} />
                      </div>
                    </div>

                    {/* Q2 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q2. Attended within Expected Timeframe
                      </div>
                      <div style={{ marginTop: '0.25rem', fontWeight: 700, fontSize: '0.85rem' }}>
                        <span
                          style={{
                            color: resp.q2_timeframe === 'Yes' ? 'var(--success-text)' : resp.q2_timeframe === 'No' ? 'var(--danger-text)' : 'var(--slate-600)',
                          }}
                        >
                          {resp.q2_timeframe || 'Not specified'}
                        </span>
                      </div>
                    </div>

                    {/* Q3 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q3. Officer Professionalism & Politeness
                      </div>
                      <div style={{ marginTop: '0.25rem' }}>
                        <StarRatingDisplay score={resp.q3_professionalism} />
                      </div>
                    </div>

                    {/* Q4 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q4. Kept Informed with Progress Updates
                      </div>
                      <div style={{ marginTop: '0.25rem' }}>
                        {resp.q4_updates_communication === 'Not applicable' || resp.q4_updates_communication === 'N/A' ? (
                          <span style={{ fontSize: '0.85rem', color: 'var(--slate-500)', fontWeight: 600 }}>Not applicable</span>
                        ) : (
                          <StarRatingDisplay score={resp.q4_updates_communication} />
                        )}
                      </div>
                    </div>

                    {/* Q5 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q5. Resolution Satisfaction
                      </div>
                      <div style={{ marginTop: '0.25rem' }}>
                        <StarRatingDisplay score={resp.q5_resolution_satisfaction} />
                      </div>
                    </div>

                    {/* Q6 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q6. Resolved as Explained
                      </div>
                      <div style={{ marginTop: '0.25rem', fontWeight: 700, fontSize: '0.85rem' }}>
                        <span
                          style={{
                            color: resp.q6_resolved_as_explained === 'Yes' ? 'var(--success-text)' : resp.q6_resolved_as_explained === 'Partially' ? '#d97706' : 'var(--danger-text)',
                          }}
                        >
                          {resp.q6_resolved_as_explained || 'Not specified'}
                        </span>
                      </div>
                    </div>

                    {/* Q7 */}
                    <div style={{ background: '#ffffff', padding: '0.6rem 0.75rem', borderRadius: '6px', border: '1px solid var(--slate-200)' }}>
                      <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', fontWeight: 600 }}>
                        Q7. Overall Experience with Resolution Process
                      </div>
                      <div style={{ marginTop: '0.25rem' }}>
                        <StarRatingDisplay score={resp.q7_overall_experience} />
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
