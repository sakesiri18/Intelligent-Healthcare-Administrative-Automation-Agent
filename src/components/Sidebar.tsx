import {
  CalendarClock,
  FileText,
  LayoutDashboard,
  Receipt,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { NavSection, StaffProfile } from '../types';
import { Avatar } from './Avatar';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  pendingReviewCount: number;
  staffProfiles: StaffProfile[];
  activeStaff: StaffProfile;
  onSelectStaff: (staffId: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; Icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'patients', label: 'Patients', Icon: Users },
  { id: 'appointments', label: 'Appointments', Icon: CalendarClock },
  { id: 'billing', label: 'Insurance & Billing', Icon: Receipt },
  { id: 'documents', label: 'Documents', Icon: FileText },
  { id: 'supervision', label: 'Review & Audit', Icon: ShieldCheck },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  pendingReviewCount,
  staffProfiles,
  activeStaff,
  onSelectStaff,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[252px]">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 shrink-0">
        <span className="font-display text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap">
          MediAdmin AI
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectSection(id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                isActive
                  ? 'bg-teal-50 text-teal-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </span>
              {id === 'supervision' && pendingReviewCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-amber-700 font-semibold shrink-0">
                  {pendingReviewCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="text-[11px] font-medium text-slate-500">Active staff role</div>
        <div className="flex items-center gap-2.5">
          <Avatar src={activeStaff.avatarUrl} name={activeStaff.name} size="md" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{activeStaff.name}</div>
            <div className="text-xs text-slate-500 truncate">{activeStaff.title}</div>
          </div>
        </div>
        <label className="sr-only" htmlFor="staff-role-switcher">
          Switch active staff role
        </label>
        <select
          id="staff-role-switcher"
          value={activeStaff.id}
          onChange={(e) => onSelectStaff(e.target.value)}
          className="w-full h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
        >
          {staffProfiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name} — {profile.role === 'supervisor' ? 'Supervisor' : profile.role === 'coordinator' ? 'Coordinator' : 'Billing'}
            </option>
          ))}
        </select>
        <div className="text-[11px] text-slate-500 leading-snug">
          {activeStaff.canApproveOutbound
            ? 'Can approve outbound reminders, records, and billing responses.'
            : 'Can draft and triage items; final release requires Supervisor sign-off.'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
