import React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

export function Layout() {
  return (
    <div className="liquid-canvas flex h-dvh w-full max-w-full overflow-hidden text-slate-50 font-sans selection:bg-emerald-500/25">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header />
        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 lg:px-8 lg:py-6 custom-scrollbar">
          <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
