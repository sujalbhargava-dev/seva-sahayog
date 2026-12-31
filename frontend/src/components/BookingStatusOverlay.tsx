import { createPortal } from 'react-dom';
import { Calendar, Clock, MapPin, User, ArrowRight, Home, XCircle, Wrench } from 'lucide-react';
import './BookingStatusOverlay.css';

export type BookingOverlayPhase = 'idle' | 'booking' | 'success' | 'error';

interface BookingSummary {
  service: string;
  workerName?: string;
  date: string;
  time: string;
  address: string;
  bookingId?: string;
}

interface BookingStatusOverlayProps {
  phase: BookingOverlayPhase;
  summary: BookingSummary;
  errorMessage?: string;
  onViewBookings: () => void;
  onGoHome: () => void;
  onCloseError: () => void;
}

const CONFETTI_PIECES = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * 360;
  const distance = 68 + (i % 3) * 20;
  const colors = ['#059669', '#10b981', '#fbbf24', '#3b82f6', '#ec4899', '#34d399'];
  return {
    id: i,
    tx: `${Math.round(Math.cos((angle * Math.PI) / 180) * distance)}px`,
    ty: `${Math.round(Math.sin((angle * Math.PI) / 180) * distance)}px`,
    rot: `${(i % 2 === 0 ? 1 : -1) * (120 + i * 18)}deg`,
    color: colors[i % colors.length],
    delay: `${(i % 4) * 40}ms`,
  };
});

export default function BookingStatusOverlay({
  phase,
  summary,
  errorMessage,
  onViewBookings,
  onGoHome,
  onCloseError,
}: BookingStatusOverlayProps) {
  if (phase === 'idle') return null;

  const content = (
    <div className="bso-backdrop" role="dialog" aria-modal="true" aria-live="polite">
      <div className="bso-card">
        {phase === 'booking' && (
          <div className="bso-phase bso-phase-in">
            <div className="bso-loader-wrap">
              <div className="bso-ripple bso-ripple-1" />
              <div className="bso-ripple bso-ripple-2" />
              <div className="bso-spinner-ring" />
              <div className="bso-loader-core">
                <Wrench size={26} color="#059669" className="bso-wrench-bounce" />
              </div>
            </div>

            <h2 className="bso-title">Booking your service...</h2>
            <p className="bso-subtitle">
              Confirming <strong>{summary.service}</strong> with{' '}
              <strong>{summary.workerName || 'your worker'}</strong>
            </p>

            <div className="bso-progress-bar">
              <div className="bso-progress-fill" />
            </div>

            <div className="bso-steps">
              <span className="bso-step active">
                <span className="bso-step-dot" /> Sending request
              </span>
              <span className="bso-step pending">
                <span className="bso-step-dot" /> Reserving slot
              </span>
            </div>
          </div>
        )}

        {phase === 'success' && (
          <div className="bso-phase bso-phase-in">
            <div className="bso-success-wrap">
              <div className="bso-success-ring" />
              {CONFETTI_PIECES.map((piece) => (
                <span
                  key={piece.id}
                  className="bso-confetti"
                  style={
                    {
                      '--tx': piece.tx,
                      '--ty': piece.ty,
                      '--rot': piece.rot,
                      backgroundColor: piece.color,
                      animationDelay: piece.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
              <svg
                className="bso-checkmark-svg"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="bso-check-circle-bg"
                  cx="32"
                  cy="32"
                  r="30"
                  fill="#059669"
                />
                <circle
                  className="bso-check-circle"
                  cx="32"
                  cy="32"
                  r="29"
                  stroke="#10b981"
                  strokeWidth="3"
                />
                <path
                  className="bso-check-path"
                  d="M19 33.5L28 42.5L46 23.5"
                  stroke="#ffffff"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <h2 className="bso-title bso-title-success">Your booking is successful!</h2>
            <p className="bso-subtitle">
              We&apos;ve notified <strong>{summary.workerName || 'your worker'}</strong>. Your
              service request is confirmed.
            </p>

            <div className="bso-summary">
              <div className="bso-summary-row">
                <Wrench size={15} color="#059669" />
                <span>{summary.service}</span>
              </div>
              {summary.workerName && (
                <div className="bso-summary-row">
                  <User size={15} color="#059669" />
                  <span>{summary.workerName}</span>
                </div>
              )}
              <div className="bso-summary-row">
                <Calendar size={15} color="#059669" />
                <span>{summary.date}</span>
                <Clock size={15} color="#059669" style={{ marginLeft: '10px' }} />
                <span>{summary.time}</span>
              </div>
              <div className="bso-summary-row">
                <MapPin size={15} color="#059669" />
                <span className="bso-summary-addr">{summary.address}</span>
              </div>
              {summary.bookingId && (
                <div className="bso-booking-id">
                  Booking ID: <code>{summary.bookingId.slice(0, 8).toUpperCase()}</code>
                </div>
              )}
            </div>

            <div className="bso-actions">
              <button type="button" className="bso-btn-primary" onClick={onViewBookings}>
                View My Bookings <ArrowRight size={16} />
              </button>
              <button type="button" className="bso-btn-secondary" onClick={onGoHome}>
                <Home size={15} /> Back to Home
              </button>
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div className="bso-phase bso-phase-in">
            <div className="bso-error-icon">
              <XCircle size={40} color="#DC2626" />
            </div>
            <h2 className="bso-title" style={{ color: '#991B1B' }}>Booking Failed</h2>
            <p className="bso-subtitle">{errorMessage || 'Something went wrong while booking your service.'}</p>
            <div className="bso-actions">
              <button type="button" className="bso-btn-primary bso-btn-danger" onClick={onCloseError}>
                Try Again
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
