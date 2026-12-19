import React from 'react';
import { Play, Plus, Radio, Layers, Sparkles, Globe, LogOut, User, KeyRound } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import { AuthUser } from '../types';

interface HeaderProps {
  currentEnvironment: string;
  onEnvironmentChange: (env: string) => void;
  onTriggerFleetRun: () => void;
  isFleetRunning: boolean;
  onOpenAddNode: () => void;
  onOpenIntegration: () => void;
  isLiveConnected: boolean;
  puppetMasterHost?: string;
  masterHost?: string;
  currentUser?: AuthUser | null;
  canExecuteActions?: boolean;
  onLogout?: () => void;
  onOpenChangePassword?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentEnvironment,
  onEnvironmentChange,
  onTriggerFleetRun,
  isFleetRunning,
  onOpenAddNode,
  onOpenIntegration,
  isLiveConnected,
  puppetMasterHost,
  masterHost,
  currentUser,
  canExecuteActions = true,
  onLogout,
  onOpenChangePassword
}) => {
  const { language, setLanguage, t } = useTranslation();
  const fallbackHost = typeof window !== 'undefined' ? `${window.location.hostname}:8140` : 'puppet:8140';
  const masterHostDisplay = masterHost ? `${masterHost}:8140` : (puppetMasterHost || fallbackHost);

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md sticky top-0 z-30 px-4 sm:px-6 py-3">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        {/* Branding & Puppet Master Status */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/25 text-slate-950 font-black text-xl select-none">
              C
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg tracking-tight text-white">
                  Choreo
                </span>
                <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-400/10 text-amber-400 border border-amber-400/20 tracking-wider">
                  v2.9.0
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block" />
                  master: {masterHostDisplay}
                </span>
                <span className="text-slate-600">|</span>
                <span className="flex items-center gap-1 text-[11px]">
                  <Radio className={`w-3 h-3 ${isLiveConnected ? 'text-emerald-400' : 'text-slate-500'}`} />
                  {isLiveConnected ? (
                    <span className="text-emerald-400 font-mono">{t.liveConnected}</span>
                  ) : (
                    <span className="text-slate-500">{t.liveOffline}</span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Global Controls & Actions */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-between md:justify-end">

          {/* Language Switcher (EN / RU) */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs shadow-inner gap-1">
            <Globe className="w-3.5 h-3.5 text-amber-400 ml-1 mr-0.5 shrink-0" />
            <button
              type="button"
              id="btn-lang-en"
              onClick={() => setLanguage('en')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition cursor-pointer ${
                language === 'en'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Switch to English"
            >
              EN
            </button>
            <button
              type="button"
              id="btn-lang-ru"
              onClick={() => setLanguage('ru')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition cursor-pointer ${
                language === 'ru'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Переключить на русский язык"
            >
              RU
            </button>
          </div>

          {/* Environment Switcher */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={currentEnvironment}
              onChange={(e) => onEnvironmentChange(e.target.value)}
              className="bg-transparent text-xs text-slate-200 font-medium focus:outline-none cursor-pointer pr-1"
            >
              <option value="all" className="bg-slate-900 text-slate-200">{t.allEnvironments}</option>
              <option value="production" className="bg-slate-900 text-slate-200">Production</option>
              <option value="staging" className="bg-slate-900 text-slate-200">Staging</option>
              <option value="development" className="bg-slate-900 text-slate-200">Development</option>
            </select>
          </div>

          {/* Integration / Setup Button (Operators & Admins only) */}
          {canExecuteActions && (
            <button
              id="btn-open-integration"
              onClick={onOpenIntegration}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700/80 text-slate-200 border border-slate-700 transition cursor-pointer"
              title="Puppet Server Webhook Integration"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">{t.webhookSim}</span>
              <span className="sm:hidden">Webhook</span>
            </button>
          )}

          {/* Trigger Fleet Run (Operators & Admins only) */}
          {canExecuteActions && (
            <button
              id="btn-trigger-fleet-run"
              onClick={onTriggerFleetRun}
              disabled={isFleetRunning}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                isFleetRunning
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 cursor-wait'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title="Trigger puppet agent -t across all nodes"
            >
              <Play className={`w-3.5 h-3.5 ${isFleetRunning ? 'animate-spin text-amber-400' : 'text-slate-300'}`} />
              <span>{isFleetRunning ? t.runningFleet : t.fleetRun}</span>
            </button>
          )}

          {/* Enroll Node Button (Operators & Admins only) */}
          {canExecuteActions && (
            <button
              id="btn-add-node"
              onClick={onOpenAddNode}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold shadow-sm transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.enrollNode}</span>
            </button>
          )}

          {/* User Profile, Password Change & Logout */}
          {currentUser && (
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-800">
              <div
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300"
                title={`${t.loggedInAs} ${currentUser.username} (${currentUser.role})`}
              >
                <User className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold">{currentUser.username}</span>
                <span
                  className={`text-[10px] uppercase px-1.5 py-0.5 rounded font-bold tracking-wider ${
                    currentUser.role === 'admin'
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      : currentUser.role === 'operator'
                      ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {currentUser.role}
                </span>
                {currentUser.mustChangePassword && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse ml-0.5" title={t.forceChangePasswordTitle} />
                )}
              </div>

              {onOpenChangePassword && (
                <button
                  type="button"
                  id="btn-change-password"
                  onClick={onOpenChangePassword}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition cursor-pointer"
                  title={t.changePassword}
                >
                  <KeyRound className="w-4 h-4" />
                </button>
              )}

              {onLogout && (
                <button
                  type="button"
                  id="btn-logout"
                  onClick={onLogout}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                  title={t.logout}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
