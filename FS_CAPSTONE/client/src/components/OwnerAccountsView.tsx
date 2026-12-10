import React, { useEffect, useState } from 'react';
import { Edit3, KeyRound, Plus, UserCheck, UserX, X } from 'lucide-react';
import { usePos } from '../store/posStore';
import { UserRole } from '../types/pos';
import { ApiAccount, userApi } from '../lib/api';
import { formatDateID } from '../utils/format';

export const OwnerAccountsView: React.FC = () => {
  const { currentUser } = usePos();

  // Daftar akun diambil dari server (MySQL), bukan dari localStorage.
  const [users, setUsers] = useState<ApiAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ApiAccount | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<UserRole>('cashier');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<ApiAccount | null>(null);
  const [newPass, setNewPass] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setLoadError(null);
    const res = await userApi.list();
    if (res.success && res.data) {
      setUsers(res.data);
    } else {
      setLoadError(res.message || 'Gagal memuat daftar akun.');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (currentUser?.role === 'owner') void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.role]);

  if (currentUser?.role !== 'owner') {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <div className="hiroo-card p-6 text-center">
          <h2 className="text-lg font-extrabold text-[#991B1B]">Akses Ditolak</h2>
          <p className="text-xs text-abeto/70 mt-1">
            Hanya Owner yang dapat mengelola akun pengguna.
          </p>
        </div>
      </div>
    );
  }

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const openAdd = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setRole('cashier');
    setPassword('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: ApiAccount) => {
    setEditingUser(u);
    setName(u.name);
    setUsername(u.username);
    setRole(u.role);
    setPassword('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    const res = editingUser
      ? await userApi.update(editingUser.id, {
          name: name.trim(),
          username: username.trim(),
          role,
        })
      : await userApi.create({
          name: name.trim(),
          username: username.trim(),
          role,
          password,
        });
    setSaving(false);

    if (!res.success) {
      setFormError(res.message);
      return;
    }
    setModalOpen(false);
    showToast(editingUser ? 'Akun berhasil diperbarui.' : 'Akun baru berhasil dibuat.');
    await loadUsers();
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || saving) return;
    setResetError(null);
    setSaving(true);
    const res = await userApi.resetPassword(resetTarget.id, newPass);
    setSaving(false);
    if (!res.success) {
      setResetError(res.message);
      return;
    }
    const username = resetTarget.username;
    setResetTarget(null);
    setNewPass('');
    showToast(`Kata sandi ${username} berhasil direset.`);
  };

  const handleToggleActive = async (u: ApiAccount) => {
    const res = await userApi.setActive(u.id, !u.is_active);
    if (!res.success) {
      showToast(res.message);
      return;
    }
    showToast(u.is_active ? `Akun ${u.username} dinonaktifkan.` : `Akun ${u.username} diaktifkan.`);
    await loadUsers();
  };

  return (
    <div className="mx-auto max-w-[1200px] px-3 sm:px-6 pb-10 space-y-5">
      <div className="rounded-3xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-5 text-crema shadow-lg shadow-abeto/20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-crema/75">
            Manajemen Akses Pengguna
          </p>
          <h1 className="font-chancery italic text-3xl sm:text-4xl">
            Kelola Akun ({users.length})
          </h1>
          <p className="text-xs text-crema/75 mt-0.5">
            Tambah kasir/owner baru, nonaktifkan akun staf yang tidak bertugas, atau reset kata sandi.
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white shadow-md shadow-black/20 hover:brightness-110 py-2.5 px-5 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Akun</span>
        </button>
      </div>

      {toastMsg && (
        <div className="rounded-2xl bg-tomate text-white px-4 py-2.5 text-xs font-bold">
          {toastMsg}
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#C93B2B] bg-[#FDECEC] px-4 py-2.5 text-xs font-semibold text-[#991B1B] flex items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="rounded-full border border-[#C93B2B] px-3 py-1 font-bold cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}

      <div className="hiroo-card p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-abeto/20 font-mono-tabular text-abeto/70">
              <th className="py-2.5 pr-4">Nama Lengkap</th>
              <th className="py-2.5 pr-4">Username</th>
              <th className="py-2.5 pr-4">Peran (Role)</th>
              <th className="py-2.5 pr-4">Status</th>
              <th className="py-2.5 pr-4">Dibuat</th>
              <th className="py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading && users.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-abeto/70">
                  Memuat daftar akun...
                </td>
              </tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className="border-b border-abeto/10">
                <td className="py-3 pr-4 font-bold">{u.name}</td>
                <td className="py-3 pr-4 font-mono-tabular">{u.username}</td>
                <td className="py-3 pr-4">
                  <span
                    className={`rounded-full border border-abeto/20 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold uppercase ${
                      u.role === 'owner'
                        ? 'bg-abeto text-crema'
                        : 'bg-crema text-abeto'
                    }`}
                  >
                    {u.role === 'owner' ? 'Owner' : 'Kasir'}
                  </span>
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`font-mono-tabular font-bold ${
                      u.is_active ? 'text-[#365911]' : 'text-[#C93B2B]'
                    }`}
                  >
                    {u.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="py-3 pr-4 font-mono-tabular text-abeto/70">
                  {formatDateID(u.created_at.replace(' ', 'T'))}
                </td>
                <td className="py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      className="rounded-full border border-abeto/25 bg-white px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-zinc-100 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setNewPass('');
                        setResetError(null);
                      }}
                      className="rounded-full border border-abeto/25 bg-white px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-zinc-100 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Reset Sandi</span>
                    </button>
                    {String(u.id) !== String(currentUser.id) && (
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(u)}
                        className={`rounded-full border border-abeto/25 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          u.is_active
                            ? 'bg-[#FDECEC] text-[#991B1B]'
                            : 'bg-[#EEF6E4] text-[#365911]'
                        }`}
                      >
                        {u.is_active ? (
                          <>
                            <UserX className="w-3 h-3" />
                            <span>Nonaktifkan</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3" />
                            <span>Aktifkan</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md hiroo-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-chancery italic text-2xl text-abeto">
                {editingUser ? `Ubah Akun: ${editingUser.name}` : 'Tambah Akun Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Username *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Peran (Role) *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs"
              >
                <option value="cashier">Kasir</option>
                <option value="owner">Owner</option>
              </select>
            </div>

            {!editingUser && (
              <div>
                <label className="block text-xs font-bold mb-1">Password Awal *</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs"
                />
              </div>
            )}

            {formError && (
              <p className="text-xs font-semibold text-[#C93B2B]">{formError}</p>
            )}

            <button
              type="submit"
              className="w-full hiroo-btn-dark rounded-full py-2.5 text-xs font-bold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleResetSubmit}
            className="w-full max-w-sm hiroo-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-chancery italic text-2xl text-abeto">
                Reset Kata Sandi: {resetTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                Kata Sandi Baru (min. 4 karakter)
              </label>
              <input
                type="password"
                required
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs"
              />
            </div>
            {resetError && (
              <p className="text-xs font-semibold text-[#C93B2B]">{resetError}</p>
            )}
            <button
              type="submit"
              className="w-full hiroo-btn-dark rounded-full py-2.5 text-xs font-bold cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};