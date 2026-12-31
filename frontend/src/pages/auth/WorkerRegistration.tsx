import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import apiClient from '../../api/client';
import './Registration.css';
import { useTranslation } from 'react-i18next';

const CATEGORY_OPTIONS = [
  { value: 'Electrician', labelKey: 'newlyAdded.electrician' },
  { value: 'Plumber', labelKey: 'newlyAdded.plumber' },
  { value: 'Carpenter', labelKey: 'newlyAdded.carpenter' },
];

export default function WorkerRegistration() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
  });

  const [gender, setGender] = useState('Male');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');

  // Professional details (now properly wired and saved to DB)
  const [craft, setCraft] = useState('');
  const [experience, setExperience] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [category, setCategory] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [profilePic, setProfilePic] = useState<File | null>(null);
  const [workVideo, setWorkVideo] = useState<File | null>(null);
  const [certificate, setCertificate] = useState<File | null>(null);
  const [idProof, setIdProof] = useState<File | null>(null);

  const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

  const buildSkillsList = (): string[] => {
    const raw = [
      category.trim(),
      craft.trim(),
      ...skillsInput.split(',').map((s) => s.trim()),
    ].filter(Boolean);

    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of raw) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(item);
      }
    }
    return result;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const oversized = [
      { file: profilePic, label: 'Profile photo' },
      { file: workVideo, label: 'Work sample video' },
      { file: certificate, label: 'Certificate' },
      { file: idProof, label: 'ID proof' },
    ].find((item) => item.file && item.file.size > MAX_FILE_SIZE_BYTES);

    if (oversized) {
      setError(`${oversized.label} exceeds the 25 MB limit. Please choose a smaller file.`);
      return;
    }

    const parsedExperience = Math.max(0, Math.floor(Number(experience) || 0));
    const skills = buildSkillsList();

    setLoading(true);

    try {
      const res = await apiClient.post('/auth/register', {
        ...formData,
        address: pincode ? `${address}, ${pincode}` : address,
        experience: parsedExperience,
        skills,
        role: 'WORKER',
      });

      if (res.data?.data) {
        const { user, accessToken, refreshToken } = res.data.data;
        login(user, accessToken, refreshToken);

        const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'multipart/form-data' };
        const uploadTasks: Promise<unknown>[] = [];

        if (profilePic) {
          const fd = new FormData();
          fd.append('image', profilePic);
          uploadTasks.push(apiClient.post('/users/profile-picture', fd, { headers }));
        }

        if (workVideo || idProof || certificate) {
          const fd = new FormData();
          if (workVideo) fd.append('video', workVideo);
          if (idProof) fd.append('idProof', idProof);
          if (certificate) fd.append('certificate', certificate);
          fd.append('skills', JSON.stringify(skills));
          uploadTasks.push(apiClient.post('/workers/verification/documents', fd, { headers }));
        }

        if (uploadTasks.length > 0) {
          const results = await Promise.allSettled(uploadTasks);
          const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
          if (failed.length > 0) {
            const msg = failed
              .map((f) => f.reason?.response?.data?.message || f.reason?.message || 'Upload failed')
              .join('; ');
            setError(`Account created, but some files failed to upload: ${msg}. You can re-upload them from your profile.`);
            return;
          }
        }

        navigate('/worker/home');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to register');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container" style={{ paddingBottom: '32px' }}>
      <div className="app-header" style={{ padding: '16px 0', border: 'none' }}>
        <button className="back-btn" onClick={() => navigate('/landing')}>
          <ChevronLeft size={24} />
        </button>
      </div>

      <div className="auth-content">
        <h1 className="auth-title">{t('newlyAdded.workerRegistration')}</h1>
        <p className="auth-subtitle">{t('newlyAdded.showcaseYourSkillsAnd')}</p>

        <form className="auth-form" onSubmit={handleRegister}>
          <div className="section-title">{t('newlyAdded.pERSONALDETAILS')}</div>

          <label className="upload-box mb-4" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
            <input type="file" accept="image/jpeg, image/png" style={{ display: 'none' }} onChange={(e) => setProfilePic(e.target.files?.[0] || null)} />
            <span className="text-primary font-semibold">{profilePic ? profilePic.name : '+ Tap to upload'}</span>
            <span className="text-muted text-xs">{t('newlyAdded.jPGOrPNGMax')}</span>
          </label>

          <div className="input-group">
            <label>{t('newlyAdded.fullName')}</label>
            <input
              type="text"
              placeholder={t('newlyAdded.egRameshKumar')}
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.emailAddress')}</label>
            <input
              type="email"
              placeholder={t('newlyAdded.youexamplecom')}
              required
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.password')}</label>
            <input
              type="password"
              placeholder={t('newlyAdded.createAPassword')}
              required
              minLength={8}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.mobileNumber')}</label>
            <input
              type="tel"
              placeholder="9876543210"
              required
              pattern="^[6-9]\d{9}$"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.address')}</label>
            <input
              type="text"
              placeholder={t('newlyAdded.houseNoStreetArea')}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.gender')}</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              {['Male', 'Female', 'Other'].map((g) => (
                <button
                  key={g}
                  type="button"
                  style={{
                    flex: 1,
                    padding: '10px 0',
                    border: `1px solid ${gender === g ? 'var(--primary)' : 'var(--border)'}`,
                    borderRadius: '8px',
                    background: gender === g ? 'var(--primary-light)' : 'transparent',
                    color: gender === g ? 'var(--primary)' : 'var(--text-main)',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                  onClick={() => setGender(g)}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.pincode')}</label>
            <input
              type="text"
              placeholder="474011"
              required
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
            />
          </div>

          {/* PROFESSIONAL DETAILS */}
          <div className="section-title mt-6">{t('newlyAdded.pROFESSIONALDETAILS')}</div>

          <div className="input-group">
            <label>{t('newlyAdded.craftTrade')}</label>
            <input
              type="text"
              placeholder={t('newlyAdded.egElectricianPlumberCarpenter')}
              required
              value={craft}
              onChange={(e) => setCraft(e.target.value)}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.experience')}</label>
            <input
              type="number"
              min={0}
              max={80}
              placeholder={t('newlyAdded.yearsOfExperience')}
              required
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.skills')}</label>
            <input
              type="text"
              placeholder={t('newlyAdded.egWiringFittingRepair')}
              required
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
            />
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.category')}</label>
            <select required value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="" disabled>
                {t('newlyAdded.selectAServiceCategory')}
              </option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.workSampleVideo')}</label>
            <label className="upload-box" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
              <input type="file" accept="video/mp4, video/webm" style={{ display: 'none' }} onChange={(e) => setWorkVideo(e.target.files?.[0] || null)} />
              <span className="text-primary font-semibold">{workVideo ? workVideo.name : '+ Tap to upload'}</span>
              <span className="text-muted text-xs">{t('newlyAdded.showYourBestWork')}</span>
            </label>
          </div>

          <div className="input-group">
            <label>{t('newlyAdded.certificateOptional')}</label>
            <label className="upload-box" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
              <input type="file" accept="image/jpeg, image/png" style={{ display: 'none' }} onChange={(e) => setCertificate(e.target.files?.[0] || null)} />
              <span className="text-primary font-semibold">{certificate ? certificate.name : '+ Tap to upload'}</span>
              <span className="text-muted text-xs">{t('newlyAdded.tradeCertificateOrLicense')}</span>
            </label>
          </div>

          {/* VERIFICATION */}
          <div className="section-title mt-6">{t('newlyAdded.vERIFICATION')}</div>

          <div className="input-group">
            <label>{t('newlyAdded.aadhaarCardDocument')}</label>
            <label className="upload-box" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
              <input type="file" accept="image/jpeg, image/png" style={{ display: 'none' }} onChange={(e) => setIdProof(e.target.files?.[0] || null)} />
              <span className="text-primary font-semibold">{idProof ? idProof.name : '+ Tap to upload'}</span>
              <span className="text-muted text-xs">{t('newlyAdded.clearPhotoOrPDF')}</span>
            </label>
          </div>

          {error && (
            <div style={{ color: 'var(--error)', fontSize: '14px', marginBottom: '16px', textAlign: 'center' }}>
              {error}
            </div>
          )}

          <button type="submit" className="btn-primary mt-6" disabled={loading}>
            {loading ? 'Registering...' : 'Register'}
          </button>
        </form>
      </div>
    </div>
  );
}
