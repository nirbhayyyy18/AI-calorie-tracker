'use client';

import React from 'react';

interface CalorieRingProps {
  value: number;
  target: number;
  label: string;
  sublabel?: string;
  colorClass?: string;
  size?: number;
}

export function CalorieRing({
  value,
  target,
  label,
  sublabel,
  colorClass = 'stroke-brand-600',
  size = 160,
}: CalorieRingProps) {
  const stroke = 13;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = target > 0 ? Math.min(1, Math.max(0, value / target)) : 0;
  const offset = circumference - pct * circumference;

  return (
    <div className="relative flex flex-col items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-slate-100"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${colorClass} transition-all duration-500`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-bold tracking-tight text-slate-900">
          {Math.round(value).toLocaleString()}
        </span>
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {sublabel ? (
          <span className="mt-0.5 text-[11px] font-semibold text-brand-700">{sublabel}</span>
        ) : null}
      </div>
    </div>
  );
}
