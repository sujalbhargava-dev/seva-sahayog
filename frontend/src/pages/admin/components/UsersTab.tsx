import { Search, ChevronDown, Trash2, Ban, CheckCircle2, X, AlertTriangle } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import apiClient from '../../../api/client';
import { useTranslation } from 'react-i18next';

export default function UsersTab() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('All Users');
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchUsers();
  }, [activeTab]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      let role = '';
      if (activeTab.includes('Customers')) role = 'customer';
      if (activeTab.includes('Workers')) role = 'worker';

      const queryParams = new URLSearchParams();
      if (role) queryParams.append('role', role);
      if (search) queryParams.append('search', search);

      const res = await apiClient.get(`/admin/users?${queryParams.toString()}`);
      if (res.data?.data) {
        setUsers(res.data.data);
      }
    } catch (error) {
      console.error('Failed to fetch users', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchUsers();
  };

  const handleToggleStatus = async (user: any) => {
    setOpenMenuId(null);
    setTogglingId(user.id);
    try {
      const nextActive = !user.is_active;
      await apiClient.patch(`/admin/users/${user.id}`, { isActive: nextActive });
      setUsers((prev) =>
        prev.map((item) => (item.id === user.id ? { ...item, is_active: nextActive } : item))
      );
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update user status');
    } finally {
      setTogglingId(null);
    }
  };

  const openDeleteModal = (user: any) => {
    setOpenMenuId(null);
    setDeleteError('');
    setUserToDelete(user);
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const roleParam = userToDelete.role ? `?role=${String(userToDelete.role).toLowerCase()}` : '';
      await apiClient.delete(`/admin/users/${userToDelete.id}${roleParam}`);
      setUsers((prev) => prev.filter((item) => item.id !== userToDelete.id));
      setUserToDelete(null);
    } catch (err: any) {
      setDeleteError(err.response?.data?.message || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-title">
          <h1>{t('newlyAdded.users')}</h1>
          <p>{t('newlyAdded.manageUsersAcrossThe')}</p>
        </div>
        <form onSubmit={handleSearch} className="admin-search-bar">
          <Search size={16} color="#9CA3AF" />
          <input
            type="text"
            placeholder={t('newlyAdded.searchByNameEmail')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </form>
      </div>

      <div className="admin-tabs">
        {['All Users', 'Customers', 'Workers'].map((tab) => (
          <button
            key={tab}
            className={`admin-tab ${activeTab === tab ? 'active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="admin-table-container" style={{ overflow: 'visible' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t('newlyAdded.user')}</th>
              <th>{t('newlyAdded.role')}</th>
              <th>{t('newlyAdded.location')}</th>
              <th>{t('newlyAdded.joined')}</th>
              <th>{t('newlyAdded.status')}</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '24px' }}>
                  {t('newlyAdded.loading')}
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '24px' }}>
                  {t('newlyAdded.noUsersFound')}
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const isWorker = String(u.role).toUpperCase() === 'WORKER';
                const isMenuOpen = openMenuId === u.id;
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="user-info-cell">
                        <div
                          className="user-initial-avatar"
                          style={{
                            backgroundColor: isWorker ? '#FEF08A' : '#E0F2FE',
                            color: isWorker ? '#854D0E' : '#0369A1',
                          }}
                        >
                          {u.name ? u.name.charAt(0).toUpperCase() : '?'}
                        </div>
                        <div className="user-info-text">
                          <strong>{u.name}</strong>
                          <span>{u.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>{String(u.role || '').toUpperCase()}</td>
                    <td>{u.address || '—'}</td>
                    <td>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                      <span className={`status-pill ${u.is_active ? 'status-active' : 'status-suspended'}`}>
                        {u.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div
                        className="admin-row-actions"
                        ref={isMenuOpen ? menuRef : null}
                      >
                        <button
                          type="button"
                          className="admin-edit-trigger"
                          disabled={togglingId === u.id}
                          onClick={() => setOpenMenuId(isMenuOpen ? null : u.id)}
                        >
                          {togglingId === u.id ? 'Updating...' : t('newlyAdded.edit')}
                          <ChevronDown size={14} />
                        </button>

                        {isMenuOpen && (
                          <div className="admin-dropdown-menu">
                            <button
                              type="button"
                              className="admin-dropdown-item"
                              onClick={() => handleToggleStatus(u)}
                            >
                              {u.is_active ? (
                                <>
                                  <Ban size={14} /> Suspend User
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 size={14} /> Activate User
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              className="admin-dropdown-item danger"
                              onClick={() => openDeleteModal(u)}
                            >
                              <Trash2 size={14} /> Remove User
                            </button>
                          </div>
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

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div className="admin-modal-overlay" onClick={() => !deleting && setUserToDelete(null)}>
          <div
            className="admin-modal"
            style={{ maxWidth: '460px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    background: '#FEE2E2',
                    color: '#DC2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </div>
                <h2 style={{ margin: 0, fontSize: '17px', color: '#111827' }}>Remove User</h2>
              </div>
              <button
                className="admin-modal-close"
                disabled={deleting}
                onClick={() => setUserToDelete(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="admin-modal-body">
              <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#374151', lineHeight: 1.5 }}>
                Are you sure you want to permanently remove{' '}
                <strong>{userToDelete.name}</strong> ({userToDelete.email}) from the database?
              </p>
              <p style={{ margin: 0, fontSize: '12px', color: '#6B7280', lineHeight: 1.5 }}>
                Role: <strong>{String(userToDelete.role || '').toUpperCase()}</strong>. This action
                cannot be undone and will also delete this user&apos;s associated records (such as
                bookings, reviews, notifications, and verification documents).
              </p>

              {deleteError && (
                <div className="admin-settings-alert error" style={{ marginTop: '14px' }}>
                  <AlertTriangle size={15} />
                  <span>{deleteError}</span>
                </div>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="action-btn btn-reject"
                disabled={deleting}
                onClick={() => setUserToDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="action-btn"
                style={{ backgroundColor: '#DC2626', color: 'white' }}
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'Removing...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
