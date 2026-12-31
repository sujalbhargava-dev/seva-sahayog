import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { User, Lock, Globe, Sliders, Server, Users, CheckCircle2, AlertCircle, Save, RefreshCw } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import apiClient from '../../../api/client';
import LanguagePicker from '../../../components/LanguagePicker';

interface AdminSettingsData {
  admin: {
    id: string;
    name: string;
    email: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  };
  platform: {
    environment: string;
    platformFeePercent: number;
    welfareContributionPercent: number;
    searchRadiusKm: number;
    maxSearchRadiusKm: number;
    paginationDefaultLimit: number;
    paginationMaxLimit: number;
    maxUploadSizeMb: number;
    matchWeights: {
      skill: number;
      distance: number;
      availability: number;
      workload: number;
      rating: number;
    };
  };
  integrations: {
    supabaseConfigured: boolean;
    supabaseMissing?: string[];
    imagekitConfigured: boolean;
    imagekitUploadReady?: boolean;
    imagekitMissing?: string[];
    razorpayConfigured: boolean;
    razorpayMissing?: string[];
    aiServiceUrl: string;
    aiServiceIsLocal?: boolean;
  };
}

interface IntegrationCheckResult {
  status: 'ok' | 'error' | 'unconfigured' | 'partial';
  message: string;
  latencyMs?: number;
  missing?: string[];
}

interface IntegrationChecks {
  checkedAt: string;
  supabase: IntegrationCheckResult;
  imagekit: IntegrationCheckResult;
  razorpay: IntegrationCheckResult;
  aiService: IntegrationCheckResult;
}

