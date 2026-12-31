import { Search, Eye, X, ExternalLink, FileText, Video, ShieldCheck, Phone, Mail, MapPin, Briefcase } from 'lucide-react';
import { useState, useEffect, useMemo } from 'react';
import apiClient from '../../../api/client';
import { useTranslation } from 'react-i18next';

type VerificationTabStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

const TABS: { key: VerificationTabStatus; label: string }[] = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
];

function getVideoViewUrl(url: string): string {
  if (url.includes('ik.imagekit.io') && !url.includes('?')) {
    return `${url}?tr=orig-true`;
  }
  return url;
}

export default function WorkerVerificationTab() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<VerificationTabStatus>('PENDING');
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedApp, setSelectedApp] = useState<any | null>(null);
  const [reviewerComments, setReviewerComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchApplications();
  }, [activeTab]);

  const fetchApplications = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/admin/skill-verification?status=${activeTab}`);
      if (res.data?.data) {
        setApplications(res.data.data);
      } else {
        setApplications([]);
      }
    } catch (err: any) {
      console.error('Failed to fetch verification applications', err);
      setError(err.response?.data?.message || 'Failed to load verification applications');
      setApplications([]);
    } finally {
      setLoading(false);
    }
  };

  const handleVerification = async (
    id: string,
    status: 'APPROVED' | 'REJECTED',
    comments?: string
  ) => {
    setSubmitting(true);
    try {
      await apiClient.patch(`/admin/skill-verification/${id}`, {
        verificationStatus: status,
        reviewerComments: comments || '',
      });
      setSelectedApp(null);
      setReviewerComments('');
      await fetchApplications();
    } catch (err: any) {
      console.error(`Failed to ${status} application`, err);
      alert(err.response?.data?.message || `Failed to ${status.toLowerCase()} application`);
    } finally {
      setSubmitting(false);
    }
  };

  const openReviewModal = (app: any) => {
    setSelectedApp(app);
    setReviewerComments(app.reviewer_comments || '');
  };

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter((app) => {
      const name = (app.worker?.name || '').toLowerCase();
      const email = (app.worker?.email || '').toLowerCase();
      const phone = (app.worker?.phone || '').toLowerCase();
      const skills = Array.isArray(app.skills) ? app.skills.join(' ').toLowerCase() : '';
      return name.includes(q) || email.includes(q) || phone.includes(q) || skills.includes(q);
    });
  }, [applications, searchQuery]);

  const statusBadgeClass = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'APPROVED') return 'status-pill status-approved';
    if (s === 'REJECTED') return 'status-pill status-rejected';
    return 'status-pill status-pending';
  };

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-title">
          <h1>{t('newlyAdded.workerVerification')}</h1>
          <p>{t('newlyAdded.reviewNewWorkerApplications')}</p>
        </div>
        <div className="admin-search-bar">
          <Search size={16} color="#9CA3AF" />
          <input
            type="text"
            placeholder={t('newlyAdded.searchApplications')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="admin-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            className={`admin-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="admin-login-error" style={{ marginBottom: '16px', color: '#DC2626', background: '#FEE2E2', borderColor: '#FECACA' }}>
          {error}
        </div>
      )}

      <div className="admin-table-container">
        <table className="admin-table">
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '24px' }}>
                  {t('newlyAdded.loading')}
                </td>
              </tr>
            ) : filteredApplications.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '24px' }}>
                  {t('newlyAdded.no')}{activeTab.toLowerCase()} {t('newlyAdded.applicationsFound')}
                </td>
              </tr>
            ) : (
              filteredApplications.map((app) => {
                const videoUrl = app.video_url || app.worker?.verification_video_url || '';
                return (
                  <tr key={app.id}>
                    <td style={{ width: '32%' }}>
                      <div className="user-info-cell">
                        {app.worker?.profile_image ? (
                          <img
                            src={app.worker.profile_image}
                            alt={app.worker?.name || 'Worker'}
                            className="user-initial-avatar"
                            style={{ objectFit: 'cover' }}
                          />
                        ) : (
                          <div
                            className="user-initial-avatar"
                            style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}
                          >
                            {app.worker?.name ? app.worker.name.charAt(0).toUpperCase() : '?'}
                          </div>
                        )}
                        <div className="user-info-text">
                          <strong>{app.worker?.name || 'Unknown User'}</strong>
                          <span>
                            {app.worker?.email || 'No email'} • {app.worker?.phone || 'No phone'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td style={{ width: '16%' }}>
                      <div className="user-info-text">
                        <strong>{t('newlyAdded.submitted')}</strong>
                        <span>{new Date(app.created_at).toLocaleDateString()}</span>
                      </div>
                    </td>
                    <td style={{ width: '24%' }}>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', fontSize: '12px' }}>
                        <span style={{ color: videoUrl ? '#059669' : '#9CA3AF' }}>
                          {videoUrl ? '✓ Video' : 'No Video'}
                        </span>
                        <span style={{ color: app.id_proof_url ? '#059669' : '#DC2626' }}>
                          {app.id_proof_url ? '✓ ID Proof' : '✗ No ID'}
                        </span>
                        <span style={{ color: app.certificate_url ? '#059669' : '#9CA3AF' }}>
                          {app.certificate_url ? '✓ Cert' : 'No Cert'}
                        </span>
                      </div>
                    </td>
                    <td style={{ width: '28%', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center' }}>
                        <button
                          className="action-btn btn-reject"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                          onClick={() => openReviewModal(app)}
                        >
                          <Eye size={14} /> View Docs
                        </button>
                        {activeTab === 'PENDING' && (
                          <>
                            <button
                              className="action-btn btn-reject"
                              disabled={submitting}
                              onClick={() => handleVerification(app.id, 'REJECTED')}
                            >
                              {t('newlyAdded.reject')}
                            </button>
                            <button
                              className="action-btn btn-approve"
                              disabled={submitting}
                              onClick={() => handleVerification(app.id, 'APPROVED')}
                            >
                              {t('newlyAdded.approve')}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Full Worker Documentation Review Modal */}
      {selectedApp && (() => {
        const worker = selectedApp.worker || {};
        const videoUrl = selectedApp.video_url || worker.verification_video_url || '';
        const skills: string[] = Array.from(
          new Set([
            ...(Array.isArray(selectedApp.skills) ? selectedApp.skills : []),
            ...(Array.isArray(worker.skills) ? worker.skills : []),
          ])
        );

        return (
          <div className="admin-modal-overlay" onClick={() => setSelectedApp(null)}>
            <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {worker.profile_image ? (
                    <img
                      src={worker.profile_image}
                      alt={worker.name || 'Worker'}
                      style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #E5E7EB' }}
                    />
                  ) : (
                    <div
                      className="user-initial-avatar"
                      style={{ width: '48px', height: '48px', fontSize: '18px', backgroundColor: '#ECFDF5', color: '#059669' }}
                    >
                      {worker.name ? worker.name.charAt(0).toUpperCase() : '?'}
                    </div>
                  )}
                  <div>
                    <h2 style={{ margin: 0, fontSize: '18px', color: '#111827' }}>
                      {worker.name || 'Unknown Worker'}
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <span className={statusBadgeClass(selectedApp.verification_status)}>
                        {selectedApp.verification_status}
                      </span>
                      <span style={{ fontSize: '12px', color: '#6B7280' }}>
                        Submitted {new Date(selectedApp.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
                <button className="admin-modal-close" onClick={() => setSelectedApp(null)} aria-label="Close">
                  <X size={20} />
                </button>
              </div>

              <div className="admin-modal-body">
                {/* Worker Details */}
                <div className="admin-detail-grid">
                  <div className="admin-detail-item">
                    <Mail size={14} color="#6B7280" />
                    <span>{worker.email || 'No email'}</span>
                  </div>
                  <div className="admin-detail-item">
                    <Phone size={14} color="#6B7280" />
                    <span>{worker.phone || 'No phone'}</span>
                  </div>
                  <div className="admin-detail-item">
                    <MapPin size={14} color="#6B7280" />
                    <span>{worker.address || 'No address provided'}</span>
                  </div>
                  <div className="admin-detail-item">
                    <Briefcase size={14} color="#6B7280" />
                    <span>{worker.experience ?? 0} yrs experience</span>
                  </div>
                </div>

                {skills.length > 0 && (
                  <div style={{ marginBottom: '20px' }}>
                    <h4 className="admin-section-label">Skills</h4>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {skills.map((skill) => (
                        <span key={skill} className="admin-skill-chip">{skill}</span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Submitted Documents */}
                <h4 className="admin-section-label">Submitted Documentation</h4>
                <div className="admin-docs-grid">
                  {/* Profile Photo */}
                  <div className="admin-doc-card">
                    <div className="admin-doc-card-header">
                      <span><ShieldCheck size={14} /> Profile Photo</span>
                      {worker.profile_image && (
                        <a href={worker.profile_image} target="_blank" rel="noopener noreferrer" className="admin-doc-link">
                          Open <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    {worker.profile_image ? (
                      <a href={worker.profile_image} target="_blank" rel="noopener noreferrer">
                        <img src={worker.profile_image} alt="Profile" className="admin-doc-image" />
                      </a>
                    ) : (
                      <div className="admin-doc-empty">Not uploaded</div>
                    )}
                  </div>

                  {/* ID Proof */}
                  <div className="admin-doc-card">
                    <div className="admin-doc-card-header">
                      <span><FileText size={14} /> ID Proof (Aadhaar / ID)</span>
                      {selectedApp.id_proof_url && (
                        <a href={selectedApp.id_proof_url} target="_blank" rel="noopener noreferrer" className="admin-doc-link">
                          Open <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    {selectedApp.id_proof_url ? (
                      <a href={selectedApp.id_proof_url} target="_blank" rel="noopener noreferrer">
                        <img src={selectedApp.id_proof_url} alt="ID Proof" className="admin-doc-image" />
                      </a>
                    ) : (
                      <div className="admin-doc-empty">Not uploaded</div>
                    )}
                  </div>

                  {/* Certificate */}
                  <div className="admin-doc-card">
                    <div className="admin-doc-card-header">
                      <span><FileText size={14} /> Certificate</span>
                      {selectedApp.certificate_url && (
                        <a href={selectedApp.certificate_url} target="_blank" rel="noopener noreferrer" className="admin-doc-link">
                          Open <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    {selectedApp.certificate_url ? (
                      <a href={selectedApp.certificate_url} target="_blank" rel="noopener noreferrer">
                        <img src={selectedApp.certificate_url} alt="Certificate" className="admin-doc-image" />
                      </a>
                    ) : (
                      <div className="admin-doc-empty">Not uploaded</div>
                    )}
                  </div>
                </div>

                {/* Skill Verification Video */}
                <div className="admin-doc-card" style={{ marginTop: '16px' }}>
                  <div className="admin-doc-card-header">
                    <span><Video size={14} /> Work Sample Video</span>
                    {videoUrl && (
                      <a href={getVideoViewUrl(videoUrl)} target="_blank" rel="noopener noreferrer" className="admin-doc-link">
                        Open in new tab <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  {videoUrl ? (
                    <video
                      src={getVideoViewUrl(videoUrl)}
                      controls
                      preload="metadata"
                      style={{ width: '100%', maxHeight: '360px', borderRadius: '8px', backgroundColor: '#000' }}
                    />
                  ) : (
                    <div className="admin-doc-empty">No video uploaded</div>
                  )}
                </div>

                {/* Reviewer Info / Comment Box */}
                <div style={{ marginTop: '20px' }}>
                  <h4 className="admin-section-label">
                    Reviewer Comments
                    {selectedApp.reviewer?.name ? ` (reviewed by ${selectedApp.reviewer.name})` : ''}
                  </h4>
                  {selectedApp.verification_status === 'PENDING' ? (
                    <textarea
                      value={reviewerComments}
                      onChange={(e) => setReviewerComments(e.target.value)}
                      placeholder="Optional note for the worker (e.g., reason for rejection or verification note)..."
                      rows={3}
                      className="admin-textarea"
                    />
                  ) : (
                    <p style={{ margin: 0, fontSize: '13px', color: '#374151', background: '#F9FAFB', padding: '12px', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
                      {selectedApp.reviewer_comments || 'No comments recorded.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="admin-modal-footer">
                <button className="action-btn btn-reject" onClick={() => setSelectedApp(null)}>
                  Close
                </button>
                {selectedApp.verification_status === 'PENDING' && (
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                      className="action-btn"
                      style={{ backgroundColor: '#DC2626', color: 'white' }}
                      disabled={submitting}
                      onClick={() => handleVerification(selectedApp.id, 'REJECTED', reviewerComments)}
                    >
                      {submitting ? 'Saving...' : 'Reject Worker'}
                    </button>
                    <button
                      className="action-btn btn-approve"
                      disabled={submitting}
                      onClick={() => handleVerification(selectedApp.id, 'APPROVED', reviewerComments)}
                    >
                      {submitting ? 'Saving...' : 'Approve Worker'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
