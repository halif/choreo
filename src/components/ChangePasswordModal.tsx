import React, { useState, useEffect } from 'react';
import { ShieldAlert, ShieldCheck, KeyRound, Eye, EyeOff, Lock, AlertCircle, Check, X } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import { api } from '../services/api';

interface ChangePasswordModalProps {
  isOpen: boolean;
  isForced?: boolean;
  username?: string;
  onClose?: () => void;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  isForced = false,
  username,
  onClose,
  onSuccess
}) => {
  const { t, language } = useTranslation();
  const isDefaultFactoryAdmin = isForced && (!username || username.toLowerCase() === 'admin');
  const [currentPassword, setCurrentPassword] = useState(isDefaultFactoryAdmin ? 'admin' : '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword(isDefaultFactoryAdmin ? 'admin' : '');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
    }
  }, [isOpen, isDefaultFactoryAdmin]);

  if (!isOpen) return null;

  const isMinLength = newPassword.length >= 8;
  const isNotAdmin = newPassword.toLowerCase().trim() !== 'admin';
  const isNotSame = newPassword.length > 0 && newPassword !== currentPassword;
  const isMatching = newPassword.length > 0 && newPassword === confirmPassword;

  const isFormValid = isMinLength && isNotAdmin && isNotSame && isMatching && currentPassword.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError(language === 'ru' ? 'Введите текущий пароль' : 'Please enter current password');
      return;
    }
    if (!isMinLength) {
      setError(t.passwordTooShort);
      return;
    }
    if (!isNotAdmin) {
      setError(t.passwordCannotBeAdmin);
      return;
    }
    if (newPassword === currentPassword) {
      setError(language === 'ru' ? 'Новый пароль должен отличаться от текущего' : 'New password must differ from current password');
      return;
    }
    if (!isMatching) {
      setError(t.passwordMismatch);
      return;
    }

    setIsLoading(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      onSuccess();
    } catch (err: any) {
      setError(err.message || (language === 'ru' ? 'Ошибка при обновлении пароля' : 'Failed to update password'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl shadow-black/80 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top ambient highlight */}
        <div className={`h-1.5 w-full ${isForced ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500 animate-pulse' : 'bg-gradient-to-r from-amber-400 to-amber-600'}`} />

        <div className="p-6 sm:p-7">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 mb-5">
            <div className="flex items-center gap-3.5">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-lg ${
                isForced
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30 shadow-rose-950/40'
                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/30 shadow-amber-950/40'
              }`}>
                {isForced ? <ShieldAlert className="w-6 h-6 animate-pulse" /> : <KeyRound className="w-6 h-6" />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    {isForced ? t.forceChangePasswordTitle : t.changePassword}
                  </h3>
                  {isForced && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 tracking-wide uppercase">
                      {t.mandatoryChangeBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {isForced ? t.forceChangePasswordDesc : (
                    language === 'ru'
                      ? 'Обновите пароль вашей учётной записи Choreo'
                      : 'Update your personal password for Choreo dashboard'
                  )}
                </p>
              </div>
            </div>

            {!isForced && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Current Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {t.currentPassword}
              </label>
              <div className="relative">
                <input
                  type={showCurrentPassword ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={isDefaultFactoryAdmin ? 'admin' : '••••••••'}
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {isDefaultFactoryAdmin && (
                <p className="text-[11px] text-amber-400/90 mt-1 flex items-center gap-1 font-mono">
                  <span>ℹ️</span>
                  <span>
                    {language === 'ru' 
                      ? 'По умолчанию заполнен текущий пароль: "admin"' 
                      : 'Prefilled with default factory password: "admin"'}
                  </span>
                </p>
              )}
            </div>

            {/* New Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {t.newPassword}
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={language === 'ru' ? 'Введите новый пароль (мин. 8 символов)' : 'Enter new password (min. 8 characters)'}
                  required
                  autoFocus={isForced}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {t.confirmNewPassword}
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={language === 'ru' ? 'Повторите новый пароль' : 'Confirm new password'}
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Real-time Password Requirements Checklist */}
            <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-1.5 text-[11px]">
              <div className="text-slate-400 font-medium mb-1 flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>{language === 'ru' ? 'Требования к новому паролю:' : 'New Password Requirements:'}</span>
              </div>
              <div className={`flex items-center gap-2 ${isMinLength ? 'text-emerald-400' : 'text-slate-500'}`}>
                {isMinLength ? <Check className="w-3.5 h-3.5" /> : <span className="w-3.5 h-3.5 rounded-full border border-slate-600 inline-block" />}
                <span>{language === 'ru' ? 'Не менее 8 символов' : 'At least 8 characters'}</span>
              </div>
              <div className={`flex items-center gap-2 ${isNotAdmin ? 'text-emerald-400' : 'text-slate-500'}`}>
                {isNotAdmin ? <Check className="w-3.5 h-3.5" /> : <span className="w-3.5 h-3.5 rounded-full border border-slate-600 inline-block" />}
                <span>{language === 'ru' ? 'Не совпадает со стандартным "admin"' : 'Cannot be the default "admin"'}</span>
              </div>
              <div className={`flex items-center gap-2 ${isMatching ? 'text-emerald-400' : 'text-slate-500'}`}>
                {isMatching ? <Check className="w-3.5 h-3.5" /> : <span className="w-3.5 h-3.5 rounded-full border border-slate-600 inline-block" />}
                <span>{language === 'ru' ? 'Пароли в обоих полях совпадают' : 'Passwords match in both fields'}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3">
              {!isForced && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-xs sm:text-sm font-semibold transition-all disabled:opacity-50"
                >
                  {t.cancelBtn}
                </button>
              )}

              <button
                type="submit"
                disabled={!isFormValid || isLoading}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>{t.savingPasswordBtn}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-slate-950" />
                    <span>{t.savePasswordBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
