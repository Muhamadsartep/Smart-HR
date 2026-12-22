import React from 'react';
import { Outlet } from 'react-router-dom';

/**
 * Completely isolated mobile-first shell for the DRIVER role (/driver).
 * Never renders MainLayout, HR Header, or staff BottomNav.
 */
export default function DriverLayout() {
  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] w-full bg-[#F8FAFC] dark:bg-[#0B0D12] text-[#0F172A] dark:text-slate-100 flex flex-col font-sans"
    >
      <main className="flex-1 flex flex-col w-full min-h-0">
        <Outlet />
      </main>
    </div>
  );
}
