import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../common/Card';
import { Button } from '../common/Button';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { feedbackService } from '../../services/governance/feedbackService.js';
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
  TrendingUp,
  BarChart2,
} from 'lucide-react';

export const OfficerPerformanceAnalyticsView = ({
  currentUser,
  filters,
  refreshKey,
}) => {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const fetchAnalytics = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await feedbackService.getOfficerPerformanceAnalytics(currentUser, {
          departmentId: filters.selectedDept,
          district: filters.selectedDistrict,
          officerId: filters.selectedOfficer,
          dateRange: filters.selectedDateRange,
        });
        if (isMounted) setAnalytics(data);
      } catch (err) {
        if (isMounted) {
          setError(err.message || 'Failed to calculate officer performance analytics.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    if (currentUser) {
      fetchAnalytics();
    }
    return () => {
      isMounted = false;
    };
  }, [currentUser, filters, refreshKey]);

  if (loading) {
    return (
      <Card style={{ padding: '2.5rem', textAlign: 'center' }}>
        <LoadingSpinner message="Aggregating citizen feedback & officer performance metrics..." />
      </Card>
    );
  }

  if (error) {
    return (
      <Card style={{ padding: '1.5rem', border: '1px solid var(--danger-border)', background: 'var(--danger-bg)' }}>
        <div style={{ color: 'var(--danger-text)', fontWeight: 600 }}>{error}</div>
      </Card>
    );
  }

  const total = analytics?.totalResponses || 0;
  const officers = analytics?.officerBreakdown || [];
  const departments = analytics?.departmentBreakdown || [];
  const districts = analytics?.districtBreakdown || [];
  const qDist = analytics?.questionDistributions || {};
  const trends = analytics?.trendOverTime || [];

  return (
    <div>
      {/* Fairness & Methodology Protocol Alert */}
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
        <Info size={18} style={{ color: 'var(--blue-600, #2563eb)', flexShrink: 0, marginTop: '2px' }} />
        <div style={{ flex: 1 }}>
          <strong>Fairness & Objective Governance Protocol:</strong> Citizen feedback measures user perception on formally closed complaints. To maintain administrative fairness, satisfaction scores are maintained separately from technical SLA verification. Response counts are prominently displayed to prevent single-rating bias, and unassigned complaint queues are tracked transparently without penalizing individual officers.
        </div>
        <Link
          to="/admin/feedback"
          style={{
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.45rem 0.85rem',
            borderRadius: '6px',
            background: 'var(--primary-700, #1d4ed8)',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '0.8rem',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          View All Feedback Records &rarr;
        </Link>
      </div>

      {/* Top Level Metric KPIs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        <Card style={{ borderLeft: '4px solid var(--primary-600, #2563eb)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
              Overall Service (Q1)
            </span>
            <Star size={16} style={{ color: '#eab308' }} fill="#eab308" />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--navy-deep, #0f172a)' }}>
            {analytics?.averageServiceRating || 0} <span style={{ fontSize: '0.9rem', color: 'var(--slate-400)' }}>/ 5</span>
          </div>
          <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Mean rating across {total} responses
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #10b981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
              Professionalism (Q3)
            </span>
            <Award size={16} style={{ color: '#10b981' }} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--navy-deep, #0f172a)' }}>
            {analytics?.averageProfessionalism || 0} <span style={{ fontSize: '0.9rem', color: 'var(--slate-400)' }}>/ 5</span>
          </div>
          <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Officer conduct & politeness
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #6366f1' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
              Resolution Satisfaction (Q5)
            </span>
            <CheckCircle2 size={16} style={{ color: '#6366f1' }} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--navy-deep, #0f172a)' }}>
            {analytics?.averageResolutionSatisfaction || 0} <span style={{ fontSize: '0.9rem', color: 'var(--slate-400)' }}>/ 5</span>
          </div>
          <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Satisfaction with final outcome
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #f59e0b' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
              Overall Experience (Q7)
            </span>
            <Sparkles size={16} style={{ color: '#f59e0b' }} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--navy-deep, #0f172a)' }}>
            {analytics?.averageOverallExperience || 0} <span style={{ fontSize: '0.9rem', color: 'var(--slate-400)' }}>/ 5</span>
          </div>
          <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            End-to-end process rating
          </div>
        </Card>

        <Card style={{ borderLeft: '4px solid #8b5cf6' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--slate-500)', textTransform: 'uppercase' }}>
              Total Responses
            </span>
            <Users size={16} style={{ color: '#8b5cf6' }} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--navy-deep, #0f172a)' }}>
            {total}
          </div>
          <div style={{ fontSize: '0.725rem', color: 'var(--slate-500)', marginTop: '0.2rem' }}>
            Verified citizen ratings
          </div>
        </Card>
      </div>

      {total === 0 ? (
        <Card style={{ padding: '3rem', textAlign: 'center', color: 'var(--slate-500)' }}>
          <Star size={36} style={{ margin: '0 auto 0.75rem auto', color: 'var(--slate-300)' }} />
          <h4 style={{ margin: '0 0 0.5rem 0', color: 'var(--slate-700)' }}>No Citizen Feedback Recorded Yet</h4>
          <p style={{ margin: 0, fontSize: '0.875rem', maxWidth: '480px', marginInline: 'auto' }}>
            When citizens rate their experience on closed complaints using the 7-question feedback form, officer satisfaction metrics and question breakdowns will automatically appear here.
          </p>
        </Card>
      ) : (
        <>
          {/* Officer Breakdown Table */}
          <Card style={{ marginBottom: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Users size={18} style={{ color: 'var(--primary-700)' }} />
                <h3 style={{ fontSize: '1.15rem', margin: 0 }}>Ratings Grouped by Officer</h3>
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                {officers.length} Officer / Queue {officers.length === 1 ? 'Group' : 'Groups'} Evaluated
              </span>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--slate-200)', textAlign: 'left' }}>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)' }}>Officer / Queue</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Department</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Responses</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Service (Q1)</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Polite (Q3)</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Satisfaction (Q5)</th>
                    <th style={{ padding: '0.75rem 0.5rem', color: 'var(--slate-600)', textAlign: 'center' }}>Experience (Q7)</th>
                  </tr>
                </thead>
                <tbody>
                  {officers.map((off) => (
                    <tr key={off.officerId || 'unassigned'} style={{ borderBottom: '1px solid var(--slate-100)' }}>
                      <td style={{ padding: '0.75rem 0.5rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--slate-900)' }}>{off.officerName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--slate-400)', fontFamily: 'var(--font-mono)' }}>
                          {off.officerId || 'Unassigned / Queue'}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                        <span className="badge badge-neutral" style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                          {off.departmentId}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 700 }}>
                        {off.responseCount}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 600, color: off.averageServiceRating >= 4 ? 'var(--success-text)' : 'var(--slate-700)' }}>
                        ★ {off.averageServiceRating}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 600 }}>
                        ★ {off.averageProfessionalism}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 600, color: off.averageResolutionSatisfaction >= 4 ? 'var(--primary-700)' : 'var(--slate-700)' }}>
                        ★ {off.averageResolutionSatisfaction}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 700, color: '#f59e0b' }}>
                        ★ {off.averageOverallExperience}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Department & District Summaries */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
            {/* Department Summary */}
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <Building2 size={18} style={{ color: 'var(--primary-700)' }} />
                <h4 style={{ margin: 0, fontSize: '1rem' }}>Department Summaries</h4>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {departments.map((dept) => (
                  <div
                    key={dept.departmentId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.6rem 0.75rem',
                      background: 'var(--slate-50)',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--slate-200)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{dept.departmentName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>{dept.responseCount} feedback responses</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 800, color: '#eab308', fontSize: '0.95rem' }}>
                        ★ {dept.averageStarRating} / 5
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--slate-500)' }}>
                        Sat: {dept.averageResolutionSatisfaction}/5
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* District Summary */}
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <MapPin size={18} style={{ color: 'var(--primary-700)' }} />
                <h4 style={{ margin: 0, fontSize: '1rem' }}>District & Regional Summaries</h4>
              </div>
              {districts.length === 0 ? (
                <p style={{ color: 'var(--slate-500)', fontSize: '0.85rem' }}>No district records found in current scope.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {districts.map((dist) => (
                    <div
                      key={dist.district}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.6rem 0.75rem',
                        background: 'var(--slate-50)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--slate-200)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{dist.district}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--slate-400)' }}>{dist.responseCount} feedback responses</div>
                      </div>
                      <div style={{ fontWeight: 800, color: '#eab308', fontSize: '0.95rem' }}>
                        ★ {dist.averageStarRating} / 5
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Feedback Breakdown for All Seven Questions */}
          <Card style={{ marginBottom: '1.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
              <BarChart2 size={18} style={{ color: 'var(--primary-700)' }} />
              <h3 style={{ fontSize: '1.15rem', margin: 0 }}>Detailed Breakdown for All Seven Questions</h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
              {/* Q1 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q1. Officer Overall Service</h5>
                {[5, 4, 3, 2, 1].map((s) => {
                  const count = qDist.q1?.[s] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '45px' }}>{s} Stars:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#eab308' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {/* Q2 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q2. Expected Timeframe Attended</h5>
                {['Yes', 'No', 'Not sure'].map((k) => {
                  const count = analytics.timeframeBreakdown?.[k] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '55px' }}>{k}:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: k === 'Yes' ? 'var(--success-solid)' : k === 'No' ? 'var(--danger-solid)' : 'var(--slate-400)' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {/* Q3 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q3. Politeness & Professionalism</h5>
                {[5, 4, 3, 2, 1].map((s) => {
                  const count = qDist.q3?.[s] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '45px' }}>{s} Stars:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#10b981' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {/* Q4 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q4. Kept Informed with Progress Updates</h5>
                {[5, 4, 3, 2, 1].map((s) => {
                  const count = qDist.q4?.[s] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '45px' }}>{s} Stars:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#6366f1' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem', fontSize: '0.75rem' }}>
                  <span style={{ minWidth: '45px' }}>N/A:</span>
                  <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${total > 0 ? Math.round(((qDist.q4?.['Not applicable'] || 0) / total) * 100) : 0}%`, height: '100%', background: 'var(--slate-400)' }} />
                  </div>
                  <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{qDist.q4?.['Not applicable'] || 0}</span>
                </div>
              </div>

              {/* Q5 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q5. Resolution Satisfaction</h5>
                {[5, 4, 3, 2, 1].map((s) => {
                  const count = qDist.q5?.[s] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '45px' }}>{s} Stars:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#3b82f6' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {/* Q6 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q6. Resolved as Explained</h5>
                {['Yes', 'Partially', 'No'].map((k) => {
                  const count = analytics.resolvedAsExplainedBreakdown?.[k] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '55px' }}>{k}:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: k === 'Yes' ? 'var(--success-solid)' : k === 'Partially' ? '#f59e0b' : 'var(--danger-solid)' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              {/* Q7 Breakdown */}
              <div style={{ background: 'var(--slate-50)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--slate-200)' }}>
                <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem' }}>Q7. Overall Experience with Process</h5>
                {[5, 4, 3, 2, 1].map((s) => {
                  const count = qDist.q7?.[s] || 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  return (
                    <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.75rem' }}>
                      <span style={{ minWidth: '45px' }}>{s} Stars:</span>
                      <div style={{ flex: 1, height: '8px', background: 'var(--slate-200)', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: '#8b5cf6' }} />
                      </div>
                      <span style={{ minWidth: '35px', textAlign: 'right', fontWeight: 600 }}>{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Response Trends Over Time */}
          {trends.length > 0 && (
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <TrendingUp size={18} style={{ color: 'var(--primary-700)' }} />
                <h4 style={{ margin: 0, fontSize: '1rem' }}>Citizen Feedback Volume & Satisfaction Trend Over Time</h4>
              </div>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                {trends.map((t) => (
                  <div
                    key={t.date}
                    style={{
                      padding: '0.75rem 1rem',
                      background: 'var(--slate-50)',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--slate-200)',
                      minWidth: '130px',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', fontWeight: 600 }}>{t.date}</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy-deep)' }}>
                      {t.responseCount} {t.responseCount === 1 ? 'Response' : 'Responses'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#eab308', fontWeight: 700 }}>
                      ★ {t.averageStarRating} / 5
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
};
