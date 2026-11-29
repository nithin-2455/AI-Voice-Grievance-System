import React, { useState, useEffect } from 'react';
import { Card } from '../common/Card';
import { Button } from '../common/Button';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { feedbackService } from '../../services/governance/feedbackService.js';
import { COMPLAINT_STATUS, FEEDBACK_QUESTIONS } from '../../models/schema.js';
import {
  Star,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

/**
 * Accessible Star Rating Component
 */
const StarPicker = ({ id, value, onChange, label, disabled = false }) => {
  const [hoverVal, setHoverVal] = useState(0);

  return (
    <div className="star-picker-container" style={{ margin: '0.4rem 0 0.8rem 0' }}>
      <div
        role="radiogroup"
        aria-label={label}
        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = (hoverVal || value) >= star;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              disabled={disabled}
              onClick={() => onChange(star)}
              onMouseEnter={() => !disabled && setHoverVal(star)}
              onMouseLeave={() => !disabled && setHoverVal(0)}
              style={{
                background: 'none',
                border: 'none',
                padding: '0.3rem',
                cursor: disabled ? 'default' : 'pointer',
                borderRadius: 'var(--radius-sm, 4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'transform 0.15s ease',
              }}
            >
              <Star
                size={26}
                fill={isFilled ? '#eab308' : 'none'}
                stroke={isFilled ? '#ca8a04' : '#94a3b8'}
                strokeWidth={1.75}
              />
            </button>
          );
        })}
        <span
          style={{
            marginLeft: '0.6rem',
            fontSize: '0.85rem',
            fontWeight: 700,
            color: value ? 'var(--primary-700, #1d4ed8)' : 'var(--slate-400, #94a3b8)',
          }}
        >
          {value ? `${value} / 5 Stars` : 'Select rating'}
        </span>
      </div>
    </div>
  );
};

