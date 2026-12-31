import { Search } from 'lucide-react';
import { useState, useEffect } from 'react';
import apiClient from '../../../api/client';
import { useTranslation } from "react-i18next";

function getVideoViewUrl(url: string): string {
  if (url.includes('ik.imagekit.io') && !url.includes('?')) {
    return `${url}?tr=orig-true`;
  }
  return url;
}

export default function WorkerVerificationTab() {
    const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('pending');
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchApplications();
  }, [activeTab]);

  const fetchApplications = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get(`/admin/skill-verification?status=${activeTab}`);
      if (res.data?.data) {
        setApplications(res.data.data);
      }
    } catch (error) {
      console.error('Failed to fetch verification applications', error);
    } finally {
      setLoading(false);
    }
  };

  const handleVerification = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await apiClient.patch(`/admin/skill-verification/${id}`, {
        verificationStatus: status,
      });
      fetchApplications(); // Refresh list
    } catch (error) {
      console.error(`Failed to ${status} application`, error);
      alert(`Failed to ${status} application`);
    }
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
          <input type="text" placeholder={t('newlyAdded.searchApplications')} />
        </div>
      </div>

      <div className="admin-tabs">
        {['pending', 'approved', 'rejected'].map(t => (
          <button 
            key={t}
            className={`admin-tab ${activeTab === t ? 'active' : ''}`}
            onClick={() => setActiveTab(t)}
            style={{ textTransform: 'capitalize' }}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="admin-table-container">
        <table className="admin-table">
          <tbody>
            {loading ? (
              <tr><td colSpan={3} style={{ textAlign: 'center', padding: '24px' }}>{t('newlyAdded.loading')}</td></tr>
            ) : applications.length === 0 ? (
              <tr><td colSpan={3} style={{ textAlign: 'center', padding: '24px' }}>{t('newlyAdded.no')}{activeTab} {t('newlyAdded.applicationsFound')}</td></tr>
            ) : applications.map(app => (
              <tr key={app.id}>
                <td style={{ width: '40%' }}>
                  <div className="user-info-cell">
                    <div className="user-initial-avatar" style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}>
                      {app.worker?.name ? app.worker.name.charAt(0).toUpperCase() : '?'}
                    </div>
                    <div className="user-info-text">
                      <strong>{app.worker?.name || 'Unknown User'}</strong>
                      <span>{app.service_category || 'General'} • {app.worker?.phone || 'No phone'}</span>
                    </div>
                  </div>
                </td>
                <td style={{ width: '20%' }}>
                  <div className="user-info-text">
                    <strong>{t('newlyAdded.submitted')}</strong>
                    <span>{new Date(app.created_at).toLocaleDateString()}</span>
                  </div>
                </td>
                <td style={{ width: '40%', textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                    {app.video_url ? (
                      <a
                        href={getVideoViewUrl(app.video_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '12px', color: '#059669', textDecoration: 'underline' }}
                      >
                        ✓ Video
                      </a>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#9CA3AF' }}>No Video</span>
                    )}
                    {app.id_proof_url ? (
                      <a
                        href={app.id_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '12px', color: '#059669', textDecoration: 'underline', marginLeft: '8px' }}
                      >
                        ✓ ID Proof
                      </a>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#DC2626', marginLeft: '8px' }}>✗ No ID</span>
                    )}
                    {app.certificate_url ? (
                      <a
                        href={app.certificate_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '12px', color: '#059669', textDecoration: 'underline', marginLeft: '8px' }}
                      >
                        ✓ Certificate
                      </a>
                    ) : (
                      <span style={{ fontSize: '12px', color: '#9CA3AF', marginLeft: '8px' }}>No Cert</span>
                    )}
                    {activeTab === 'pending' && (
                      <>
                        <button className="action-btn btn-reject" style={{ marginLeft: '16px' }} onClick={() => handleVerification(app.id, 'rejected')}>{t('newlyAdded.reject')}</button>
                        <button className="action-btn btn-approve" onClick={() => handleVerification(app.id, 'approved')}>{t('newlyAdded.approve')}</button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
