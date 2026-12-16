'use client';

import React, { createContext, useContext, useId, useRef } from 'react';
import { cn } from '../../lib/utils';

interface TabsContextValue {
  activeTab: string;
  setActiveTab: (val: string) => void;
  baseId: string;
  variant: 'segmented' | 'underline';
}

const TabsContext = createContext<TabsContextValue | undefined>(undefined);

export interface TabsProps {
  value: string;
  onValueChange: (val: string) => void;
  variant?: 'segmented' | 'underline';
  children: React.ReactNode;
  className?: string;
}

export function Tabs({
  value,
  onValueChange,
  variant = 'segmented',
  children,
  className,
}: TabsProps) {
  const baseId = useId();

  return (
    <TabsContext.Provider value={{ activeTab: value, setActiveTab: onValueChange, baseId, variant }}>
      <div className={cn('w-full flex flex-col', className)}>{children}</div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function TabsList({ className, children, onKeyDown, ...props }: TabsListProps) {
  const context = useContext(TabsContext);
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (!listRef.current || !context) return;
    const tabs = Array.from(listRef.current.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'));
    if (tabs.length === 0) return;

    const currentIdx = tabs.findIndex(tab => tab === document.activeElement);
    let nextIdx = -1;

    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;

    const nextTab = tabs[nextIdx];
    if (nextIdx >= 0 && nextTab) {
      e.preventDefault();
      nextTab.focus();
      const val = nextTab.getAttribute('data-tab-value');
      if (val) context.setActiveTab(val);
    }
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      onKeyDown={handleKeyDown}
      className={cn(
        context?.variant === 'underline'
          ? 'flex flex-wrap max-w-full items-center gap-1 border-b border-n1-border select-none'
          : 'inline-flex flex-wrap max-w-full items-center gap-1 p-1 bg-n1-surface-recessed border border-n1-border rounded-lg select-none',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  icon?: React.ReactNode;
}

export function TabsTrigger({ value, icon, className, children, ...props }: TabsTriggerProps) {
  const context = useContext(TabsContext);
  if (!context) throw new Error('TabsTrigger must be used inside Tabs');

  const { activeTab, setActiveTab, baseId, variant } = context;
  const isSelected = activeTab === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  return (
    <button
      type="button"
      role="tab"
      id={tabId}
      data-tab-value={value}
      aria-selected={isSelected}
      aria-controls={panelId}
      tabIndex={isSelected ? 0 : -1}
      onClick={() => setActiveTab(value)}
      className={cn(
        'inline-flex items-center gap-2 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-ring cursor-pointer',
        variant === 'underline'
          ? cn(
              'border-b-2 -mb-px rounded-t-md',
              isSelected
                ? 'border-n1-accent text-n1-accent-text bg-n1-accent-soft'
                : 'border-transparent text-n1-text-secondary hover:text-n1-text-primary'
            )
          : cn(
              'rounded-md',
              isSelected
                ? 'bg-n1-accent text-n1-accent-fg shadow-sm'
                : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
            ),
        className
      )}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
}

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export function TabsContent({ value, className, children, ...props }: TabsContentProps) {
  const context = useContext(TabsContext);
  if (!context) throw new Error('TabsContent must be used inside Tabs');

  const { activeTab, baseId } = context;
  const isSelected = activeTab === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  if (!isSelected) return null;

  return (
    <div
      role="tabpanel"
      id={panelId}
      aria-labelledby={tabId}
      tabIndex={0}
      className={cn('mt-4 focus-visible:outline-none animate-fade-in', className)}
      {...props}
    >
      {children}
    </div>
  );
}
