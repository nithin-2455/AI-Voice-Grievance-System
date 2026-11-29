import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { AuthModal } from '../../components/auth/AuthModal';
import { USER_ROLES } from '../../models/schema.js';
import {
  FileText,
  Compass,
  Search,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Send,
  Wrench,
  CheckCircle2,
  Eye,
  Activity,
  Droplet,
  Trash2,
  Waves,
  Lightbulb,
  Building,
  Users,
  HardHat,
  ShieldAlert,
} from 'lucide-react';

export const LandingPage = ({ initialAuthModal = null }) => {
  const { isAuthenticated, role } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Auth modal state ({ mode: 'login' | 'register', portal: 'citizen' | 'officer' | 'admin', evaluator: boolean } | null)
  const [authModal, setAuthModal] = useState(() => {
    const authParam = initialAuthModal || searchParams.get('auth');
    if (!authParam) return null;
    const portalParam = searchParams.get('portal');
    const evaluatorParam = searchParams.get('evaluator') === '1';
    return {
      mode: authParam === 'register' ? 'register' : 'login',
      portal: ['citizen', 'officer', 'admin'].includes(portalParam) ? portalParam : 'citizen',
      evaluator: evaluatorParam,
    };
  });

  const openAuthModal = (mode = 'login', portal = 'citizen', evaluator = false) => {
    setAuthModal({ mode, portal, evaluator });
  };

  useEffect(() => {
    const authQuery = searchParams.get('auth');
    const portalQuery = searchParams.get('portal');
    const evaluatorQuery = searchParams.get('evaluator') === '1';
    if (authQuery === 'login' || authQuery === 'register') {
      setAuthModal({
        mode: authQuery,
        portal: ['citizen', 'officer', 'admin'].includes(portalQuery) ? portalQuery : 'citizen',
        evaluator: evaluatorQuery,
      });
    } else if (initialAuthModal) {
      setAuthModal({
        mode: initialAuthModal === 'register' ? 'register' : 'login',
        portal: 'citizen',
        evaluator: false,
      });
    }
  }, [searchParams, initialAuthModal]);

  // Listen for custom open-auth events from Navbar
  useEffect(() => {
    const handleCustomOpenAuth = (e) => {
      const detail = e.detail;
      if (detail && typeof detail === 'object') {
        setAuthModal({
          mode: detail.mode === 'register' ? 'register' : 'login',
          portal: ['citizen', 'officer', 'admin'].includes(detail.portal) ? detail.portal : 'citizen',
          evaluator: Boolean(detail.evaluator),
        });
      } else {
        setAuthModal({
          mode: detail === 'register' ? 'register' : 'login',
          portal: 'citizen',
          evaluator: false,
        });
      }
    };
    window.addEventListener('nagarmitra-open-auth', handleCustomOpenAuth);
    return () => window.removeEventListener('nagarmitra-open-auth', handleCustomOpenAuth);
  }, []);

  const closeAuthModal = () => {
    setAuthModal(null);
    if (searchParams.get('auth') || searchParams.get('portal') || searchParams.get('evaluator')) {
      searchParams.delete('auth');
      searchParams.delete('portal');
      searchParams.delete('evaluator');
      setSearchParams(searchParams, { replace: true });
    }
    if (window.location.pathname === '/login' || window.location.pathname === '/register') {
      navigate('/', { replace: true });
    }
  };

  const handleReportClick = () => {
    if (isAuthenticated) {
      navigate('/citizen/report');
    } else {
      openAuthModal('login', 'citizen', false);
    }
  };

  const handleExploreClick = () => {
    const workflowEl = document.getElementById('how-it-works');
    if (workflowEl) {
      workflowEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const workflowSteps = [
    {
      step: '1',
      title: 'Report an Issue',
      desc: 'Citizen captures geotagged photo evidence and specifies location via GPS or landmark reference.',
      icon: FileText,
      accent: 'var(--green-primary)',
    },
    {
      step: '2',
      title: 'AI Understands Complaint',
      desc: 'Multimodal AI classifies the issue, predicts severity, checks for duplicates, and calculates dynamic SLA.',
      icon: Cpu,
      accent: 'var(--info-color)',
    },
    {
      step: '3',
      title: 'Route to Correct Dept',
      desc: 'Automated municipal dispatch delivers the complaint directly to Roads, Water, Sanitation, Drainage, or Electricity.',
      icon: Send,
      accent: 'var(--warning-color)',
    },
    {
      step: '4',
      title: 'Officer Works on Issue',
      desc: 'Assigned field team acknowledges complaint, fulfills Response SLA, deploys equipment, and remediates defect.',
      icon: Wrench,
      accent: 'var(--navy-secondary)',
    },
    {
      step: '5',
      title: 'Resolution is Verified',
      desc: 'Department Admin conducts dual-proof forensic inspection comparing BEFORE intake photos with AFTER remediation proof.',
      icon: CheckCircle2,
      accent: 'var(--green-civic)',
    },
    {
      step: '6',
      title: 'Citizen Sees the Outcome',
      desc: 'Transparent public closure, halted SLA clock, community feed notification, and tamper-proof audit trail.',
      icon: Eye,
      accent: 'var(--green-primary)',
    },
  ];

  const civicCategories = [
    {
      id: 'roads',
      name: 'Roads & Infrastructure',
      desc: 'Potholes, surface erosion, damaged speed breakers, collapsed medians, and roadway hazards.',
      icon: Activity,
      color: '#2E9B5F',
      responseSLA: '3h – 12h',
      resolutionSLA: '18h – 48h',
    },
    {
      id: 'water',
      name: 'Water Supply',
      desc: 'Pipeline bursts, contaminated municipal water, low pressure distribution, and valve leakages.',
      icon: Droplet,
      color: '#3182CE',
      responseSLA: '2h – 8h',
      resolutionSLA: '12h – 36h',
    },
    {
      id: 'garbage',
      name: 'Garbage & Sanitation',
      desc: 'Overflowing dumpsters, uncollected public waste, illegal dumping, and market sweep debris.',
      icon: Trash2,
      color: '#E5A83B',
      responseSLA: '4h – 12h',
      resolutionSLA: '24h – 48h',
    },
    {
      id: 'drainage',
      name: 'Underground Drainage',
      desc: 'Sewage overflow, blocked storm drains, open manholes, and rainwater culvert obstructions.',
      icon: Waves,
      color: '#123B56',
      responseSLA: '3h – 6h',
      resolutionSLA: '18h – 36h',
    },
    {
      id: 'streetlights',
      name: 'Street Lights',
      desc: 'Dark road stretches, non-functioning fixtures, sparking wires, and broken light poles.',
      icon: Lightbulb,
      color: '#D97706',
      responseSLA: '4h – 12h',
      resolutionSLA: '24h – 48h',
    },
    {
      id: 'infrastructure',
      name: 'Public Works & Structures',
      desc: 'Damaged sidewalks, unsafe footbridges, civic building repairs, and municipal facility maintenance.',
      icon: Building,
      color: '#4B5563',
      responseSLA: '6h – 24h',
      resolutionSLA: '48h – 96h',
    },
  ];

  useEffect(() => {
    if (window.location.hash === '#home-details') {
      const el = document.getElementById('home-details');
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      }
    }
  }, [window.location.hash]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3.5rem', paddingBottom: '5rem' }}>
      {/* =========================================================================
          HERO PRESENTATION:
          - Officer: Clean professional background with centered NagarMitra AI logo & quick workstation buttons
          - Public / Citizen: Canonical landing hero
          ========================================================================= */}
      {role === USER_ROLES.OFFICER ? (
        <section
          id="officer-hero"
          style={{
            minHeight: 'calc(100vh - 4.5rem)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2.5rem 1.5rem',
            background: 'var(--color-bg-gradient, #F1F7FA)',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
          aria-label="Officer Command Center Overview"
        >
          <div style={{ maxWidth: '640px', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img
              src="/assets/nagarmitra-hero.png"
              alt="NagarMitra AI"
              style={{
                width: '100%',
                maxWidth: '380px',
                maxHeight: '300px',
                objectFit: 'contain',
                marginBottom: '1.75rem',
                filter: 'drop-shadow(0 12px 28px rgba(23, 59, 95, 0.12))',
              }}
            />
            <h1
              style={{
                fontSize: 'clamp(1.75rem, 4vw, 2.5rem)',
                color: 'var(--color-primary, #173B5F)',
                fontWeight: 800,
                marginBottom: '0.5rem',
                letterSpacing: '-0.02em',
                lineHeight: 1.2,
              }}
            >
              NagarMitra <span style={{ color: 'var(--color-secondary, #E67E22)' }}>AI</span>
            </h1>
            <p
              style={{
                fontSize: 'clamp(0.95rem, 2vw, 1.15rem)',
                color: 'var(--color-text-secondary, #2C4863)',
                marginBottom: '2rem',
                maxWidth: '520px',
                lineHeight: 1.5,
              }}
            >
              Intelligent Field Operations &amp; Municipal Issue Resolution Platform
            </p>
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button variant="primary" size="lg" icon={HardHat} onClick={() => navigate('/officer')}>
                {t('navigation.workstation', {}, 'Officer Workstation')}
              </Button>
              <Button variant="secondary" size="lg" icon={FileText} onClick={() => navigate('/officer/inbox')}>
                {t('navigation.assignedInbox', {}, 'Assigned Inbox')}
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <section
          id="fullscreen-hero"
          className="landing-fullscreen-hero"
          style={{
            backgroundImage: 'url("/assets/nagarmitra-hero.png")',
          }}
          aria-label="NagarMitra AI Visual Overview"
        />
      )}

      {/* =========================================================================
          HOME CONTENT (Revealed when user clicks Home or scrolls down)
          NO duplicate hero image container!
          ========================================================================= */}
      <section
        id="home-details"
        className="home-details-section"
        style={{
          padding: '2.5rem 0 3rem 0',
        }}
      >
        <div className="container" style={{ textAlign: 'center', maxWidth: '1060px' }}>
          {/* Official Tagline Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.4rem 1.15rem',
              background: 'var(--surface-card, #ffffff)',
              color: 'var(--green-primary)',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.85rem',
              fontWeight: 700,
              marginBottom: '1.25rem',
              boxShadow: 'var(--shadow-sm)',
              border: '1px solid var(--border-color)',
            }}
          >
            <Sparkles size={16} /> Cleaner Cities • Faster Action • Stronger Communities
          </div>

          {/* Main Title */}
          <h1
            style={{
              fontSize: 'clamp(2.4rem, 5vw, 3.75rem)',
              letterSpacing: '-0.03em',
              marginBottom: '0.85rem',
              color: 'var(--navy-deep)',
              fontWeight: 800,
              lineHeight: 1.15,
            }}
          >
            NagarMitra <span style={{ color: 'var(--green-primary)' }}>AI</span>
          </h1>

          {/* Subtitle */}
          <h2
            style={{
              fontSize: 'clamp(1.15rem, 2.5vw, 1.5rem)',
              color: 'var(--navy-secondary)',
              fontWeight: 600,
              marginBottom: '1rem',
              letterSpacing: '-0.01em',
            }}
          >
            Intelligent Public Grievance and Municipal Issue Management Platform
          </h2>

          {/* Short Description */}
          <p
            style={{
              fontSize: '1.125rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.65,
              maxWidth: '760px',
              margin: '0 auto 2.25rem auto',
            }}
          >
            Report civic issues, connect them with the right department, track resolution, and build stronger communities with dynamic SLA governance and AI-assisted triage.
          </p>

          {/* CTA Buttons */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <Button variant="primary" size="lg" icon={FileText} onClick={handleReportClick}>
              {t('complaint.reportTitle', {}, 'Report an Issue')}
            </Button>
            <Button variant="secondary" size="lg" icon={Compass} onClick={handleExploreClick}>
              Explore NagarMitra AI
            </Button>
            <Button
              variant="outline"
              size="lg"
              icon={Search}
              onClick={() => {
                if (isAuthenticated) navigate('/track');
                else openAuthModal('login', 'citizen', false);
              }}
            >
              {t('complaint.track', {}, 'Track Grievance')}
            </Button>
          </div>

          {/* Hackathon Quick Portal Entry (Opens Existing AuthModal) */}
          {!isAuthenticated && (
            <div
              id="demo-access-bar"
              style={{
                marginTop: '1.5rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: '0.6rem',
                padding: '0.65rem 1.1rem',
                background: 'var(--surface-card, #ffffff)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-lg)',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '0.875rem',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, color: 'var(--navy-deep)' }}>
                <Sparkles size={16} style={{ color: 'var(--green-primary)' }} />
                Hackathon Judge?
              </span>
              <Button
                variant="primary"
                size="sm"
                icon={ShieldCheck}
                onClick={() => openAuthModal('login', 'officer', false)}
              >
                Officer / Admin Login
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* =========================================================================
          SECTION: HOW NAGARMITRA AI WORKS (6-Step Lifecycle)
          ========================================================================= */}
      <section id="how-it-works" className="container">
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.25rem 0.75rem',
              background: 'var(--primary-50)',
              color: 'var(--green-primary)',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: '0.75rem',
            }}
          >
            End-to-End Civic Lifecycle
          </div>
          <h2 style={{ fontSize: '2.25rem', color: 'var(--navy-deep)', marginBottom: '0.5rem' }}>
            How NagarMitra AI Works
          </h2>
          <p style={{ color: 'var(--slate-600)', fontSize: '1.05rem', maxWidth: '640px', margin: '0 auto' }}>
            A transparent 6-stage operational pipeline guaranteeing accountability from citizen submission to dual-proof verified closure.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.5rem',
          }}
        >
          {workflowSteps.map((step, idx) => {
            const StepIcon = step.icon;
            return (
              <Card key={idx} hoverable style={{ position: 'relative', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '0.85rem' }}>
                  <div
                    style={{
                      width: '2.5rem',
                      height: '2.5rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--primary-50)',
                      color: step.accent,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '1.1rem',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <StepIcon size={20} />
                  </div>
                  <div>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        color: 'var(--green-primary)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      Step 0{step.step}
                    </span>
                    <h3 style={{ fontSize: '1.15rem', color: 'var(--navy-deep)' }}>{step.title}</h3>
                  </div>
                </div>
                <p style={{ fontSize: '0.925rem', color: 'var(--slate-600)', lineHeight: '1.6' }}>
                  {step.desc}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* =========================================================================
          SECTION: CIVIC SERVICE CATEGORIES
          ========================================================================= */}
      <section className="container">
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.25rem 0.75rem',
              background: 'var(--cream-warm)',
              color: '#8A5D00',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: '0.75rem',
              border: '1px solid #F0D9A8',
            }}
          >
            Municipal Operational Domains
          </div>
          <h2 style={{ fontSize: '2.25rem', color: 'var(--navy-deep)', marginBottom: '0.5rem' }}>
            Civic Service Categories
          </h2>
          <p style={{ color: 'var(--slate-600)', fontSize: '1.05rem', maxWidth: '640px', margin: '0 auto' }}>
            Intelligent automated routing across major municipal departments with dedicated dual-clock SLA governance.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.5rem',
          }}
        >
          {civicCategories.map((cat) => {
            const CatIcon = cat.icon;
            return (
              <Card key={cat.id} hoverable>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '2.5rem',
                      height: '2.5rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--slate-50)',
                      color: cat.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <CatIcon size={20} />
                  </div>
                  <h3 style={{ fontSize: '1.15rem', color: 'var(--navy-deep)' }}>{cat.name}</h3>
                </div>

                <p style={{ fontSize: '0.875rem', color: 'var(--slate-600)', lineHeight: '1.5', marginBottom: '1.25rem' }}>
                  {cat.desc}
                </p>

                <div
                  style={{
                    padding: '0.65rem 0.85rem',
                    background: 'var(--slate-50)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.775rem',
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--slate-500)', display: 'block' }}>Response SLA</span>
                    <strong style={{ color: 'var(--navy-deep)' }}>{cat.responseSLA}</strong>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ color: 'var(--slate-500)', display: 'block' }}>Resolution SLA</span>
                    <strong style={{ color: 'var(--green-primary)' }}>{cat.resolutionSLA}</strong>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* =========================================================================
          SECTION: MUNICIPAL STAKEHOLDER PORTALS
          ========================================================================= */}
      <section className="container">
        <div
          style={{
            background: 'linear-gradient(135deg, #111C30 0%, #17243A 100%)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 'var(--radius-xl)',
            padding: '3.5rem 2.5rem',
            color: '#FFFFFF',
            boxShadow: 'var(--shadow-xl)',
          }}
        >
          <div style={{ textAlign: 'center', maxWidth: '700px', margin: '0 auto 3rem auto' }}>
            <h2 style={{ fontSize: '2rem', color: '#FFFFFF', marginBottom: '0.75rem' }}>
              Built for Citizens, Field Teams & Municipal Leadership
            </h2>
            <p style={{ color: '#D9E5DE', fontSize: '1rem', lineHeight: 1.6 }}>
              A single unified platform connecting public participation with field operations and supervisory command centers.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.75rem',
            }}
          >
            {/* Citizen Card */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                backdropFilter: 'blur(8px)',
                borderRadius: 'var(--radius-lg)',
                padding: '1.75rem',
                border: '1px solid rgba(255, 255, 255, 0.15)',
              }}
            >
              <div
                style={{
                  width: '2.5rem',
                  height: '2.5rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--green-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1rem',
                }}
              >
                <Users size={20} color="#FFFFFF" />
              </div>
              <h3 style={{ fontSize: '1.25rem', color: '#FFFFFF', marginBottom: '0.5rem' }}>Citizen Portal</h3>
              <p style={{ color: '#BACCC2', fontSize: '0.875rem', lineHeight: '1.6', marginBottom: '1.25rem' }}>
                Report civic grievances with GPS geotagging, upvote community issues, track live status, and verify completed repairs.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (isAuthenticated && role === 'citizen') navigate('/citizen');
                  else openAuthModal('register', 'citizen', false);
                }}
              >
                Join as Citizen
              </Button>
            </div>

            {/* Officer Card */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                backdropFilter: 'blur(8px)',
                borderRadius: 'var(--radius-lg)',
                padding: '1.75rem',
                border: '1px solid rgba(255, 255, 255, 0.15)',
              }}
            >
              <div
                style={{
                  width: '2.5rem',
                  height: '2.5rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--green-civic)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1rem',
                }}
              >
                <HardHat size={20} color="#FFFFFF" />
              </div>
              <h3 style={{ fontSize: '1.25rem', color: '#FFFFFF', marginBottom: '0.5rem' }}>Officer Workstation</h3>
              <p style={{ color: '#BACCC2', fontSize: '0.875rem', lineHeight: '1.6', marginBottom: '1.25rem' }}>
                Acknowledge assigned department complaints, track response & resolution SLAs, and upload photographic completion evidence.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (isAuthenticated && role === 'officer') navigate('/officer');
                  else openAuthModal('login', 'officer', true);
                }}
              >
                Officer Access
              </Button>
            </div>

            {/* Admin Command Center */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                backdropFilter: 'blur(8px)',
                borderRadius: 'var(--radius-lg)',
                padding: '1.75rem',
                border: '1px solid rgba(255, 255, 255, 0.15)',
              }}
            >
              <div
                style={{
                  width: '2.5rem',
                  height: '2.5rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--navy-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1rem',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                }}
              >
                <ShieldCheck size={20} color="#FFFFFF" />
              </div>
              <h3 style={{ fontSize: '1.25rem', color: '#FFFFFF', marginBottom: '0.5rem' }}>Command Center</h3>
              <p style={{ color: '#BACCC2', fontSize: '0.875rem', lineHeight: '1.6', marginBottom: '1.25rem' }}>
                Centralized verification queue across districts & villages, spatial DBSCAN hotspots, anomaly detection, and tamper-proof audit trails.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (isAuthenticated && (role === 'department_admin' || role === 'super_admin')) {
                    navigate('/admin');
                  } else {
                    openAuthModal('login', 'admin', true);
                  }
                }}
              >
                Admin Command
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          AUTHENTICATION MODAL OVER HOME PAGE
          ========================================================================= */}
      <AuthModal
        isOpen={Boolean(authModal)}
        initialMode={authModal?.mode === 'register' ? 'register' : 'login'}
        initialPortal={authModal?.portal || 'citizen'}
        isEvaluatorAccess={Boolean(authModal?.evaluator)}
        onClose={closeAuthModal}
      />
    </div>
  );
};
