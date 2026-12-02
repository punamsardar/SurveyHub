// import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
// import { BarChart3, ClipboardList, LayoutDashboard, LogOut, Plus, Menu } from 'lucide-react';
// import { useState } from 'react';
// import { useAuth } from '../context/AuthContext';

// export default function AppLayout() {
//   const { user, logout } = useAuth();
//   const navigate = useNavigate();
//   const [open, setOpen] = useState(false);
//   const admin = user?.role === 'admin';

//   function signOut() {
//     logout();
//     navigate('/login');
//   }

//   const links = admin
//     ? [
//         { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
//         { to: '/admin/surveys', label: 'My Surveys', icon: ClipboardList },
//         { to: '/admin/surveys/new', label: 'Create Survey', icon: Plus }
//       ]
//     : [
//         { to: '/surveys', label: 'Available Surveys', icon: ClipboardList },
//         { to: '/surveys', label: 'Responses', icon: BarChart3 }
//       ];

//   return (
//     <div className="min-h-screen bg-slate-50">
//       <aside className={`fixed inset-y-0 left-0 z-30 w-64 border-r border-slate-200 bg-white transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
//         <div className="flex h-16 items-center border-b border-slate-200 px-6">
//           <Link to="/" className="text-lg font-bold text-slate-900">Survey<span className="text-brand-600">Hub</span></Link>
//         </div>
//         <nav className="space-y-1 p-4">
//           {links.map(({ to, label, icon: Icon }, index) => (
//             <NavLink key={`${to}-${index}`} to={to} end={to === '/admin'} onClick={() => setOpen(false)}
//               className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
//               <Icon size={18} /> {label}
//             </NavLink>
//           ))}
//         </nav>
//         <div className="absolute bottom-0 left-0 right-0 border-t border-slate-200 p-4">
//           <div className="mb-3 px-2 text-sm">
//             <p className="font-semibold text-slate-900">{user?.name}</p>
//             <p className="text-xs capitalize text-slate-500">{user?.role}</p>
//           </div>
//           <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"><LogOut size={18} /> Sign out</button>
//         </div>
//       </aside>
//       {open && <button aria-label="Close menu" className="fixed inset-0 z-20 bg-slate-900/20 lg:hidden" onClick={() => setOpen(false)} />}
//       <div className="lg:pl-64">
//         <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 lg:px-8">
//           <button className="rounded-md p-2 text-slate-600 lg:hidden" onClick={() => setOpen(true)}><Menu size={20} /></button>
//           <div className="ml-auto text-sm text-slate-500">Feedback & Survey Platform</div>
//         </header>
//         <main className="mx-auto max-w-7xl p-4 lg:p-8"><Outlet /></main>
//       </div>
//     </div>
//   );
// }


import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Plus,
  Menu,
  X,
  Sparkles,
  LayoutTemplate,
  Moon,
  Sun,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import NotificationCenter from '../components/NotificationCenter';

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(
    () => window.localStorage.getItem('surveyhub-theme') === 'dark'
  );
  const admin = user?.role === 'admin';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('surveyhub-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  function signOut() {
    logout();
    navigate('/login');
  }

  const links = admin
    ? [
        { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/admin/surveys', label: 'My Surveys', icon: ClipboardList },
        { to: '/admin/surveys/new', label: 'Create Survey', icon: Plus },
        { to: '/admin/templates', label: 'Templates', icon: LayoutTemplate },
      ]
    : [
        { to: '/surveys', label: 'Available Surveys', icon: ClipboardList },
      ];

  // UI-only helper for avatar initials
  const initials = (user?.name || 'U')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50/80">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-slate-200/80 bg-white shadow-xl shadow-slate-200/40 transition-transform duration-300 ease-out lg:translate-x-0 lg:shadow-none ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-5">
          <Link
            to="/"
            onClick={() => setOpen(false)}
            className="group flex items-center gap-2.5"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-600/25 transition-transform duration-200 group-hover:scale-105">
              <ClipboardCheck size={18} />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              Survey<span className="text-brand-600">Hub</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3.5 py-5">
          <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            {admin ? 'Admin Workspace' : 'Respondent Menu'}
          </p>
          <nav className="space-y-1">
            {links.map(({ to, label, icon: Icon }, index) => (
              <NavLink
                key={`${to}-${index}`}
                to={to}
                end={to === '/admin'}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-600/15'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      size={18}
                      className={`transition-transform duration-150 group-hover:scale-105 ${
                        isActive
                          ? 'text-brand-600'
                          : 'text-slate-400 group-hover:text-slate-700'
                      }`}
                    />
                    <span className="flex-1">{label}</span>
                    {isActive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* User Profile & Sign Out */}
        <div className="border-t border-slate-200/80 p-3.5">
          <div className="mb-2.5 flex items-center gap-3 rounded-xl bg-slate-50/90 p-2.5 ring-1 ring-slate-200/60">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-600/10 text-xs font-bold text-brand-700">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">
                {user?.name}
              </p>
              <p className="truncate text-xs capitalize text-slate-500">
                {user?.role}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-all duration-150 hover:bg-red-50 hover:text-red-600 active:scale-[0.98]"
          >
            <LogOut
              size={17}
              className="text-slate-400 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:text-red-500"
            />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-20 bg-slate-900/30 backdrop-blur-sm transition-opacity lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Main Content Shell */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md lg:px-8">
          <button
            type="button"
            aria-label="Open menu"
            className="rounded-xl p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>

          <div className="ml-auto flex items-center gap-2">
            <NotificationCenter role={user?.role} />
            <button
              type="button"
              onClick={() => setDarkMode((value) => !value)}
              className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="hidden items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-600 sm:inline-flex">
              <Sparkles size={13} className="text-brand-600" />
              <span>Feedback &amp; Survey Platform</span>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}