export const CitizenFeedbackForm = ({ grievance, currentUser, onFeedbackSubmitted }) => {
  const [existingFeedback, setExistingFeedback] = useState(null);
  const [loadingFeedback, setLoadingFeedback] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successConfirmation, setSuccessConfirmation] = useState(null);

  // Form State for 7 required questions
  const [responses, setResponses] = useState({
    q1_service_rating: 0,
    q2_timeframe: '',
    q3_professionalism: 0,
    q4_updates_communication: '',
    q5_resolution_satisfaction: 0,
    q6_resolved_as_explained: '',
    q7_overall_experience: 0,
  });

  const complaintId = grievance?.id || grievance?.grievanceId;
  const isOwner = currentUser && grievance && currentUser.uid === grievance.citizenId;
  const isClosed = grievance && grievance.status === COMPLAINT_STATUS.CLOSED;

  // Load existing feedback if present
  useEffect(() => {
    let isMounted = true;
    const fetchExisting = async () => {
      if (!complaintId) {
        setLoadingFeedback(false);
        return;
      }
      try {
        const found = await feedbackService.getFeedbackByComplaintId(complaintId, currentUser);
        if (isMounted) {
          setExistingFeedback(found);
          if (found) {
            setSuccessConfirmation(found);
          }
        }
      } catch (err) {
        console.warn('Error checking existing feedback:', err);
      } finally {
        if (isMounted) setLoadingFeedback(false);
      }
    };

    fetchExisting();
    return () => {
      isMounted = false;
    };
  }, [complaintId, currentUser]);

  const handleChange = (key, val) => {
    setResponses((prev) => ({ ...prev, [key]: val }));
    setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    // Pre-validate all 7 questions
    try {
      feedbackService.validateFeedbackResponses(responses);
    } catch (valErr) {
      setErrorMessage(valErr.message);
      return;
    }

    setSubmitting(true);
    try {
      const result = await feedbackService.submitFeedback(complaintId, currentUser, responses);
      setSuccessConfirmation(result.feedback);
      setExistingFeedback(result.feedback);
      if (onFeedbackSubmitted) {
        onFeedbackSubmitted(result.feedback);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit citizen feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isClosed) {
    return (
      <Card style={{ marginTop: '1.5rem', background: 'var(--slate-50)', border: '1px dashed var(--slate-300)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--slate-600)' }}>
          <AlertCircle size={18} />
          <span style={{ fontSize: '0.875rem' }}>
            Citizen feedback becomes available once this complaint is formally <strong>CLOSED</strong> by municipal administration.
          </span>
        </div>
      </Card>
    );
  }

  if (!isOwner) {
    return (
      <Card style={{ marginTop: '1.5rem', background: 'var(--slate-50)', border: '1px solid var(--slate-200)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--slate-600)' }}>
          <ShieldCheck size={18} style={{ color: 'var(--primary-600)' }} />
          <span style={{ fontSize: '0.875rem' }}>
            Citizen satisfaction ratings are restricted to the verified citizen owner of this complaint.
          </span>
        </div>
      </Card>
    );
  }

  if (loadingFeedback) {
    return (
      <Card style={{ marginTop: '1.5rem', textAlign: 'center', padding: '1.5rem' }}>
        <LoadingSpinner message="Checking feedback status..." />
      </Card>
    );
  }

  // Already Submitted / Confirmation State
  if (successConfirmation || existingFeedback) {
    const feedback = successConfirmation || existingFeedback;
    const resp = feedback.responses || {};
    return (
      <Card
        style={{
          marginTop: '1.5rem',
          border: '1px solid var(--success-border, #86efac)',
          background: 'var(--success-bg, #f0fdf4)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '1rem' }}>
          <CheckCircle2 size={24} style={{ color: 'var(--success-solid, #16a34a)', marginTop: '2px' }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--success-text, #15803d)' }}>
              Feedback Submitted — Thank You!
            </h3>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: 'var(--slate-600)' }}>
              Your feedback on municipal resolution has been permanently recorded and verified.
              Submitted on {new Date(feedback.createdAt).toLocaleString()}.
            </p>
          </div>
        </div>

        <div
          style={{
            background: 'rgba(255,255,255,0.7)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: '1px solid rgba(0,0,0,0.06)',
            fontSize: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div>
            <strong>Overall Officer Service:</strong> {resp.q1_service_rating} / 5 Stars
          </div>
          <div>
            <strong>Attended Within Expected Timeframe:</strong> {resp.q2_timeframe}
          </div>
          <div>
            <strong>Officer Politeness & Professionalism:</strong> {resp.q3_professionalism} / 5 Stars
          </div>
          <div>
            <strong>Kept Informed with Necessary Updates:</strong>{' '}
            {resp.q4_updates_communication === 'Not applicable'
              ? 'Not applicable'
              : `${resp.q4_updates_communication} / 5 Stars`}
          </div>
          <div>
            <strong>Resolution Satisfaction:</strong> {resp.q5_resolution_satisfaction} / 5 Stars
          </div>
          <div>
            <strong>Resolved as Explained:</strong> {resp.q6_resolved_as_explained}
          </div>
          <div>
            <strong>Overall Experience with Resolution:</strong> {resp.q7_overall_experience} / 5 Stars
          </div>
          {feedback.computedScores?.averageStarRating && (
            <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--slate-300)', fontWeight: 700, color: 'var(--primary-700)' }}>
              Computed Average Rating: {feedback.computedScores.averageStarRating} / 5
            </div>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card style={{ marginTop: '1.75rem', border: '1px solid var(--primary-200, #bfdbfe)' }}>
      <div style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
          <Sparkles size={20} style={{ color: 'var(--primary-700, #1d4ed8)' }} />
          <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--navy-deep, #0f172a)' }}>
            Citizen Feedback & Officer Rating
          </h3>
        </div>
        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--slate-600)' }}>
          Grievance #{complaintId} is officially closed. Please rate the service provided. All 7 questions are required.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            marginBottom: '1.25rem',
            padding: '0.75rem 1rem',
            background: 'var(--danger-bg, #fef2f2)',
            border: '1px solid var(--danger-border, #fecaca)',
            borderRadius: 'var(--radius-md, 6px)',
            color: 'var(--danger-text, #b91c1c)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Q1: Officer Service */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.2rem' }}>
            1. How would you rate the officer's overall service? <span style={{ color: 'red' }}>*</span>
          </label>
          <StarPicker
            id="q1_service_rating"
            value={responses.q1_service_rating}
            onChange={(val) => handleChange('q1_service_rating', val)}
            label="Officer overall service rating"
            disabled={submitting}
          />
        </div>

        {/* Q2: Expected Timeframe */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.4rem' }}>
            2. Was your complaint attended to within the expected timeframe? <span style={{ color: 'red' }}>*</span>
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {['Yes', 'No', 'Not sure'].map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={submitting}
                onClick={() => handleChange('q2_timeframe', opt)}
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-full, 9999px)',
                  border: responses.q2_timeframe === opt ? '2px solid var(--primary-600)' : '1px solid var(--slate-300)',
                  background: responses.q2_timeframe === opt ? 'var(--primary-50, #eff6ff)' : '#ffffff',
                  color: responses.q2_timeframe === opt ? 'var(--primary-700)' : 'var(--slate-700)',
                  fontWeight: responses.q2_timeframe === opt ? 700 : 500,
                  cursor: submitting ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Q3: Politeness and Professionalism */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.2rem' }}>
            3. How would you rate the officer's politeness and professionalism? <span style={{ color: 'red' }}>*</span>
          </label>
          <StarPicker
            id="q3_professionalism"
            value={responses.q3_professionalism}
            onChange={(val) => handleChange('q3_professionalism', val)}
            label="Officer professionalism rating"
            disabled={submitting}
          />
        </div>

        {/* Q4: Progress Updates */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.2rem' }}>
            4. Were you kept informed about the progress of your complaint, whenever updates were necessary? <span style={{ color: 'red' }}>*</span>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <StarPicker
              id="q4_updates_communication"
              value={responses.q4_updates_communication === 'Not applicable' ? 0 : Number(responses.q4_updates_communication) || 0}
              onChange={(val) => handleChange('q4_updates_communication', val)}
              label="Updates communication rating"
              disabled={submitting || responses.q4_updates_communication === 'Not applicable'}
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                handleChange(
                  'q4_updates_communication',
                  responses.q4_updates_communication === 'Not applicable' ? 0 : 'Not applicable'
                )
              }
              style={{
                padding: '0.4rem 0.8rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-md, 6px)',
                border: responses.q4_updates_communication === 'Not applicable' ? '2px solid var(--primary-600)' : '1px solid var(--slate-300)',
                background: responses.q4_updates_communication === 'Not applicable' ? 'var(--primary-50)' : '#ffffff',
                color: responses.q4_updates_communication === 'Not applicable' ? 'var(--primary-700)' : 'var(--slate-600)',
                fontWeight: responses.q4_updates_communication === 'Not applicable' ? 700 : 500,
                cursor: submitting ? 'default' : 'pointer',
              }}
            >
              Not applicable
            </button>
          </div>
        </div>

        {/* Q5: Resolution Satisfaction */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.2rem' }}>
            5. How satisfied are you with the resolution of your complaint? <span style={{ color: 'red' }}>*</span>
          </label>
          <StarPicker
            id="q5_resolution_satisfaction"
            value={responses.q5_resolution_satisfaction}
            onChange={(val) => handleChange('q5_resolution_satisfaction', val)}
            label="Resolution satisfaction rating"
            disabled={submitting}
          />
        </div>

        {/* Q6: Resolved as Explained */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.4rem' }}>
            6. Was your complaint resolved as explained to you? <span style={{ color: 'red' }}>*</span>
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {['Yes', 'Partially', 'No'].map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={submitting}
                onClick={() => handleChange('q6_resolved_as_explained', opt)}
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-full, 9999px)',
                  border: responses.q6_resolved_as_explained === opt ? '2px solid var(--primary-600)' : '1px solid var(--slate-300)',
                  background: responses.q6_resolved_as_explained === opt ? 'var(--primary-50, #eff6ff)' : '#ffffff',
                  color: responses.q6_resolved_as_explained === opt ? 'var(--primary-700)' : 'var(--slate-700)',
                  fontWeight: responses.q6_resolved_as_explained === opt ? 700 : 500,
                  cursor: submitting ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Q7: Overall Experience */}
        <div style={{ marginBottom: '1.5rem' }}>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--slate-800)', marginBottom: '0.2rem' }}>
            7. How would you rate your overall experience with the complaint resolution process? <span style={{ color: 'red' }}>*</span>
          </label>
          <StarPicker
            id="q7_overall_experience"
            value={responses.q7_overall_experience}
            onChange={(val) => handleChange('q7_overall_experience', val)}
            label="Overall experience rating"
            disabled={submitting}
          />
        </div>

        {/* Submit Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid var(--slate-200)', paddingTop: '1rem' }}>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            disabled={submitting}
            icon={CheckCircle2}
          >
            {submitting ? 'Submitting Feedback...' : 'Submit Official Feedback'}
          </Button>
        </div>
      </form>
    </Card>
  );
};
