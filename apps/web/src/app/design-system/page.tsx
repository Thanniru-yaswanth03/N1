'use client';

import React, { useState } from 'react';
import {
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  CodeBlock,
  Countdown,
  DropdownMenu,
  EmptyState,
  ErrorState,
  FileCard,
  Input,
  LoadingOverlay,
  Modal,
  ProgressBar,
  RadioGroup,
  ResponsiveTable,
  Select,
  Sheet,
  Skeleton,
  Slider,
  Spinner,
  StatusIndicator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
  WorkspacePanel,
  type TableColumn,
} from '../../components/ui';
import { BrandLogo, BrandMark } from '../../components/brand/BrandLogo';
import {
  EmptyVaultGraphic,
  PillarMotif,
  SignalFaultGraphic,
} from '../../components/brand/Graphics';
import { useTheme, type Theme } from '../../components/theme-provider';
import { useToast } from '../../hooks/use-toast';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../../lib/motion';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { setHeavyWorkload } from '../../lib/graphics/workload-coordinator';
import { N1SpatialCore } from '../../components/spatial/N1SpatialCore';
import { GraphicsSettingsControl } from '../../components/spatial/GraphicsSettingsControl';
import dynamic from 'next/dynamic';
import { SceneFallback } from '../../components/spatial/SceneFallback';

const LazyProcessingDiagnosticsPanel = dynamic(
  () =>
    import('../../components/processing/ProcessingDiagnosticsPanel').then(
      m => m.ProcessingDiagnosticsPanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="p-6 rounded-xl border border-n1-border bg-n1-surface text-xs font-mono text-n1-text-muted">
        Loading Processing Engine Diagnostics...
      </div>
    ),
  }
);
import {
  AnimatedPillIndicator,
  InteractiveSurface,
  MotionReveal,
} from '../../components/motion/MotionPrimitives';

interface TokenRow {
  token: string;
  role: string;
  cssVar: string;
  sample: string;
}

const TOKEN_MATRIX: TokenRow[] = [
  { token: 'bg-n1-bg', role: 'Canvas / App Shell Base', cssVar: '--n1-bg', sample: 'Obsidian #08090D / Paper #F6F7FB' },
  { token: 'bg-n1-surface', role: 'Primary Elevated Surface', cssVar: '--n1-surface', sample: 'Graphite #11131B / Alabaster #FFFFFF' },
  { token: 'bg-n1-surface-raised', role: 'Controls & Cards Surface', cssVar: '--n1-surface-raised', sample: 'Slate #171A24 / Mineral #EEF1F8' },
  { token: 'bg-n1-surface-recessed', role: 'Code & Dropzone Wells', cssVar: '--n1-surface-recessed', sample: 'Deep #0A0C12 / Chalk #E7EAF2' },
  { token: 'text-n1-text-primary', role: 'Primary Ink (WCAG AAA)', cssVar: '--n1-text-primary', sample: 'Crisp #F2F4FA / Charcoal #0E111B' },
  { token: 'text-n1-text-secondary', role: 'Secondary Body Ink (AA)', cssVar: '--n1-text-secondary', sample: 'Cool #A8B0C6 / Ink #424A63' },
  { token: 'bg-n1-accent', role: 'Core Interactive Accent', cssVar: '--n1-accent', sample: 'Electric Iris #7C5CFF / Deep #5B3DF5' },
  { token: 'text-n1-drop', role: 'Drop Pillar Signal', cssVar: '--n1-pillar-drop', sample: 'Cobalt Iris #818CF8 / #4338CA' },
  { token: 'text-n1-board', role: 'Board Pillar Signal', cssVar: '--n1-pillar-board', sample: 'Cyan Mineral #22D3EE / #0E7490' },
  { token: 'text-n1-duel', role: 'Duel Pillar Signal', cssVar: '--n1-pillar-duel', sample: 'Rose Coral #FB7185 / #BE123C' },
  { token: 'text-n1-tools', role: 'Tools Pillar Signal', cssVar: '--n1-pillar-tools', sample: 'Emerald #34D399 / #047857' },
];

