import {
  Activity,
  ArrowLeftRight,
  Bell,
  Box,
  Boxes,
  Cloud,
  CloudUpload,
  Container,
  Copy,
  Cpu,
  Database,
  DatabaseBackup,
  DoorOpen,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe,
  Inbox,
  KeyRound,
  MessageSquare,
  Monitor,
  Network,
  Radio,
  Scale,
  ScrollText,
  Send,
  Server,
  Shield,
  Smartphone,
  Terminal,
  Zap,
} from 'lucide-react';

const ICONS: Record<string, any> = {
  Activity,
  ArrowLeftRight,
  Bell,
  Box,
  Boxes,
  Cloud,
  CloudUpload,
  Container,
  Copy,
  Cpu,
  Database,
  DatabaseBackup,
  DoorOpen,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe,
  Inbox,
  KeyRound,
  MessageSquare,
  Monitor,
  Network,
  Radio,
  Scale,
  ScrollText,
  Send,
  Server,
  Shield,
  Smartphone,
  Terminal,
  Zap,
};

export const COMPONENT_ICON_NAMES = Object.keys(ICONS);

export function ComponentIcon({ name, className = 'w-4 h-4' }: { name?: string; className?: string }) {
  const Icon = (name && ICONS[name]) || Box;
  return <Icon className={className} />;
}

export const CATEGORY_STYLES: Record<string, { tile: string; border: string; text: string; badge: string }> = {
  client: { tile: 'bg-indigo-100 text-indigo-700', border: 'border-indigo-300', text: 'text-indigo-700', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  networking: { tile: 'bg-sky-100 text-sky-700', border: 'border-sky-300', text: 'text-sky-700', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  application: { tile: 'bg-blue-100 text-blue-700', border: 'border-blue-300', text: 'text-blue-700', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  database: { tile: 'bg-emerald-100 text-emerald-700', border: 'border-emerald-300', text: 'text-emerald-700', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  messaging: { tile: 'bg-amber-100 text-amber-700', border: 'border-amber-300', text: 'text-amber-700', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  storage: { tile: 'bg-violet-100 text-violet-700', border: 'border-violet-300', text: 'text-violet-700', badge: 'bg-violet-50 text-violet-700 border-violet-200' },
  monitoring: { tile: 'bg-rose-100 text-rose-700', border: 'border-rose-300', text: 'text-rose-700', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  infrastructure: { tile: 'bg-slate-200 text-slate-700', border: 'border-slate-300', text: 'text-slate-700', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export function categoryStyle(category: string) {
  return CATEGORY_STYLES[category] ?? { tile: 'bg-slate-100 text-slate-700', border: 'border-slate-300', text: 'text-slate-700', badge: 'bg-slate-100 text-slate-700 border-slate-200' };
}
