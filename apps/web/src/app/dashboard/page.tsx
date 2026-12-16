import React from 'react';
import { DashboardShell } from '../../components/dashboard/DashboardShell';

export const metadata = {
  title: 'Personal Dashboard | N1',
  description:
    'Customize local tool collections, favorites, open workspace tabs, recent activity, and browser preferences cleanly without accounts.',
};

export default function DashboardPage() {
  return <DashboardShell />;
}