const SURFACE_SWATCHES = [
  { name: 'App Canvas', varName: '--n1-bg', label: '--n1-bg' },
  { name: 'Surface', varName: '--n1-surface', label: '--n1-surface' },
  { name: 'Raised', varName: '--n1-surface-raised', label: '--n1-surface-raised' },
  { name: 'Recessed', varName: '--n1-surface-recessed', label: '--n1-surface-recessed' },
  { name: 'Overlay', varName: '--n1-surface-overlay', label: '--n1-surface-overlay' },
  { name: 'Border', varName: '--n1-border', label: '--n1-border' },
];

const SEMANTIC_SWATCHES = [
  { name: 'Primary Accent', bgVar: '--n1-accent', softVar: '--n1-accent-soft', textVar: '--n1-accent-text' },
  { name: 'Editorial Gold', bgVar: '--n1-gold', softVar: '--n1-gold-soft', textVar: '--n1-gold-text' },
  { name: 'Success', bgVar: '--n1-success', softVar: '--n1-success-soft', textVar: '--n1-success-text' },
  { name: 'Warning', bgVar: '--n1-warning', softVar: '--n1-warning-soft', textVar: '--n1-warning-text' },
  { name: 'Error / Destructive', bgVar: '--n1-error', softVar: '--n1-error-soft', textVar: '--n1-error-text' },
  { name: 'Info Signal', bgVar: '--n1-info', softVar: '--n1-info-soft', textVar: '--n1-info-text' },
];

const SAMPLE_TOKEN_CODE = `{
  "theme": "precision-obsidian | warm-mineral-paper",
  "fonts": {
    "display": "Space Grotesk (Local Variable WOFF2)",
    "sans": "Plus Jakarta Sans (Local Variable WOFF2)",
    "mono": "JetBrains Mono (Local Variable WOFF2)"
  },
  "touchTargetMin": "44px",
  "zIndexScale": { "base": 0, "sticky": 20, "header": 45, "modal": 60, "toast": 75 }
}`;

