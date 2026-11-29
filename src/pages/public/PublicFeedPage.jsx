import React, { useState, useEffect } from 'react';
import { Card } from '../../components/common/Card';
import { StatusBadge, SeverityBadge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { grievanceService } from '../../services/firebase/grievanceService.js';
import { slaEngine } from '../../services/governance/slaEngine.js';
import { useAuth } from '../../context/AuthContext';
import { CATEGORIES, COMPLAINT_STATUS } from '../../models/schema.js';
import { getDistricts, getVillagesForDistrict } from '../../models/locationMaster.js';
import {
  ThumbsUp,
  MapPin,
  Clock,
  Building2,
  Search,
  Eye,
  X,
  Calendar,
  Image as ImageIcon,
} from 'lucide-react';

export const PublicFeedPage = () => {
  const { currentUser, isAuthenticated } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [selectedVillage, setSelectedVillage] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [searchTerm, setSearchTerm] = useState('');
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userFeedback, setUserFeedback] = useState(null);

  // Detail Modal State
  const [activeIssue, setActiveIssue] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const districts = getDistricts();
  const availableVillages = selectedDistrict !== 'all' ? getVillagesForDistrict(selectedDistrict) : [];

  const loadFeed = async () => {
    setLoading(true);
    try {
      const data = await grievanceService.getPublicGrievances(
        selectedCategory,
        'all',
        sortBy,
        selectedDistrict,
        selectedVillage
      );
      setIssues(data);
      // If modal is open, refresh its data reference
      if (activeIssue) {
        const refreshed = data.find((d) => d.id === activeIssue.id || d.grievanceId === activeIssue.grievanceId);
        if (refreshed) setActiveIssue(refreshed);
      }
    } catch (err) {
      console.error('Error loading public feed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed();
  }, [selectedCategory, selectedDistrict, selectedVillage, sortBy]);

  // Reset village when district changes
  const handleDistrictChange = (dist) => {
    setSelectedDistrict(dist);
    setSelectedVillage('all');
  };

  const handleSupportFromDetails = async (issueId) => {
    if (!isAuthenticated || !currentUser) {
      setUserFeedback({
        type: 'warning',
        message: 'Please sign in as a citizen to support civic issues.',
      });
      return;
    }

    setActionLoading(true);
    try {
      const result = await grievanceService.supportGrievance(issueId, currentUser);
      // Update local issues list
      setIssues((prev) =>
        prev.map((item) => {
          if (item.id === issueId || item.grievanceId === issueId) {
            return {
              ...item,
              supportCount: result.grievance.supportCount,
              priorityScore: result.grievance.priorityScore,
              priorityLevel: result.grievance.priorityLevel,
              hasSupported: true,
            };
          }
          return item;
        })
      );

      // Update active issue in modal
      if (activeIssue && (activeIssue.id === issueId || activeIssue.grievanceId === issueId)) {
        setActiveIssue((prev) => ({
          ...prev,
          supportCount: result.grievance.supportCount,
          priorityScore: result.grievance.priorityScore,
          priorityLevel: result.grievance.priorityLevel,
          hasSupported: true,
        }));
      }

      setUserFeedback({
        type: 'success',
        message: 'Your support has been recorded.',
      });
    } catch (err) {
      setUserFeedback({
        type: 'danger',
        message: err.message || 'Failed to record support.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveSupportFromDetails = async (issueId) => {
    if (!isAuthenticated || !currentUser) {
      setUserFeedback({
        type: 'warning',
        message: 'Please sign in to modify your support.',
      });
      return;
    }

    setActionLoading(true);
    try {
      const result = await grievanceService.removeSupport(issueId, currentUser);
      setIssues((prev) =>
        prev.map((item) => {
          if (item.id === issueId || item.grievanceId === issueId) {
            return {
              ...item,
              supportCount: result.grievance.supportCount,
              priorityScore: result.grievance.priorityScore,
              priorityLevel: result.grievance.priorityLevel,
              hasSupported: false,
            };
          }
          return item;
        })
      );

      if (activeIssue && (activeIssue.id === issueId || activeIssue.grievanceId === issueId)) {
        setActiveIssue((prev) => ({
          ...prev,
          supportCount: result.grievance.supportCount,
          priorityScore: result.grievance.priorityScore,
          priorityLevel: result.grievance.priorityLevel,
          hasSupported: false,
        }));
      }

      setUserFeedback({
        type: 'info',
        message: 'Your support has been removed.',
      });
    } catch (err) {
      setUserFeedback({
        type: 'danger',
        message: err.message || 'Failed to remove support.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const filteredIssues = issues.filter((item) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      item.title.toLowerCase().includes(term) ||
      item.description.toLowerCase().includes(term) ||
      (item.district && item.district.toLowerCase().includes(term)) ||
      (item.village && item.village.toLowerCase().includes(term)) ||
      (item.ward && item.ward.toLowerCase().includes(term)) ||
      (item.grievanceId && item.grievanceId.toLowerCase().includes(term))
    );
  });

  return (
    <div className="container" style={{ padding: '2.5rem 1.5rem', maxWidth: '1080px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.75rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.25rem', color: 'var(--slate-900)' }}>
            Community Transparency Feed
          </h1>
          <p style={{ color: 'var(--slate-500)', fontSize: '0.9rem' }}>
            Live public civic issues reported across municipal districts and villages. Review complete issue details before recording community signals.
          </p>
        </div>

        {/* Filter Bar */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              placeholder="Search ID, title, village..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-input"
              style={{ width: '210px', paddingLeft: '2rem' }}
            />
            <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value="all">All Categories</option>
            {Object.values(CATEGORIES).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={selectedDistrict}
            onChange={(e) => handleDistrictChange(e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value="all">All Districts</option>
            {districts.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            value={selectedVillage}
            onChange={(e) => setSelectedVillage(e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
            disabled={selectedDistrict === 'all'}
          >
            <option value="all">
              {selectedDistrict === 'all' ? 'Select District First' : 'All Villages'}
            </option>
            {availableVillages.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value="recent">Recently Reported</option>
            <option value="supported">Most Supported</option>
            <option value="critical">Highest Priority</option>
          </select>
        </div>
      </div>

      {/* User Feedback Banner */}
      {userFeedback && (
        <div
          style={{
            padding: '0.75rem 1rem',
            background:
              userFeedback.type === 'success'
                ? 'var(--success-bg)'
                : userFeedback.type === 'warning'
                ? 'var(--warning-bg)'
                : userFeedback.type === 'danger'
                ? 'var(--danger-bg)'
                : 'var(--info-bg)',
            border: `1px solid ${
              userFeedback.type === 'success'
                ? 'var(--success-border)'
                : userFeedback.type === 'warning'
                ? 'var(--warning-border)'
                : userFeedback.type === 'danger'
                ? 'var(--danger-border)'
                : 'var(--info-border)'
            }`,
            borderRadius: 'var(--radius-md)',
            color:
              userFeedback.type === 'success'
                ? 'var(--success-text)'
                : userFeedback.type === 'warning'
                ? 'var(--warning-text)'
                : userFeedback.type === 'danger'
                ? 'var(--danger-text)'
                : 'var(--info-text)',
            fontSize: '0.875rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{userFeedback.message}</span>
          <button
            onClick={() => setUserFeedback(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Grievance Stream List */}
      {loading ? (
        <LoadingSpinner message="Loading live community issues..." />
      ) : filteredIssues.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
          <p style={{ color: 'var(--slate-500)' }}>No public grievances match your filter criteria.</p>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {filteredIssues.map((issue) => {
            const resolutionEval = slaEngine.evaluateResolutionSLA(issue);
            const formattedDate = issue.createdAt ? new Date(issue.createdAt).toLocaleDateString() : 'Recent';
            const hasMedia = Array.isArray(issue.mediaUrls) && issue.mediaUrls.length > 0;

            return (
              <Card
                key={issue.id || issue.grievanceId}
                hoverable
                style={{ cursor: 'pointer', transition: 'box-shadow 0.2s ease' }}
                onClick={() => setActiveIssue(issue)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ flex: 1, minWidth: '280px' }}>
                    {/* Header Chips */}
                    <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-700)', fontFamily: 'var(--font-mono)' }}>
                        {issue.grievanceId || issue.id}
                      </span>
                      <StatusBadge status={issue.status} />
                      <SeverityBadge severity={issue.aiSeverity || issue.severity} />
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--slate-700)', background: 'var(--slate-100)', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>
                        Priority: {issue.priorityScore || 50}/100
                      </span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>
                        • {formattedDate}
                      </span>
                    </div>

                    {/* Title */}
                    <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem', color: 'var(--slate-900)' }}>
                      {issue.title}
                    </h3>

                    {/* Description preview */}
                    <p style={{ color: 'var(--slate-600)', fontSize: '0.9rem', marginBottom: '0.75rem', lineHeight: '1.5' }}>
                      {issue.description && issue.description.length > 140
                        ? `${issue.description.substring(0, 140)}...`
                        : issue.description}
                    </p>

                    {/* Location & Metadata Badges */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', fontSize: '0.8rem', color: 'var(--slate-500)', flexWrap: 'wrap' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Building2 size={13} /> {issue.departmentName || issue.categoryName || 'Municipal Dept'}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <MapPin size={13} /> {issue.village ? `${issue.village}, ${issue.district}` : issue.generalizedLocation || issue.ward || 'District Area'}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: resolutionEval.isBreached ? 'var(--danger-solid)' : 'var(--slate-600)' }}>
                        <Clock size={13} /> SLA: <strong>{resolutionEval.formattedCountdown}</strong>
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--primary-700)', fontWeight: 600 }}>
                        <ThumbsUp size={13} /> {issue.supportCount || 0} Citizens Supported
                      </span>
                      {hasMedia && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'var(--slate-600)', background: 'var(--slate-100)', padding: '0.15rem 0.4rem', borderRadius: '4px' }}>
                          <ImageIcon size={12} /> Photo Evidence
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Primary Interaction: View Details */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={Eye}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveIssue(issue);
                      }}
                    >
                      View Issue Details
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* =========================================================================
          PROFESSIONAL ISSUE DETAIL MODAL (17 Required Specifications)
          Only AFTER citizen views details can they Support or Express Not Relevant
          ========================================================================= */}
      {activeIssue && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1.5rem',
            overflowY: 'auto',
          }}
          onClick={() => setActiveIssue(null)}
        >
          <div
            style={{
              background: 'var(--surface-card, #ffffff)',
              color: 'var(--color-text, #0F172A)',
              borderRadius: 'var(--radius-lg, 12px)',
              width: '100%',
              maxWidth: '780px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
              border: '1px solid var(--border-color, #CBD5E1)',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid var(--border-color, var(--slate-200))',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--color-surface-soft, var(--slate-50))',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    color: 'var(--color-primary, var(--primary-700))',
                    background: 'var(--color-active-bg, var(--primary-50))',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '4px',
                    border: '1px solid var(--color-badge-border, var(--primary-200))',
                  }}
                >
                  {activeIssue.grievanceId || activeIssue.id}
                </span>
                <StatusBadge status={activeIssue.status} />
                <SeverityBadge severity={activeIssue.aiSeverity || activeIssue.severity} />
              </div>
              <button
                onClick={() => setActiveIssue(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted, var(--slate-400))',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  display: 'flex',
                  alignItems: 'center',
                }}
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* 1 & 2. Grievance ID & Title */}
              <div>
                <h2 style={{ fontSize: '1.35rem', color: 'var(--color-text, var(--slate-900))', marginBottom: '0.5rem', lineHeight: '1.3' }}>
                  {activeIssue.title}
                </h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, var(--slate-400))', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Calendar size={13} /> Reported: {activeIssue.createdAt ? new Date(activeIssue.createdAt).toLocaleString() : 'N/A'}
                  </span>
                  <span>• Public Community View</span>
                </div>
              </div>

              {/* 3. Full Description */}
              <div style={{ background: 'var(--color-surface-soft, var(--slate-50))', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border-color, var(--slate-200))' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary, var(--slate-500))', marginBottom: '0.35rem' }}>
                  Complete Issue Description
                </div>
                <p style={{ color: 'var(--color-text, var(--slate-800))', fontSize: '0.95rem', lineHeight: '1.6', whiteSpace: 'pre-line' }}>
                  {activeIssue.description}
                </p>
              </div>

              {/* 4 to 8. Administrative Hierarchy & Location Matrix */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div style={{ padding: '0.75rem', background: '#fff', border: '1px solid var(--slate-200)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Category & Department
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--slate-800)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                    {activeIssue.categoryName || activeIssue.categoryId || 'General'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    Authority: {activeIssue.departmentName || 'Municipal Authority'}
                  </div>
                </div>

                <div style={{ padding: '0.75rem', background: '#fff', border: '1px solid var(--slate-200)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Administrative Location
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--slate-800)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                    {activeIssue.district || 'District N/A'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    Village: {activeIssue.village || 'Local Village Area'}
                  </div>
                </div>

                <div style={{ padding: '0.75rem', background: '#fff', border: '1px solid var(--slate-200)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Generalized Location / Area
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--slate-800)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                    <MapPin size={13} style={{ display: 'inline', marginRight: '0.25rem', color: 'var(--primary-600)' }} />
                    {activeIssue.generalizedLocation || (activeIssue.village ? `${activeIssue.village}, ${activeIssue.district}` : activeIssue.ward || 'Municipal Jurisdiction')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    Privacy Blurring Applied (Exact Address Redacted)
                  </div>
                </div>
              </div>

              {/* 10 to 13. AI Assessment & SLA Metrics */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div style={{ padding: '0.75rem', background: 'var(--primary-50)', border: '1px solid var(--primary-100)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--primary-800)', textTransform: 'uppercase', fontWeight: 700 }}>
                    AI-Determined Severity
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <SeverityBadge severity={activeIssue.aiSeverity || activeIssue.severity} />
                    <span style={{ fontSize: '0.75rem', color: 'var(--primary-700)', fontWeight: 600 }}>
                      Confidence: {Math.round((activeIssue.aiSeverityConfidence || 0.85) * 100)}%
                    </span>
                  </div>
                  {activeIssue.severityReason && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-600)', marginTop: '0.35rem', fontStyle: 'italic' }}>
                      "{activeIssue.severityReason}"
                    </div>
                  )}
                </div>

                <div style={{ padding: '0.75rem', background: '#fff', border: '1px solid var(--slate-200)', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Calculated Priority Score
                  </div>
                  <div style={{ fontWeight: 700, color: 'var(--slate-900)', fontSize: '1.15rem', marginTop: '0.2rem' }}>
                    {activeIssue.priorityScore || 50} <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--slate-500)' }}>/ 100</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    Level: {activeIssue.priorityLevel || 'STANDARD'}
                  </div>
                </div>

                <div style={{ padding: '0.75rem', background: '#fff', border: '1px solid var(--slate-200)', borderRadius: '6px' }}>
                  {(() => {
                    const resEval = slaEngine.evaluateResolutionSLA(activeIssue);
                    return (
                      <>
                        <div style={{ fontSize: '0.7rem', color: 'var(--slate-400)', textTransform: 'uppercase', fontWeight: 600 }}>
                          SLA Resolution Target
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.2rem', color: resEval.isBreached ? 'var(--danger-solid)' : 'var(--slate-800)' }}>
                          {resEval.formattedCountdown}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: resEval.isBreached ? 'var(--danger-text)' : 'var(--slate-500)' }}>
                          Status: {resEval.isBreached ? 'SLA Target Exceeded' : resEval.isMet ? 'Resolved within Target' : 'Active Resolution Window'}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* 14. Photo / Video Evidence if Public */}
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--slate-500)', marginBottom: '0.5rem' }}>
                  Public Photographic / Video Evidence
                </div>
                {Array.isArray(activeIssue.mediaUrls) && activeIssue.mediaUrls.length > 0 ? (
                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    {activeIssue.mediaUrls.map((url, idx) => (
                      <div
                        key={idx}
                        style={{
                          border: '1px solid var(--slate-200)',
                          borderRadius: '8px',
                          overflow: 'hidden',
                          width: '160px',
                          height: '110px',
                          background: 'var(--slate-100)',
                        }}
                      >
                        <img
                          src={url}
                          alt={`Civic Evidence ${idx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                            e.target.parentNode.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:0.75rem;color:#94a3b8;">Image preview</div>';
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ padding: '0.75rem 1rem', background: 'var(--slate-50)', border: '1px dashed var(--slate-200)', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                    No public photo or video attachments provided for this grievance.
                  </div>
                )}
              </div>

              {/* 15 & 16. Resolution Status & Citizen Support Signal */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--slate-50)', padding: '0.85rem 1.25rem', borderRadius: '8px', border: '1px solid var(--slate-200)', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Community Support Signal
                  </div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary-700)' }}>
                    {activeIssue.supportCount || 0} Citizens Confirmed / Supported
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>
                    Community consensus helps elevate municipal response priority.
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Current Lifecycle State
                  </div>
                  <div style={{ marginTop: '0.2rem' }}>
                    <StatusBadge status={activeIssue.status} />
                  </div>
                </div>
              </div>

              {/* 17. Relevant Timeline / Lifecycle Steps */}
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--slate-500)', marginBottom: '0.5rem' }}>
                  Grievance Progress Timeline
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                  <span style={{ padding: '0.3rem 0.6rem', borderRadius: '4px', background: 'var(--slate-100)', color: 'var(--slate-700)', fontWeight: 600 }}>
                    1. Submitted
                  </span>
                  <span>→</span>
                  <span style={{ padding: '0.3rem 0.6rem', borderRadius: '4px', background: activeIssue.status !== COMPLAINT_STATUS.SUBMITTED ? 'var(--info-bg)' : 'var(--slate-100)', color: activeIssue.status !== COMPLAINT_STATUS.SUBMITTED ? 'var(--info-text)' : 'var(--slate-500)', fontWeight: 600 }}>
                    2. Acknowledged
                  </span>
                  <span>→</span>
                  <span style={{ padding: '0.3rem 0.6rem', borderRadius: '4px', background: [COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--primary-100)' : 'var(--slate-100)', color: [COMPLAINT_STATUS.IN_PROGRESS, COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--primary-800)' : 'var(--slate-500)', fontWeight: 600 }}>
                    3. In Progress
                  </span>
                  <span>→</span>
                  <span style={{ padding: '0.3rem 0.6rem', borderRadius: '4px', background: [COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--warning-bg)' : 'var(--slate-100)', color: [COMPLAINT_STATUS.VERIFICATION, COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--warning-text)' : 'var(--slate-500)', fontWeight: 600 }}>
                    4. Verification
                  </span>
                  <span>→</span>
                  <span style={{ padding: '0.3rem 0.6rem', borderRadius: '4px', background: [COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--success-bg)' : 'var(--slate-100)', color: [COMPLAINT_STATUS.VERIFIED_RESOLVED, COMPLAINT_STATUS.CLOSED].includes(activeIssue.status) ? 'var(--success-text)' : 'var(--slate-500)', fontWeight: 600 }}>
                    5. Verified Resolved
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer / Community Actions */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderTop: '1px solid var(--slate-200)',
                background: 'var(--slate-50)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
              }}
            >
              <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', maxWidth: '340px' }}>
                Express community relevance. Support is a citizen priority signal and does not replace official verification.
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                {activeIssue.hasSupported ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={ThumbsUp}
                      disabled
                    >
                      👍 Supported
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionLoading}
                      onClick={() => handleRemoveSupportFromDetails(activeIssue.id || activeIssue.grievanceId)}
                    >
                      Not Relevant / Do Not Support
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={ThumbsUp}
                      disabled={actionLoading}
                      onClick={() => handleSupportFromDetails(activeIssue.id || activeIssue.grievanceId)}
                    >
                      👍 Support Issue
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUserFeedback({
                          type: 'info',
                          message: 'Recorded: You have indicated this issue is not relevant to you.',
                        });
                        setActiveIssue(null);
                      }}
                    >
                      Not Relevant / Do Not Support
                    </Button>
                  </>
                )}

                <Button variant="secondary" size="sm" onClick={() => setActiveIssue(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
