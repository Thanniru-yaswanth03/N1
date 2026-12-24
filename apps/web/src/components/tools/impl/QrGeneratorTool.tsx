'use client';

import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Button } from '../../ui/Button';
import { useWorkspaceScopedState } from '../../../lib/workspace/instance-state';
import { useIncomingToolHandoff } from '../../../lib/handoff/handoff-store';

export function QrGeneratorTool() {
  const [text, setText] = useWorkspaceScopedState<string>('qr_text', 'https://n1.io');
  const [size, setSize] = useWorkspaceScopedState<number>('qr_size', 320);
  const [fgColor, setFgColor] = useWorkspaceScopedState<string>('qr_fg', '#F0F0F8');
  const [bgColor, setBgColor] = useWorkspaceScopedState<string>('qr_bg', '#111118');
  const [ecc, setEcc] = useWorkspaceScopedState<'L' | 'M' | 'Q' | 'H'>('qr_ecc', 'M');
  const [frameStyle, setFrameStyle] = useWorkspaceScopedState<'none' | 'badge' | 'card' | 'border'>('qr_frame', 'none');
  const [frameText, setFrameText] = useWorkspaceScopedState<string>('qr_frame_text', 'SCAN ME');
  const [qrUrl, setQrUrl] = useState('');
  const [svgString, setSvgString] = useState('');
  const [copiedType, setCopiedType] = useState<'svg' | 'url' | 'png' | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useIncomingToolHandoff('qr-code-generator', handoff => {
    if (handoff.textPayload !== undefined) {
      setText(handoff.textPayload.slice(0, 2048));
    }
  });

  const COLOR_PRESETS = [
    { name: 'Dark Theme', fg: '#F0F0F8', bg: '#111118' },
    { name: 'Pure White', fg: '#111118', bg: '#FFFFFF' },
    { name: 'N1 Purple', fg: '#C084FC', bg: '#0F091E' },
    { name: 'Cyber Cyan', fg: '#22D3EE', bg: '#061318' },
    { name: 'Emerald', fg: '#34D399', bg: '#061611' },
    { name: 'Amber Gold', fg: '#FBBF24', bg: '#191204' },
  ];

  const PAYLOAD_TEMPLATES = [
    { label: 'URL', example: 'https://n1.io/drop' },
    { label: 'Wi-Fi', example: 'WIFI:S:MyNetwork;T:WPA;P:SecretPassword;;' },
    { label: 'Email', example: 'mailto:contact@n1.io?subject=Inquiry' },
    { label: 'Plain Text', example: 'Welcome to N1 anonymous drop platform.' },
  ];

  useEffect(() => {
    if (!text.trim()) {
      setQrUrl('');
      setSvgString('');
      setRenderError(null);
      return;
    }

    setRenderError(null);

    QRCode.toDataURL(text, {
      errorCorrectionLevel: ecc,
      margin: frameStyle === 'border' ? 3 : 2,
      width: size,
      color: {
        dark: fgColor,
        light: bgColor,
      },
    })
      .then(url => {
        setQrUrl(url);
      })
      .catch(err => {
        setRenderError(err?.message || 'Failed to render QR Code. Payload may be too large for chosen error correction.');
      });

    QRCode.toString(text, {
      type: 'svg',
      errorCorrectionLevel: ecc,
      margin: frameStyle === 'border' ? 3 : 2,
      color: {
        dark: fgColor,
        light: bgColor,
      },
    })
      .then(svg => {
        setSvgString(svg);
      })
      .catch(() => {});
  }, [text, size, fgColor, bgColor, ecc, frameStyle]);

  const handleDownloadPng = () => {
    if (!qrUrl) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `n1_qr_${size}px_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadSvg = () => {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `n1_qr_vector_${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopySvg = async () => {
    if (!svgString) return;
    try {
      await navigator.clipboard.writeText(svgString);
      setCopiedType('svg');
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      // Clipboard write fallback
    }
  };

  const handleCopyUrl = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType('url');
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-7 space-y-6">
        <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Payload & Content
            </label>
            <div className="flex gap-2">
              {PAYLOAD_TEMPLATES.map(tpl => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setText(tpl.example)}
                  className="px-2 py-0.5 text-[11px] rounded bg-n1-surface-raised hover:bg-n1-accent-soft hover:text-n1-accent-text border border-n1-border-subtle text-n1-text-muted transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Enter URL, Wi-Fi credentials, contact card, or plain text..."
              rows={4}
              maxLength={2048}
              className="w-full p-3.5 rounded-xl border border-n1-border bg-n1-surface-raised text-base sm:text-sm text-n1-text-primary placeholder-n1-text-muted focus:outline-none focus:border-n1-accent font-mono transition-all"
            />
            {text && (
              <button
                type="button"
                onClick={() => setText('')}
                className="absolute top-2 right-2 p-1 text-xs text-n1-text-muted hover:text-n1-text-primary rounded bg-n1-surface"
                title="Clear input"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex justify-between text-xs text-n1-text-muted">
            <span>{text.length} / 2048 characters</span>
            {text.startsWith('http://') || text.startsWith('https://') ? (
              <span className="text-n1-tools flex items-center gap-1">✓ Valid URL structure</span>
            ) : text.startsWith('WIFI:') ? (
              <span className="text-n1-warning-text">Wi-Fi configuration code</span>
            ) : (
              <span>Plain text payload</span>
            )}
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-n1-border-subtle bg-n1-surface space-y-5 shadow-sm">
          <label className="block text-xs font-bold uppercase tracking-wider text-n1-text-secondary">
            Presentation Frame & Labels
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'none', label: 'Clean / None', desc: 'Raw QR code' },
              { id: 'badge', label: 'Top Badge', desc: 'Scan Me banner' },
              { id: 'card', label: 'Card Frame', desc: 'Elevated border' },
              { id: 'border', label: 'Minimalist', desc: 'Clean outline' },
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFrameStyle(f.id as 'none' | 'badge' | 'card' | 'border')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  frameStyle === f.id
                    ? 'border-n1-accent bg-n1-accent-soft text-n1-text-primary ring-1 ring-n1-accent'
                    : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary hover:border-n1-border'
                }`}
              >
                <div className="text-xs font-semibold">{f.label}</div>
                <div className="text-[11px] text-n1-text-muted mt-0.5">{f.desc}</div>
              </button>
            ))}
          </div>

          {frameStyle === 'badge' && (
            <div className="pt-2">
              <label className="block text-xs font-semibold text-n1-text-muted mb-1">
                Badge Header Text
              </label>
              <input
                type="text"
                value={frameText}
                onChange={e => setFrameText(e.target.value)}
                maxLength={30}
                className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-base sm:text-xs text-n1-text-primary focus:outline-none focus:border-n1-accent"
              />
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
              Color Customization
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map(preset => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setFgColor(preset.fg);
                    setBgColor(preset.bg);
                  }}
                  className="w-6 h-6 rounded-full border border-n1-border shadow-sm transition-transform hover:scale-110 focus-ring shrink-0"
                  style={{ background: `linear-gradient(135deg, ${preset.fg} 50%, ${preset.bg} 50%)` }}
                  title={preset.name}
                  aria-label={`Color preset: ${preset.name}`}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] flex items-center justify-between">
              <div>
                <span className="block text-xs font-semibold text-[var(--color-text-primary)]">Foreground Color</span>
                <span className="text-[11px] font-mono text-[var(--color-text-muted)] uppercase">{fgColor}</span>
              </div>
              <input
                type="color"
                value={fgColor}
                onChange={e => setFgColor(e.target.value)}
                className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
              />
            </div>

            <div className="p-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] flex items-center justify-between">
              <div>
                <span className="block text-xs font-semibold text-[var(--color-text-primary)]">Background Color</span>
                <span className="text-[11px] font-mono text-[var(--color-text-muted)] uppercase">{bgColor}</span>
              </div>
              <input
                type="color"
                value={bgColor}
                onChange={e => setBgColor(e.target.value)}
                className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
              />
            </div>
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] space-y-4 shadow-sm">
          <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">
            Resolution & Error Correction
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5 font-semibold text-[var(--color-text-muted)]">
                <span>Output Resolution</span>
                <span className="font-mono text-n1-accent-text">{size} × {size} px</span>
              </div>
              <div className="flex gap-2">
                {[160, 256, 320, 512, 1024].map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSize(s)}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                      size === s
                        ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                        : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5 font-semibold text-n1-text-muted">
                <span>Error Correction</span>
                <span className="text-[11px] text-n1-text-muted">
                  {ecc === 'L' ? '~7% recovery' : ecc === 'M' ? '~15% recovery' : ecc === 'Q' ? '~25% recovery' : '~30% high'}
                </span>
              </div>
              <div className="flex gap-2">
                {(['L', 'M', 'Q', 'H'] as const).map(lvl => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEcc(lvl)}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                      ecc === lvl
                        ? 'border-n1-accent bg-n1-accent-soft text-n1-accent-text'
                        : 'border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 sticky top-24 space-y-6">
        <div className="p-6 rounded-2xl border border-n1-border-subtle bg-n1-surface shadow-lg flex flex-col items-center justify-center">
          <div className="w-full flex items-center justify-between mb-4 pb-3 border-b border-n1-border-subtle">
            <span className="text-xs font-bold uppercase tracking-wider text-n1-text-muted">Live Preview</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-n1-accent-soft text-n1-accent-text font-mono border border-n1-accent-border">
              {size}px · {ecc} Level
            </span>
          </div>

          {renderError && (
            <div className="w-full p-4 mb-4 rounded-xl bg-n1-error-soft border border-n1-error-border text-n1-error-text text-xs">
              <div className="font-bold mb-1">QR Generation Error</div>
              <div>{renderError}</div>
            </div>
          )}

          {qrUrl ? (
            <div className="flex flex-col items-center my-2">
              {frameStyle === 'badge' && (
                <div
                  className="px-4 py-1 mb-2 rounded-full text-xs font-black tracking-wider uppercase shadow-sm"
                  style={{ backgroundColor: fgColor, color: bgColor }}
                >
                  {frameText || 'SCAN ME'}
                </div>
              )}

              <div
                className={`p-3 rounded-2xl transition-all ${
                  frameStyle === 'card'
                    ? 'border-2 border-n1-accent-border shadow-xl'
                    : frameStyle === 'border'
                    ? 'border border-n1-border'
                    : ''
                }`}
                style={{ backgroundColor: bgColor }}
              >
                <img
                  src={qrUrl}
                  alt="Generated QR Code Preview"
                  className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-xl select-none"
                />
              </div>

              {frameStyle === 'card' && (
                <span className="text-[11px] text-n1-text-muted mt-2 font-mono">
                  Scan with any camera
                </span>
              )}
            </div>
          ) : (
            <div className="w-64 h-64 rounded-2xl border-2 border-dashed border-n1-border-subtle flex flex-col items-center justify-center p-6 text-center text-n1-text-muted">
              <svg className="w-10 h-10 mb-2 text-n1-text-muted opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-xs font-semibold text-n1-text-secondary">Awaiting Payload</span>
              <span className="text-[11px] mt-1">Enter a URL or text to generate your QR code</span>
            </div>
          )}

          <div className="w-full mt-6 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" size="md" onClick={handleDownloadPng} disabled={!qrUrl} className="w-full justify-center">
                PNG Image
              </Button>
              <Button variant="secondary" size="md" onClick={handleDownloadSvg} disabled={!svgString} className="w-full justify-center">
                SVG Vector
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" size="sm" onClick={handleCopySvg} disabled={!svgString} className="w-full justify-center text-xs">
                {copiedType === 'svg' ? '✓ Copied SVG!' : 'Copy SVG Code'}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleCopyUrl} disabled={!text} className="w-full justify-center text-xs">
                {copiedType === 'url' ? '✓ Copied URL!' : 'Copy Payload'}
              </Button>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-n1-border-subtle bg-n1-surface-raised text-xs text-n1-text-muted space-y-1">
          <div className="font-semibold text-n1-text-primary">100% Client-Side Generation</div>
          <p className="text-[11px] leading-relaxed">
            Your QR code payload is rendered entirely in your browser canvas. No URLs, Wi-Fi credentials, or text are ever transmitted to any external server.
          </p>
        </div>
      </div>
    </div>
  );
}