export default function DesignSystemPage() {
  const { theme, resolvedTheme, setTheme, prefersReducedMotion } = useTheme();
  const { toast } = useToast();
  const { effectiveLevel, heavyWorkloadActive } = useGraphicsQuality();

  // Interactive Component Gallery State
  const [sectionTab, setSectionTab] = useState('components');
  const [underlineTab, setUnderlineTab] = useState('overview');
  const [emailInput, setEmailInput] = useState('');
  const [notesInput, setNotesInput] = useState('Ephemeral session payload ready.');
  const [expiryOption, setExpiryOption] = useState('1h');
  const [showErrorState, setShowErrorState] = useState(false);
  const [autoDestroy, setAutoDestroy] = useState(true);
  const [stripExif, setStripExif] = useState(true);
  const [qualityTier, setQualityTier] = useState('balanced');
  const [progressValue, setProgressValue] = useState(72);
  const [modalOpen, setModalOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetSide, setSheetSide] = useState<'bottom' | 'right'>('bottom');
  const [motionPulse, setMotionPulse] = useState(false);
  const [sharedPillIdx, setSharedPillIdx] = useState<'drop' | 'board' | 'duel' | 'tools'>('drop');

  const tokenColumns: TableColumn<TokenRow>[] = [
    {
      key: 'token',
      header: 'Tailwind / Token',
      render: row => <code className="font-mono text-xs text-n1-accent-text">{row.token}</code>,
    },
    {
      key: 'cssVar',
      header: 'CSS Custom Property',
      render: row => (
        <span className="inline-flex items-center gap-2 font-mono text-xs">
          <span
            className="w-3.5 h-3.5 rounded-sm border border-n1-border shrink-0"
            style={{ backgroundColor: `var(${row.cssVar})` }}
          />
          <span>{row.cssVar}</span>
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Semantic Purpose',
      render: row => <span className="text-n1-text-secondary">{row.role}</span>,
    },
    {
      key: 'sample',
      header: 'Calibrated Pairing (Dark / Light)',
      render: row => <span className="font-mono text-[11px] text-n1-text-muted">{row.sample}</span>,
    },
  ];

  const themeOptions: Array<{ value: Theme; label: string }> = [
    { value: 'dark', label: 'Dark · Obsidian' },
    { value: 'light', label: 'Light · Mineral Paper' },
    { value: 'system', label: 'System Auto' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10 overflow-x-hidden">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Design System', active: true }]} />

      {/* ── Architectural Hero & Live Theme Control ── */}
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center border-b border-n1-border pb-8">
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary" dot pulse>
              N1 2.0 Visual Architecture
            </Badge>
            <Badge variant="outline">WCAG AA Contrast</Badge>
            <Badge variant="tools">Zero External Fonts</Badge>
          </div>

          <h1 className="type-display font-bold text-n1-text-primary">
            Calibrated tokens, local typography, and shared UI primitives.
          </h1>

          <p className="type-body text-n1-text-secondary max-w-2xl">
            Every surface, control, canvas grid, and interactive component in N1 reads from this single semantic token contract. Dark and Light themes are crafted separately rather than color-inverted.
          </p>

          {/* Live Theme Mode Switcher */}
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <span className="type-meta text-n1-text-muted mr-1">Active Theme Mode:</span>
            {themeOptions.map(opt => {
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTheme(opt.value)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-n1-accent text-n1-accent-fg border-n1-accent shadow-n1-sm'
                      : 'bg-n1-surface-raised border-n1-border text-n1-text-secondary hover:text-n1-text-primary'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <StatusIndicator
              status={prefersReducedMotion ? 'warning' : 'online'}
              label={
                prefersReducedMotion
                  ? `resolved: ${resolvedTheme} · reduced-motion`
                  : `resolved: ${resolvedTheme}`
              }
              compact
            />
          </div>
        </div>

        <div className="lg:col-span-5">
          <N1SpatialCore compact />
        </div>
      </header>

      {/* ── Quick Navigation Tabs ── */}
      <Tabs value={sectionTab} onValueChange={setSectionTab} variant="segmented">
        <TabsList aria-label="Design System Sections" className="w-full sm:w-auto flex-wrap">
          <TabsTrigger value="components">Interactive Gallery</TabsTrigger>
          <TabsTrigger value="brand">Brand &amp; Vector System</TabsTrigger>
          <TabsTrigger value="tokens">Semantic Tokens &amp; Typography</TabsTrigger>
          <TabsTrigger value="motion">Motion &amp; Feedback</TabsTrigger>
          <TabsTrigger value="spatial">Spatial &amp; 3D Quality</TabsTrigger>
        </TabsList>

        {/* ── TAB 1: Interactive Component Gallery ── */}
        <TabsContent value="components" className="space-y-8 pt-6">
          {/* Buttons & Badges */}
          <WorkspacePanel
            title="Actions, Badges & Inline Triggers"
            subtitle="Every primary control honors a minimum >= 40–44px interactive target on touch screens."
            actions={
              <DropdownMenu
                ariaLabel="Sample Workspace Actions"
                triggerLabel="Actions ▾"
                items={[
                  {
                    id: 'toast-info',
                    label: 'Fire Info Toast',
                    onSelect: () => toast({ title: 'Synced Local Token', description: 'Dark/Light variables applied.', variant: 'info' }),
                  },
                  {
                    id: 'toast-success',
                    label: 'Fire Success Toast',
                    onSelect: () => toast({ title: 'Action Complete', description: 'Processed locally.', variant: 'success' }),
                  },
                  {
                    id: 'open-modal',
                    label: 'Open Focus-Trapped Modal',
                    onSelect: () => setModalOpen(true),
                  },
                ]}
              />
            }
          >
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary">Primary Action</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="subtle">Subtle Accent</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="gold">Host Gold</Button>
                <Button variant="danger">Destructive</Button>
                <Button variant="primary" isLoading>
                  Processing
                </Button>
              </div>

              <div className="pt-4 border-t border-n1-border-subtle flex flex-wrap items-center gap-2">
                <Badge variant="primary" dot pulse>
                  Core Accent
                </Badge>
                <Badge variant="drop">N1 Drop</Badge>
                <Badge variant="board">Study Board</Badge>
                <Badge variant="duel">Quably Duel</Badge>
                <Badge variant="tools">Tools Studio</Badge>
                <Badge variant="gold">👑 Host Authority</Badge>
                <Badge variant="success">Verified</Badge>
                <Badge variant="warning">Expiring</Badge>
                <Badge variant="error">Alert</Badge>
                <Badge variant="info">Syncing</Badge>
                <Badge variant="muted">Anonymous</Badge>
              </div>
            </div>
          </WorkspacePanel>

          {/* Form & Control Primitives */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <WorkspacePanel
              title="Form Controls & Validation States"
              subtitle="Accessible labels, hints, native color-scheme support, and live validation."
            >
              <div className="space-y-4">
                <Input
                  label="Access Alias or Passphrase Hint"
                  placeholder="Enter anonymous callsign..."
                  value={emailInput}
                  onChange={e => setEmailInput(e.target.value)}
                  error={showErrorState ? 'Passphrase cannot match reserved admin keywords.' : undefined}
                  hint={showErrorState ? undefined : 'Processed locally inside browser memory.'}
                />

                <Select
                  label="Ephemeral TTL Preset"
                  value={expiryOption}
                  onChange={e => setExpiryOption(e.target.value)}
                  options={[
                    { value: '15m', label: '15 Minutes (Burn Quick)' },
                    { value: '1h', label: '1 Hour (Recommended)' },
                    { value: '24h', label: '24 Hours' },
                    { value: '7d', label: '7 Days Max' },
                  ]}
                />

                <Textarea
                  label="Encrypted Payload Preview"
                  value={notesInput}
                  onChange={e => setNotesInput(e.target.value)}
                  rows={3}
                  maxLength={240}
                  showCharCount
                />

                <Checkbox
                  label="Strip sensitive EXIF & GPS telemetry"
                  description="Applies before generating output blobs inside Image Converter."
                  checked={stripExif}
                  onChange={e => setStripExif(e.target.checked)}
                />
              </div>
            </WorkspacePanel>

            <WorkspacePanel
              title="Sliders, Switches, Overlays & Diagnostics"
              subtitle="Touch-friendly toggles, radio quality tiers, keyboard-trapped modals, and sheets."
            >
              <div className="space-y-5">
                <Switch
                  label="Simulate Error Validation State"
                  description="Toggles inline aria-invalid feedback across Inputs."
                  checked={showErrorState}
                  onCheckedChange={setShowErrorState}
                />

                <Switch
                  label="Burn After First Download"
                  description="Immediately unlinks object blobs after recipient reads."
                  checked={autoDestroy}
                  onCheckedChange={setAutoDestroy}
                />

                <Slider
                  label="Encoder Quality / Progress Preview"
                  value={progressValue}
                  onValueChange={setProgressValue}
                  min={10}
                  max={100}
                  unit="%"
                />

                <ProgressBar value={progressValue} showLabel label="Worker Batch Throughput" variant="primary" />

                <RadioGroup
                  label="Adaptive Visual Quality Tier"
                  value={qualityTier}
                  onValueChange={setQualityTier}
                  options={[
                    { value: 'ultra', label: 'Ultra', description: 'Full interactive lighting & shaders on desktop GPUs' },
                    { value: 'balanced', label: 'Balanced (Default)', description: 'Responsive hardware-conscious visual cadence' },
                    { value: 'low', label: 'Low / Power Saver', description: 'Minimal GPU load for Web Worker priority' },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Tooltip content="Press Esc or Tab inside modal to test focus trapping">
                    <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
                      Open Modal Dialog
                    </Button>
                  </Tooltip>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSheetSide('bottom');
                      setSheetOpen(true);
                    }}
                  >
                    Open Bottom Sheet
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSheetSide('right');
                      setSheetOpen(true);
                    }}
                  >
                    Open Right Drawer
                  </Button>
                </div>
              </div>
            </WorkspacePanel>
          </div>

          {/* Underline Tabs, Countdown & FileCard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card variant="raised">
              <CardHeader>
                <CardTitle>Underline Tabs &amp; Telemetry Cards</CardTitle>
                <CardDescription>Keyboard Left/Right arrows navigate tabs with instant focus parity.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Tabs value={underlineTab} onValueChange={setUnderlineTab} variant="underline">
                  <TabsList aria-label="Telemetry Views">
                    <TabsTrigger value="overview">Live File Card</TabsTrigger>
                    <TabsTrigger value="code">Token CodeBlock</TabsTrigger>
                  </TabsList>
                  <TabsContent value="overview" className="pt-4 space-y-4">
                    <FileCard
                      name="IMG_4082_HDR.HEIC"
                      sizeBytes={4821900}
                      mimeType="image/heic"
                      status="ready"
                      onDownload={() =>
                        toast({ title: 'Local Export Ready', description: 'Simulated download trigger.', variant: 'success' })
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle">
                      <span className="text-xs font-medium text-n1-text-secondary">Auto-Destruct Window</span>
                      <Countdown initialSeconds={3600} variant="badge" size="sm" />
                    </div>
                  </TabsContent>
                  <TabsContent value="code" className="pt-4">
                    <CodeBlock code={SAMPLE_TOKEN_CODE} language="json" filename="tokens.n1.json" showLineNumbers />
                  </TabsContent>
                </Tabs>
              </CardContent>
              <CardFooter>
                <StatusIndicator status="online" label="Client Workers Idle" compact />
                <StatusIndicator status="secure" label="Zero External Uploads" compact />
              </CardFooter>
            </Card>

            <div className="space-y-4">
              <EmptyState
                title="Empty Session Queue"
                description="Rendered with custom inline EmptyVaultGraphic SVG automatically adapting to Dark & Light ink."
                actionLabel="Simulate Drop Event"
                onAction={() => toast({ title: 'Session Initialized', description: 'Queue listener armed.', variant: 'info' })}
              />
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 2: Brand & Vector System ── */}
        <TabsContent value="brand" className="space-y-8 pt-6">
          <WorkspacePanel
            title="Primary N1 Monogram & Brand Variants"
            subtitle="Precision optical construction scaling from 16px favicon to 56px hero lockups."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {(['auto', 'dark', 'light', 'monochrome', 'high-contrast'] as const).map(variant => (
                <div
                  key={variant}
                  className={`p-4 rounded-xl border border-n1-border flex flex-col items-center justify-center gap-3 min-h-[120px] ${
                    variant === 'light'
                      ? 'bg-[#FFFFFF] text-[#0E111B]'
                      : variant === 'dark'
                      ? 'bg-[#08090D] text-[#F2F4FA]'
                      : 'bg-n1-surface-raised'
                  }`}
                >
                  <BrandLogo size="md" themeVariant={variant} />
                  <span className="type-meta opacity-80">{variant}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-6 border-t border-n1-border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(['drop', 'board', 'duel', 'tools'] as const).map(pillar => (
                <div
                  key={pillar}
                  className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between gap-3"
                >
                  <BrandLogo size="sm" pillar={pillar} />
                  <PillarMotif pillar={pillar} />
                </div>
              ))}
            </div>

            <div className="mt-6 pt-6 border-t border-n1-border-subtle flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-3">
                <BrandMark size="xs" />
                <BrandMark size="sm" />
                <BrandMark size="md" />
                <BrandMark size="lg" />
                <BrandMark size="xl" />
              </div>
              <div className="flex items-center gap-4">
                <EmptyVaultGraphic />
                <SignalFaultGraphic />
              </div>
            </div>
          </WorkspacePanel>

          <LazyProcessingDiagnosticsPanel />
        </TabsContent>

        {/* ── TAB 3: Semantic Tokens & Local Typography ── */}
        <TabsContent value="tokens" className="space-y-8 pt-6">
          <WorkspacePanel
            title="Bundled Local Variable Typefaces (SIL OFL 1.1)"
            subtitle="Zero Google Fonts network requests. Loaded locally as subsetted WOFF2 assets."
          >
            <div className="space-y-6">
              <div className="space-y-1 border-b border-n1-border-subtle pb-4">
                <span className="type-meta text-n1-text-muted">.type-display · Space Grotesk</span>
                <p className="type-display font-bold text-n1-text-primary">
                  Zero-Account Ephemeral Creative Studio
                </p>
              </div>
              <div className="space-y-1 border-b border-n1-border-subtle pb-4">
                <span className="type-meta text-n1-text-muted">.type-title · Space Grotesk</span>
                <p className="type-title font-bold text-n1-text-primary">
                  Hardware-Conscious Batch Processing Engine
                </p>
              </div>
              <div className="space-y-1 border-b border-n1-border-subtle pb-4">
                <span className="type-meta text-n1-text-muted">.type-body · Plus Jakarta Sans</span>
                <p className="type-body text-n1-text-secondary">
                  Legible technical prose, tool controls, and clean UI density from 320px smartphones up to 3840px displays.
                </p>
              </div>
              <div className="space-y-1">
                <span className="type-meta text-n1-text-muted">.type-stat / .font-mono · JetBrains Mono (tabular-nums)</span>
                <p className="type-stat text-2xl font-bold text-n1-accent-text">
                  4,096 × 2,160 · 90.0 KB WOFF2 · 00:59:58
                </p>
              </div>
            </div>
          </WorkspacePanel>

          {/* Surfaces & Semantic Accents */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <WorkspacePanel title="Surface Elevation Ladder" subtitle="Layered surfaces separate workspace wells from controls.">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {SURFACE_SWATCHES.map(sw => (
                  <div key={sw.name} className="rounded-xl border border-n1-border overflow-hidden">
                    <div className="h-14 border-b border-n1-border-subtle" style={{ backgroundColor: `var(${sw.varName})` }} />
                    <div className="p-2.5 bg-n1-surface">
                      <div className="text-xs font-semibold text-n1-text-primary">{sw.name}</div>
                      <div className="text-[10px] font-mono text-n1-text-muted">{sw.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            </WorkspacePanel>

            <WorkspacePanel title="Semantic Signal Tokens" subtitle="Each signal owns solid, soft container, and readable text tokens.">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SEMANTIC_SWATCHES.map(sw => (
                  <div
                    key={sw.name}
                    className="p-3 rounded-xl border border-n1-border flex items-center justify-between gap-3"
                    style={{ backgroundColor: `var(${sw.softVar})` }}
                  >
                    <span className="text-xs font-bold" style={{ color: `var(${sw.textVar})` }}>
                      {sw.name}
                    </span>
                    <span
                      className="w-6 h-6 rounded-md border border-n1-border shrink-0"
                      style={{ backgroundColor: `var(${sw.bgVar})` }}
                    />
                  </div>
                ))}
              </div>
            </WorkspacePanel>
          </div>

          <ResponsiveTable
            caption="Semantic Design Token Matrix"
            columns={tokenColumns}
            rows={TOKEN_MATRIX}
            rowKey={r => r.cssVar}
          />
        </TabsContent>

        {/* ── TAB 4: Motion & Operational States ── */}
        <TabsContent value="motion" className="space-y-8 pt-6">
          <WorkspacePanel
            title="Motion Scale & Reduced-Motion Foundations"
            subtitle="Shared timing and spring specifications consumed across CSS transitions and Phase 03 scenes."
            actions={
              <Button size="sm" variant="secondary" onClick={() => setMotionPulse(p => !p)}>
                Trigger Transition
              </Button>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="p-4 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle font-mono text-xs space-y-1">
                <div className="text-n1-accent-text font-bold">Durations (ms)</div>
                {Object.entries(MOTION_DURATIONS).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-n1-text-secondary">
                    <span>{k}</span>
                    <span>{v}ms</span>
                  </div>
                ))}
              </div>
              <div className="p-4 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle font-mono text-xs space-y-1">
                <div className="text-n1-board font-bold">Easings</div>
                {Object.entries(MOTION_EASINGS).map(([k, v]) => (
                  <div key={k} className="text-n1-text-secondary truncate" title={v}>
                    <span className="text-n1-text-primary">{k}:</span> {v}
                  </div>
                ))}
              </div>
              <div className="p-4 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle font-mono text-xs space-y-1">
                <div className="text-n1-tools font-bold">Spring Presets</div>
                {Object.entries(MOTION_SPRINGS).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-n1-text-secondary">
                    <span>{k}</span>
                    <span>
                      {v.stiffness}/{v.damping}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-n1-border bg-n1-surface-raised flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-bold text-n1-text-primary">Reduced-Motion Compliance Preview</div>
                <div className="text-xs text-n1-text-secondary">
                  Transform motion honors <code>@media (prefers-reduced-motion: reduce)</code> automatically.
                </div>
              </div>
              <div
                className={`px-4 py-2 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold transition-transform duration-300 ${
                  motionPulse && !prefersReducedMotion ? 'translate-x-4 scale-105' : 'translate-x-0 scale-100'
                }`}
              >
                Calibrated Motion Node
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <InteractiveSurface className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-2">
                <div className="text-xs font-bold text-n1-text-primary">Spring InteractiveSurface</div>
                <p className="text-xs text-n1-text-secondary">
                  Subtle GPU-composited elevation on pointer hover and tap, static under Reduced Motion ({effectiveLevel}).
                </p>
              </InteractiveSurface>

              <div className="p-4 rounded-xl border border-n1-border bg-n1-surface space-y-2">
                <div className="text-xs font-bold text-n1-text-primary">Shared Layout Pill Indicator</div>
                <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-n1-surface-recessed border border-n1-border-subtle">
                  {(['drop', 'board', 'duel', 'tools'] as const).map(pill => (
                    <button
                      key={pill}
                      type="button"
                      onClick={() => setSharedPillIdx(pill)}
                      className="relative px-3 py-1.5 min-h-[34px] text-xs font-semibold capitalize rounded-lg text-n1-text-primary cursor-pointer focus-ring"
                    >
                      {sharedPillIdx === pill && <AnimatedPillIndicator layoutId="ds-shared-pill" />}
                      <span className="relative z-10">{pill}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </WorkspacePanel>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card variant="raised">
              <CardHeader>
                <CardTitle>Loading &amp; Skeleton Primitives</CardTitle>
                <CardDescription>Zero layout shift during local worker hydration.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <LoadingOverlay message="Decoding HEIF color profile..." size="md" />
                <div className="flex items-center gap-3">
                  <Spinner size="sm" />
                  <Skeleton height={16} className="flex-1" />
                </div>
              </CardContent>
            </Card>

            <ErrorState
              title="Graceful Transport Fault"
              message="Demonstrates accessible role='alert' error recovery with SignalFaultGraphic."
              details="E_NETWORK_OFFLINE: Local client workers remain available offline."
              onRetry={() => toast({ title: 'Retry Invoked', description: 'Re-establishing transport channel.', variant: 'warning' })}
            />
          </div>
        </TabsContent>

        {/* ── TAB 5: Adaptive 3D Spatial Core & Quality Engine ── */}
        <TabsContent value="spatial" className="space-y-8 pt-6">
          <GraphicsSettingsControl variant="panel" />

          <WorkspacePanel
            title="Live Worker Coordination & Fallback States"
            subtitle="Simulated computational batch lock demonstrates automatic 3D quality yielding while Image Converter or OCR Workers execute."
            actions={
              <Button
                size="sm"
                variant={heavyWorkloadActive ? 'danger' : 'secondary'}
                onClick={() => setHeavyWorkload('design-system-demo', !heavyWorkloadActive)}
              >
                {heavyWorkloadActive ? 'Release Simulated Worker' : 'Simulate Heavy Worker'}
              </Button>
            }
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-n1-text-primary">SVG &amp; CSS 3D Non-WebGL Fallback</div>
                <div className="h-[260px]">
                  <SceneFallback selectedPillar={sharedPillIdx} effectiveLevel="low" />
                </div>
              </div>
              <div className="space-y-4">
                <MotionReveal>
                  <Card variant="raised" className="p-4 space-y-2">
                    <div className="text-xs font-bold text-n1-text-primary">Developer Integration Contract</div>
                    <p className="text-xs text-n1-text-secondary leading-relaxed">
                      Consume <code>useGraphicsQuality()</code>, <code>useRenderActivity()</code>, and{' '}
                      <code>setHeavyWorkload(id, active)</code> from <code>lib/graphics/workload-coordinator</code> so
                      3D canvases suspend automatically offscreen, in background tabs, and during heavy Worker batches.
                    </p>
                  </Card>
                </MotionReveal>
                <LoadingOverlay message="Streaming lazy SpatialCoreCanvas module..." size="sm" />
              </div>
            </div>
          </WorkspacePanel>

          <LazyProcessingDiagnosticsPanel />
        </TabsContent>
      </Tabs>

      {/* Live Focus-Trapped Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Accessible Keyboard Focus Trap"
        description="Tab and Shift+Tab remain scoped inside this dialog until dismissed via Close or Escape."
        size="md"
      >
        <div className="space-y-4">
          <Input label="Session Alias" placeholder="Type anything and press Tab..." />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                toast({ title: 'Confirmed Modal State', variant: 'success' });
              }}
            >
              Confirm
            </Button>
          </div>
        </div>
      </Modal>

      {/* Live Safe-Area Aware Sheet */}
      <Sheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        side={sheetSide}
        title={sheetSide === 'bottom' ? 'Mobile Bottom Sheet' : 'Inspector Side Drawer'}
        description="Safe-area-inset aware container with Escape dismissal and focus restoration."
      >
        <div className="space-y-4">
          <p className="text-xs text-n1-text-secondary leading-relaxed">
            Drawers and sheets automatically clamp to <code>100dvh</code> so mobile toolbars and virtual keyboards never clip primary actions.
          </p>
          <StatusIndicator status="online" label="Safe Area Insets Active" />
          <div className="pt-2 flex justify-end">
            <Button variant="primary" onClick={() => setSheetOpen(false)}>
              Dismiss Sheet
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