interface AdminAccount {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

export default function SettingsTab() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const [settings, setSettings] = useState<AdminSettingsData | null>(null);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Profile form state
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live integration checks
  const [checks, setChecks] = useState<IntegrationChecks | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [settingsRes, adminsRes] = await Promise.all([
        apiClient.get('/admin/settings'),
        apiClient.get('/admin/admins'),
      ]);
      const data: AdminSettingsData | undefined = settingsRes.data?.data;
      if (data) {
        setSettings(data);
        setName(data.admin.name || '');
        setEmail(data.admin.email || '');
      }
      if (Array.isArray(adminsRes.data?.data)) {
        setAdmins(adminsRes.data.data);
      }
    } catch (err: any) {
      console.error('Failed to load admin settings', err);
      setLoadError(err.response?.data?.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileSaving(true);
    try {
      const res = await apiClient.patch('/admin/profile', { name, email });
      const updated = res.data?.data;
      if (updated) {
        updateUser({ name: updated.name, email: updated.email });
        setSettings((prev) => (prev ? { ...prev, admin: { ...prev.admin, ...updated } } : prev));
        setAdmins((prev) =>
          prev.map((a) => (a.id === updated.id ? { ...a, name: updated.name, email: updated.email } : a))
        );
      }
      setProfileMsg({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err: any) {
      setProfileMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to update profile.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (newPassword.length < 8) {
      setPasswordMsg({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setPasswordSaving(true);
    try {
      await apiClient.patch('/admin/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({ type: 'success', text: 'Password changed successfully.' });
    } catch (err: any) {
      setPasswordMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to change password.',
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleTestIntegrations = async () => {
    setChecking(true);
    setCheckError('');
    try {
      const res = await apiClient.get('/admin/integrations/check');
      if (res.data?.data) {
        setChecks(res.data.data);
      }
    } catch (err: any) {
      setCheckError(err.response?.data?.message || 'Failed to run integration checks.');
    } finally {
      setChecking(false);
    }
  };

  const renderCheckPill = (check: IntegrationCheckResult | undefined, fallbackConfigured: boolean, fallbackLabel?: string) => {
    if (!check) {
      return (
        <span className={`status-pill ${fallbackConfigured ? 'status-approved' : fallbackLabel === 'Partial' ? 'status-pending' : 'status-rejected'}`}>
          {fallbackLabel || (fallbackConfigured ? 'Configured' : 'Missing')}
        </span>
      );
    }
    if (check.status === 'ok') {
      return (
        <span className="status-pill status-approved">
          Connected{typeof check.latencyMs === 'number' ? ` (${check.latencyMs}ms)` : ''}
        </span>
      );
    }
    if (check.status === 'partial') {
      return <span className="status-pill status-pending">Partial</span>;
    }
    if (check.status === 'unconfigured') {
      return <span className="status-pill status-rejected">Not Configured</span>;
    }
    return <span className="status-pill status-rejected">Error</span>;
  };

  const renderFeedback = (msg: { type: 'success' | 'error'; text: string } | null) => {
    if (!msg) return null;
    const isSuccess = msg.type === 'success';
    return (
      <div className={`admin-settings-alert ${isSuccess ? 'success' : 'error'}`}>
        {isSuccess ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
        <span>{msg.text}</span>
      </div>
    );
  };

  const weightEntries = settings
    ? [
        { label: 'Skill Match', value: settings.platform.matchWeights.skill, color: '#059669' },
        { label: 'Distance', value: settings.platform.matchWeights.distance, color: '#2563EB' },
        { label: 'Availability', value: settings.platform.matchWeights.availability, color: '#7C3AED' },
        { label: 'Workload Fairness', value: settings.platform.matchWeights.workload, color: '#D97706' },
        { label: 'Rating', value: settings.platform.matchWeights.rating, color: '#EC4899' },
      ]
    : [];

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-title">
          <h1>{t('newlyAdded.settings')}</h1>
          <p>Manage your admin account, security, language, and view live platform configuration.</p>
        </div>
      </div>

      {loadError && (
        <div className="admin-settings-alert error" style={{ marginBottom: '20px' }}>
          <AlertCircle size={15} />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="admin-settings-card" style={{ textAlign: 'center', padding: '40px', color: '#6B7280' }}>
          Loading settings...
        </div>
      ) : (
        <div className="admin-settings-grid">
          {/* Admin Profile */}
          <section className="admin-settings-card">
            <div className="admin-settings-card-header">
              <div className="admin-settings-icon" style={{ background: '#ECFDF5', color: '#059669' }}>
                <User size={18} />
              </div>
              <div>
                <h3>Admin Profile</h3>
                <p>Update your display name and email address.</p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="admin-settings-form">
              <div className="admin-field">
                <label htmlFor="admin-name">Full Name</label>
                <input
                  id="admin-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
              <div className="admin-field">
                <label htmlFor="admin-email">Email Address</label>
                <input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {settings?.admin?.created_at && (
                <p className="admin-settings-meta">
                  Account created {new Date(settings.admin.created_at).toLocaleDateString()}
                </p>
              )}
              {renderFeedback(profileMsg)}
              <button type="submit" className="action-btn btn-approve admin-settings-btn" disabled={profileSaving}>
                <Save size={14} /> {profileSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </section>

          {/* Security / Password */}
          <section className="admin-settings-card">
            <div className="admin-settings-card-header">
              <div className="admin-settings-icon" style={{ background: '#FEF3C7', color: '#D97706' }}>
                <Lock size={18} />
              </div>
              <div>
                <h3>Security</h3>
                <p>Change your admin login password.</p>
              </div>
            </div>

            <form onSubmit={handleChangePassword} className="admin-settings-form">
              <div className="admin-field">
                <label htmlFor="current-pw">Current Password</label>
                <input
                  id="current-pw"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="admin-field">
                <label htmlFor="new-pw">New Password (min 8 characters)</label>
                <input
                  id="new-pw"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
              <div className="admin-field">
                <label htmlFor="confirm-pw">Confirm New Password</label>
                <input
                  id="confirm-pw"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
              {renderFeedback(passwordMsg)}
              <button type="submit" className="action-btn btn-approve admin-settings-btn" disabled={passwordSaving}>
                <Lock size={14} /> {passwordSaving ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </section>

          {/* Language */}
          <section className="admin-settings-card">
            <div className="admin-settings-card-header">
              <div className="admin-settings-icon" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                <Globe size={18} />
              </div>
              <div>
                <h3>Language</h3>
                <p>Choose your preferred admin interface language.</p>
              </div>
            </div>
            <LanguagePicker />
          </section>

          {/* Integrations Status */}
          <section className="admin-settings-card">
            <div className="admin-settings-card-header" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="admin-settings-icon" style={{ background: '#F5F3FF', color: '#7C3AED' }}>
                  <Server size={18} />
                </div>
                <div>
                  <h3>Integrations</h3>
                  <p>Configuration and live connectivity status.</p>
                </div>
              </div>
              <button
                type="button"
                className="action-btn btn-reject"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}
                onClick={handleTestIntegrations}
                disabled={checking}
              >
                <RefreshCw size={13} />
                {checking ? 'Testing...' : 'Test Connections'}
              </button>
            </div>
            {checkError && (
              <div className="admin-settings-alert error" style={{ marginBottom: '12px' }}>
                <AlertCircle size={15} />
                <span>{checkError}</span>
              </div>
            )}
            {settings && (
              <div className="admin-kv-list">
                <div className="admin-kv-row">
                  <span>Environment</span>
                  <span className="status-pill status-pending" style={{ textTransform: 'uppercase' }}>
                    {settings.platform.environment}
                  </span>
                </div>

                <div className="admin-kv-row-block">
                  <div className="admin-kv-row-top">
                    <span>Supabase Database</span>
                    {renderCheckPill(checks?.supabase, settings.integrations.supabaseConfigured)}
                  </div>
                  {(checks?.supabase?.message || (settings.integrations.supabaseMissing?.length ?? 0) > 0) && (
                    <div className="admin-kv-detail">
                      {checks?.supabase?.message}
                      {(settings.integrations.supabaseMissing?.length ?? 0) > 0 && (
                        <span> (Missing: {settings.integrations.supabaseMissing!.join(', ')})</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="admin-kv-row-block">
                  <div className="admin-kv-row-top">
                    <span>ImageKit Storage</span>
                    {renderCheckPill(
                      checks?.imagekit,
                      settings.integrations.imagekitConfigured,
                      settings.integrations.imagekitConfigured
                        ? 'Configured'
                        : settings.integrations.imagekitUploadReady
                          ? 'Partial'
                          : 'Missing'
                    )}
                  </div>
                  {(checks?.imagekit?.message || (settings.integrations.imagekitMissing?.length ?? 0) > 0) && (
                    <div className="admin-kv-detail">
                      {checks?.imagekit?.message ||
                        (settings.integrations.imagekitUploadReady
                          ? 'Private key is set, optional keys missing'
                          : 'Not configured on server')}
                      {(settings.integrations.imagekitMissing?.length ?? 0) > 0 && (
                        <span> — Missing: {settings.integrations.imagekitMissing!.join(', ')}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="admin-kv-row-block">
                  <div className="admin-kv-row-top">
                    <span>Razorpay Payments</span>
                    {renderCheckPill(checks?.razorpay, settings.integrations.razorpayConfigured)}
                  </div>
                  {(checks?.razorpay?.message || (settings.integrations.razorpayMissing?.length ?? 0) > 0) && (
                    <div className="admin-kv-detail">
                      {checks?.razorpay?.message}
                      {(settings.integrations.razorpayMissing?.length ?? 0) > 0 && (
                        <span> (Missing: {settings.integrations.razorpayMissing!.join(', ')})</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="admin-kv-row-block">
                  <div className="admin-kv-row-top">
                    <span>AI Service URL</span>
                    {checks?.aiService ? (
                      renderCheckPill(checks.aiService, false)
                    ) : (
                      <span className="admin-kv-value">{settings.integrations.aiServiceUrl || 'Not set'}</span>
                    )}
                  </div>
                  {(checks?.aiService?.message || (settings.platform.environment === 'production' && settings.integrations.aiServiceIsLocal)) && (
                    <div className="admin-kv-detail">
                      {checks?.aiService?.message || 'Using default localhost URL — set AI_SERVICE_URL on server'}
                    </div>
                  )}
                </div>

                {checks?.checkedAt && (
                  <p className="admin-settings-meta" style={{ marginTop: '10px' }}>
                    Last tested {new Date(checks.checkedAt).toLocaleTimeString()}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Platform Configuration (full width) */}
          {settings && (
            <section className="admin-settings-card admin-settings-full">
              <div className="admin-settings-card-header">
                <div className="admin-settings-icon" style={{ background: '#F0FDF4', color: '#059669' }}>
                  <Sliders size={18} />
                </div>
                <div>
                  <h3>Platform Configuration</h3>
                  <p>Live values loaded from server environment variables and platform defaults (read-only).</p>
                </div>
              </div>

              <div className="admin-config-stats">
                <div className="admin-config-stat">
                  <span>Platform Fee</span>
                  <strong>{settings.platform.platformFeePercent}%</strong>
                </div>
                <div className="admin-config-stat">
                  <span>Welfare Contribution</span>
                  <strong>{settings.platform.welfareContributionPercent}%</strong>
                </div>
                <div className="admin-config-stat">
                  <span>Search Radius</span>
                  <strong>
                    {settings.platform.searchRadiusKm} km <small>(max {settings.platform.maxSearchRadiusKm})</small>
                  </strong>
                </div>
                <div className="admin-config-stat">
                  <span>Max Upload Size</span>
                  <strong>{settings.platform.maxUploadSizeMb} MB</strong>
                </div>
              </div>

              <h4 className="admin-section-label" style={{ marginTop: '20px' }}>Fair Match Algorithm Weights</h4>
              <div className="admin-weights-list">
                {weightEntries.map((w) => {
                  const pct = Math.round(w.value * 100);
                  return (
                    <div key={w.label} className="admin-weight-row">
                      <div className="admin-weight-label">
                        <span>{w.label}</span>
                        <strong>{pct}%</strong>
                      </div>
                      <div className="progress-bar-bg">
                        <div className="progress-bar-fill" style={{ width: `${pct}%`, backgroundColor: w.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Admin Accounts (full width) */}
          <section className="admin-settings-card admin-settings-full">
            <div className="admin-settings-card-header">
              <div className="admin-settings-icon" style={{ background: '#F3F4F6', color: '#374151' }}>
                <Users size={18} />
              </div>
              <div>
                <h3>Admin Accounts</h3>
                <p>Accounts with administrative access to this portal.</p>
              </div>
            </div>

            <div className="admin-table-container" style={{ boxShadow: 'none', border: '1px solid #E5E7EB' }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Admin</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: 'center', color: '#6B7280' }}>
                        No admin accounts found.
                      </td>
                    </tr>
                  ) : (
                    admins.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <div className="user-info-cell">
                            <div className="user-initial-avatar" style={{ background: '#ECFDF5', color: '#059669' }}>
                              {(a.name || a.email || 'A').charAt(0).toUpperCase()}
                            </div>
                            <div className="user-info-text">
                              <strong>
                                {a.name}
                                {a.id === user?.id && (
                                  <span style={{ marginLeft: '6px', fontSize: '11px', color: '#059669', fontWeight: 600 }}>
                                    (You)
                                  </span>
                                )}
                              </strong>
                              <span>{a.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`status-pill ${a.is_active ? 'status-active' : 'status-suspended'}`}>
                            {a.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ color: '#6B7280' }}>
                          {new Date(a.created_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
