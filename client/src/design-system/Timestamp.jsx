import { useMemo } from 'react';

const IST_TIME_ZONE = 'Asia/Kolkata';

function validDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatFullTimestamp(value) {
  const date = validDate(value);
  if (!date) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date).replace(' at ', ', ');
}

export function formatMessageTime(value) {
  const date = validDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatRelativeTimestamp(value) {
  const date = validDate(value);
  if (!date) return 'Time unavailable';
  const now = new Date();
  const istNow = new Date(now.toLocaleString('en-US', { timeZone: IST_TIME_ZONE }));
  const istDate = new Date(date.toLocaleString('en-US', { timeZone: IST_TIME_ZONE }));
  const nowDay = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate());
  const dateDay = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate());
  const dayDiff = Math.round((nowDay - dateDay) / 86400000);
  if (dayDiff === 0) {
    const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    return `${Math.floor(minutes / 60)}h ago`;
  }
  if (dayDiff === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function formatDaySeparator(value) {
  const date = validDate(value);
  if (!date) return 'Time unavailable';
  const now = new Date();
  const istNow = new Date(now.toLocaleString('en-US', { timeZone: IST_TIME_ZONE }));
  const istDate = new Date(date.toLocaleString('en-US', { timeZone: IST_TIME_ZONE }));
  const nowDay = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate());
  const dateDay = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate());
  const dayDiff = Math.round((nowDay - dateDay) / 86400000);
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export default function Timestamp({ value, mode = 'message', className }) {
  const date = useMemo(() => validDate(value), [value]);
  const label = mode === 'relative'
    ? formatRelativeTimestamp(date)
    : mode === 'day'
      ? formatDaySeparator(date)
      : formatMessageTime(date);
  return (
    <time className={className} dateTime={date?.toISOString()} title={formatFullTimestamp(date)}>
      {label}
    </time>
  );
}
