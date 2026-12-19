import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  ShieldAlert,
  Terminal,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  KeyRound,
  AlertCircle,
  Check,
  X,
  RefreshCw
} from 'lucide-react';
import { ManagedUser, UserRole } from '../types';
import { api } from '../services/api';
import { useTranslation } from '../context/LanguageContext';

interface UsersViewProps {
  currentUsername: string;
  onNotify: (text: string, type?: 'info' | 'success' | 'warning') => void;
}

export const UsersView: React.FC<UsersViewProps> = ({ currentUsername, onNotify }) => {
  const { t, language } = useTranslation();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('viewer');
  const [formPassword, setFormPassword] = useState('');
  const [formMustChange, setFormMustChange] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Two-step inline delete confirmation
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err: any) {
      setError(err.message || (language === 'ru' ? 'Не удалось загрузить пользователей' : 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormUsername('');
    setFormDisplayName('');
    setFormRole('viewer');
    setFormPassword('');
    setFormMustChange(true);
    setShowPassword(false);
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (user: ManagedUser) => {
    setEditingUser(user);
    setFormUsername(user.username);
    setFormDisplayName(user.displayName || user.username);
    setFormRole(user.role);
    setFormPassword('');
    setFormMustChange(user.mustChangePassword);
    setShowPassword(false);
    setFormError(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingUser) {
      const trimmed = formUsername.trim();
      if (trimmed.length < 3 || trimmed.length > 32 || !/^[a-zA-Z0-9._-]+$/.test(trimmed)) {
        setFormError(
          language === 'ru'
            ? 'Логин должен быть от 3 до 32 символов (латиница, цифры, ., _, -)'
            : 'Username must be 3-32 characters (letters, numbers, ., _, -)'
        );
        return;
      }
      if (formPassword.trim().length < 8) {
        setFormError(t.passwordTooShort);
        return;
      }
      if (formPassword.trim().toLowerCase() === 'admin') {
        setFormError(t.passwordCannotBeAdmin);
        return;
      }
    } else if (formPassword.length > 0) {
      if (formPassword.trim().length < 8) {
        setFormError(t.passwordTooShort);
        return;
      }
      if (formPassword.trim().toLowerCase() === 'admin') {
        setFormError(t.passwordCannotBeAdmin);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editingUser) {
        await api.updateUser(editingUser.username, {
          displayName: formDisplayName.trim() || editingUser.username,
          role: formRole,
          ...(formPassword ? { password: formPassword } : {}),
          mustChangePassword: formMustChange
        });
        onNotify(
          language === 'ru'
            ? `Пользователь ${editingUser.username} обновлён`
            : `User ${editingUser.username} updated`,
          'success'
        );
      } else {
        await api.createUser({
          username: formUsername.trim(),
          displayName: formDisplayName.trim() || formUsername.trim(),
          role: formRole,
          password: formPassword,
          mustChangePassword: formMustChange
        });
        onNotify(
          language === 'ru'
            ? `Пользователь ${formUsername.trim()} создан`
            : `User ${formUsername.trim()} created`,
          'success'
        );
      }
      setShowModal(false);
      await loadUsers();
    } catch (err: any) {
      setFormError(err.message || (language === 'ru' ? 'Ошибка сохранения пользователя' : 'Failed to save user'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (username: string) => {
    try {
      await api.deleteUser(username);
      setConfirmDeleteUser(null);
      onNotify(
        language === 'ru'
          ? `Пользователь ${username} удалён`
          : `User ${username} deleted`,
        'info'
      );
      await loadUsers();
    } catch (err: any) {
      onNotify(err.message || 'Failed to delete user', 'warning');
    }
  };

  const getRoleBadge = (role: UserRole) => {
    if (role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-semibold">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
          <span>{t.roleAdmin}</span>
        </span>
      );
    }
    if (role === 'operator') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-semibold">
          <Terminal className="w-3.5 h-3.5 text-sky-400" />
          <span>{t.roleOperator}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 text-xs font-semibold">
        <Eye className="w-3.5 h-3.5 text-slate-400" />
        <span>{t.roleViewer}</span>
      </span>
    );
  };

  const adminCount = users.filter((u) => u.role === 'admin').length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            <span>{t.usersTitle}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">{t.usersSubtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadUsers}
            disabled={loading}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>

          <button
            type="button"
            id="btn-add-user"
            onClick={openCreateModal}
            className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition cursor-pointer flex items-center gap-1.5 shadow"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t.addUserBtn}</span>
          </button>
        </div>
      </div>

      {/* Role Matrix Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-amber-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-amber-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              {t.roleAdmin}
            </span>
            <span className="text-[11px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
              {adminCount}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t.roleAdminDesc}</p>
        </div>

        <div className="bg-slate-900 border border-sky-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-sky-300 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-sky-400" />
              {t.roleOperator}
            </span>
            <span className="text-[11px] font-mono text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
              {users.filter((u) => u.role === 'operator').length}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t.roleOperatorDesc}</p>
        </div>

        <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Eye className="w-4 h-4 text-slate-400" />
              {t.roleViewer}
            </span>
            <span className="text-[11px] font-mono text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
              {users.filter((u) => u.role === 'viewer').length}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{t.roleViewerDesc}</p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-center gap-2.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[11px] font-semibold tracking-wider border-b border-slate-800">
              <tr>
                <th className="p-3.5">{t.username}</th>
                <th className="p-3.5">{t.displayName}</th>
                <th className="p-3.5">{t.userRole}</th>
                <th className="p-3.5">{language === 'ru' ? 'Право на puppet agent -t' : 'puppet agent -t'}</th>
                <th className="p-3.5">{language === 'ru' ? 'Обновлён' : 'Updated'}</th>
                <th className="p-3.5 text-right">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin text-amber-400 mx-auto mb-2" />
                    <span>{language === 'ru' ? 'Загрузка учётных записей...' : 'Loading accounts...'}</span>
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.username.toLowerCase() === currentUsername.toLowerCase();
                  const canRunPuppet = u.role === 'admin' || u.role === 'operator';
                  const isConfirmingDelete = confirmDeleteUser === u.username;

                  return (
                    <tr key={u.username} className="hover:bg-slate-800/40 transition">
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-white">{u.username}</span>
                          {isSelf && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              {language === 'ru' ? 'ВЫ' : 'YOU'}
                            </span>
                          )}
                          {u.mustChangePassword && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              title={t.requirePasswordChange}
                            >
                              {language === 'ru' ? 'Смена пароля' : 'Pwd reset'}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5 text-slate-300">{u.displayName || u.username}</td>

                      <td className="p-3.5">{getRoleBadge(u.role)}</td>

                      <td className="p-3.5">
                        {canRunPuppet ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            <span>{language === 'ru' ? 'Разрешено' : 'Allowed'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                            <X className="w-3.5 h-3.5 text-rose-400" />
                            <span>{language === 'ru' ? 'Запрещено (Только просмотр)' : 'Denied (Read-Only)'}</span>
                          </span>
                        )}
                      </td>

                      <td className="p-3.5 font-mono text-xs text-slate-400">
                        {u.updatedAt ? new Date(u.updatedAt).toLocaleDateString() : '—'}
                      </td>

                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer inline-flex items-center gap-1"
                            title={t.editUserTitle}
                          >
                            <Pencil className="w-3.5 h-3.5 text-amber-400" />
                            <span className="hidden sm:inline">{language === 'ru' ? 'Изменить' : 'Edit'}</span>
                          </button>

                          {!isSelf && !(u.role === 'admin' && adminCount <= 1) && (
                            isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(u.username)}
                                  className="px-2 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer"
                                >
                                  {language === 'ru' ? 'Удалить' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUser(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition cursor-pointer"
                                >
                                  {t.cancel}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUser(u.username)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                                title={language === 'ru' ? 'Удалить пользователя' : 'Delete user'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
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
      </div>

      {/* Create / Edit User Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                  {editingUser ? <KeyRound className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {editingUser ? `${t.editUserTitle}: ${editingUser.username}` : t.createUserTitle}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {language === 'ru'
                      ? 'Настройка логина, пароля и уровня прав доступа'
                      : 'Configure login credentials and Puppet execution permissions'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-start gap-2 text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">{t.username}</label>
                  <input
                    type="text"
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    disabled={Boolean(editingUser)}
                    required
                    placeholder="devops_ivan"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">{t.displayName}</label>
                  <input
                    type="text"
                    value={formDisplayName}
                    onChange={(e) => setFormDisplayName(e.target.value)}
                    placeholder={language === 'ru' ? 'Иван Петров' : 'Alex Morgan'}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Role Selection */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">{t.userRole}</label>
                <div className="space-y-2">
                  {(
                    [
                      {
                        id: 'viewer' as UserRole,
                        title: t.roleViewer,
                        desc: t.roleViewerDesc,
                        icon: Eye,
                        accent: 'border-slate-600 bg-slate-800/60'
                      },
                      {
                        id: 'operator' as UserRole,
                        title: t.roleOperator,
                        desc: t.roleOperatorDesc,
                        icon: Terminal,
                        accent: 'border-sky-500/60 bg-sky-500/10'
                      },
                      {
                        id: 'admin' as UserRole,
                        title: t.roleAdmin,
                        desc: t.roleAdminDesc,
                        icon: Shield,
                        accent: 'border-amber-500/60 bg-amber-500/10'
                      }
                    ]
                  ).map((option) => {
                    const Icon = option.icon;
                    const isSelected = formRole === option.id;
                    const isSelfAdminLock =
                      Boolean(editingUser) &&
                      editingUser?.username.toLowerCase() === currentUsername.toLowerCase() &&
                      option.id !== 'admin';

                    return (
                      <button
                        key={option.id}
                        type="button"
                        disabled={isSelfAdminLock}
                        onClick={() => setFormRole(option.id)}
                        className={`w-full text-left p-3 rounded-xl border transition flex items-start gap-3 ${
                          isSelected
                            ? option.accent
                            : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                        } ${isSelfAdminLock ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${isSelected ? 'text-amber-400' : 'text-slate-400'}`} />
                        <div className="flex-1">
                          <div className="font-bold text-slate-100 text-xs">{option.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{option.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Password Field */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  {editingUser ? t.resetPasswordOptional : t.password}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    required={!editingUser}
                    placeholder={language === 'ru' ? 'Минимум 8 символов' : 'Minimum 8 characters'}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Require Password Change Checkbox */}
              <label className="flex items-center gap-2.5 cursor-pointer select-none text-slate-300 pt-1">
                <input
                  type="checkbox"
                  checked={formMustChange}
                  onChange={(e) => setFormMustChange(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-700 text-amber-500 focus:ring-0"
                />
                <span>{t.requirePasswordChange}</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (language === 'ru' ? 'Сохранение...' : 'Saving...') : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
