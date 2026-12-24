import React from 'react';
import Link from 'next/link';
import { Card, Badge, Button } from '../../components/ui';
import { TOOLS } from '../../lib/tools-data';
import { BOARD_TEMPLATES, DUEL_CATEGORIES } from '@n1/shared';

export const metadata = {
  title: 'Help & Documentation | N1 Platform',
  description:
    'Guide to N1 Drop, Study Board, Quably Duel, and browser-local tools & studios. No accounts required; clear local vs server storage boundaries.',
};

export default function HelpPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10 animate-fade-in text-n1-text-primary">
      {/* Header */}
      <div className="space-y-4 text-center sm:text-left">
        <div className="inline-flex items-center gap-2">
          <Badge variant="primary" dot pulse>
            Help &amp; Knowledge Base
          </Badge>
          <span className="text-xs text-n1-text-muted">Updated: 2026 Edition</span>
        </div>
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight font-brand">
          Platform Documentation
        </h1>
        <p className="text-base sm:text-lg text-n1-text-secondary leading-relaxed max-w-3xl">
          Everything you need to know about using N1 for temporary file sharing, collaborative study
          whiteboards, live 1v1 quiz duels, and browser-local tools &amp; studios.
        </p>
      </div>

      {/* Four Pillars Quick Jump */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <a
          href="#pillar-drop"
          className="p-3.5 rounded-2xl border border-n1-border bg-n1-surface-raised hover:border-n1-purple/50 transition-all text-center group"
        >
          <div className="text-2xl mb-1 group-hover:scale-110 transition-transform">📦</div>
          <div className="text-xs font-bold text-n1-text-primary">N1 Drop</div>
          <div className="text-[10px] text-n1-text-muted">Files &amp; Text</div>
        </a>
        <a
          href="#pillar-board"
          className="p-3.5 rounded-2xl border border-n1-border bg-n1-surface-raised hover:border-cyan-500/50 transition-all text-center group"
        >
          <div className="text-2xl mb-1 group-hover:scale-110 transition-transform">🎨</div>
          <div className="text-xs font-bold text-n1-text-primary">Study Board</div>
          <div className="text-[10px] text-n1-text-muted">Live Canvas</div>
        </a>
        <a
          href="#pillar-duel"
          className="p-3.5 rounded-2xl border border-n1-border bg-n1-surface-raised hover:border-rose-500/50 transition-all text-center group"
        >
          <div className="text-2xl mb-1 group-hover:scale-110 transition-transform">⚡</div>
          <div className="text-xs font-bold text-n1-text-primary">Quably Duel</div>
          <div className="text-[10px] text-n1-text-muted">1v1 Battles</div>
        </a>
        <a
          href="#pillar-tools"
          className="p-3.5 rounded-2xl border border-n1-border bg-n1-surface-raised hover:border-amber-500/50 transition-all text-center group"
        >
          <div className="text-2xl mb-1 group-hover:scale-110 transition-transform">🛠️</div>
          <div className="text-xs font-bold text-n1-text-primary">All tools</div>
          <div className="text-[10px] text-n1-text-muted">{TOOLS.length} Utilities</div>
        </a>
      </div>

      <div className="space-y-8">
        {/* Pillar 1: N1 Drop */}
        <section id="pillar-drop">
          <Card variant="raised" className="p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-n1-accent-soft text-n1-accent-text flex items-center justify-center text-lg font-bold">
                📦
              </div>
              <div>
                <h2 className="text-xl font-bold text-n1-text-primary">1. N1 Drop — Ephemeral File &amp; Text Sharing</h2>
                <p className="text-xs text-n1-text-secondary">Server-mediated temporary sharing</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-n1-text-secondary leading-relaxed pt-2 border-t border-n1-border-subtle">
              <p>
                N1 Drop transfers files and text over HTTPS to temporary N1 server storage without user accounts. Content is not client-side encrypted unless you encrypt files beforehand in File Studio.
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong className="text-n1-text-primary">Payload Capacities:</strong> Up to 10 files per drop (50 MB per file, 200 MB total aggregate size), or up to 10,000 characters of text.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Expiry timers:</strong> Configure links to expire in 15 minutes, 1 hour, 6 hours, 24 hours, or 7 days. Once expired, disk files unlink and text clears cleanly (minimal operational status or moderation metadata may remain).
                </li>
                <li>
                  <strong className="text-n1-text-primary">Salted bcryptjs Passphrase Protection:</strong> Optionally lock drops with a password verified via 12-round salted bcryptjs hashes and scoped HMAC tokens.
                </li>
                <li>
                  <strong className="text-n1-text-primary">View Limits &amp; Burn-After-Reading:</strong> Max view limits count once per opening or successful unlock (not failed passphrases or metadata lookups); Burn-After-Reading purges content immediately after the first opening or download.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Owner Deletion Token:</strong> Save your deletion token to unlink files and clear text payloads ahead of schedule at any time.
                </li>
              </ul>
              <div className="pt-2">
                <Link href="/drop">
                  <Button variant="primary" size="sm">Create a Drop →</Button>
                </Link>
              </div>
            </div>
          </Card>
        </section>

        {/* Pillar 2: Study Board */}
        <section id="pillar-board">
          <Card variant="raised" className="p-6 sm:p-8 space-y-4 border-cyan-500/30">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-n1-surface-raised border border-n1-border text-n1-accent-text flex items-center justify-center text-lg font-bold">
                🎨
              </div>
              <div>
                <h2 className="text-xl font-bold text-n1-text-primary">2. Study Board — Collaborative Whiteboard</h2>
                <p className="text-xs text-n1-text-secondary">Real-time anonymous visual canvas</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-n1-text-secondary leading-relaxed pt-2 border-t border-n1-border-subtle">
              <p>
                Study Board provides an instant visual canvas for group revision, notes, and diagrams. No account needed.
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong className="text-n1-text-primary">Drawing tools:</strong> Pen, highlighter, shapes (rectangle, rounded rectangle, circle, diamond, cylinder, triangle, star), arrows, text, and sticky notes.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Starter templates ({BOARD_TEMPLATES.length}):</strong>{' '}
                  {BOARD_TEMPLATES.map(t => t.name).join(', ')}.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Host walkthrough:</strong> Open <em>Share</em> to invite people with the regular link, code, or QR. Open <em>People</em> to view participants, lock or unlock editing, turn on <em>Follow my view</em>, lower raised hands, promote or remove people, or recover host access with your private key. Boards expire automatically after your chosen duration (1 hour to 7 days).
                </li>
                <li>
                  <strong className="text-n1-text-primary">Live Voice Chat (up to 5 people):</strong> Click <em>Join Voice</em> in the board header for optional audio-only peer-to-peer WebRTC voice. Both hosts and listen-only participants count toward the 5-person voice limit (Study Board itself has no 5-person cap). Microphones always start muted, never activate automatically on board join, and cannot be remotely unmuted by hosts. Use <em>Listen only</em> when you have no mic, or toggle <em>Push-to-talk</em> (<kbd className="font-mono text-xs px-1 py-0.5 rounded bg-n1-surface-recessed border border-n1-border">Alt+V</kbd> on desktop or <em>Hold to speak</em> on mobile).
                </li>
                <li>
                  <strong className="text-n1-text-primary">Export options:</strong> Download as PNG, SVG, or JSON, or send a snapshot to Image Studio, PDF Studio, or Drop.
                </li>
              </ul>
              <div className="pt-2">
                <Link href="/board">
                  <Button variant="primary" size="sm">Start or join a study board →</Button>
                </Link>
              </div>
            </div>
          </Card>
        </section>

        {/* Pillar 3: Quably Duel */}
        <section id="pillar-duel">
          <Card variant="raised" className="p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center text-lg font-bold">
                ⚡
              </div>
              <div>
                <h2 className="text-xl font-bold text-n1-text-primary">3. Quably Duel — 1v1 Skill Arena</h2>
                <p className="text-xs text-n1-text-secondary">Synchronized multiplayer speed quizzes</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-n1-text-secondary leading-relaxed pt-2 border-t border-n1-border-subtle">
              <p>
                Quably Duel pairs two peers in a fast-paced 60-second synchronized technical competition.
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong className="text-n1-text-primary">{DUEL_CATEGORIES.length} Categories:</strong>{' '}
                  {DUEL_CATEGORIES.map(c => c.name).join(', ')}.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Synchronized Clock:</strong> Both rivals answer simultaneous questions with an authoritative server clock.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Real-Time Scoring:</strong> Earn points based on answer accuracy and response velocity. Instant rematches are supported.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Two Match Modes:</strong> Queue up for random peer matchmaking or generate a custom room code to challenge a friend directly.
                </li>
              </ul>
              <div className="pt-2">
                <Link href="/duel">
                  <Button variant="primary" size="sm">Enter Duel Arena →</Button>
                </Link>
              </div>
            </div>
          </Card>
        </section>

        {/* Pillar 4: Developer Toolbox */}
        <section id="pillar-tools">
          <Card variant="raised" className="p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center text-lg font-bold">
                🛠️
              </div>
              <div>
                <h2 className="text-xl font-bold text-n1-text-primary">4. Toolbox &amp; Studios — {TOOLS.length} Browser-Local Utilities</h2>
                <p className="text-xs text-n1-text-secondary">Runs locally in your browser (except API Studio requests &amp; first-time OCR packs)</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-n1-text-secondary leading-relaxed pt-2 border-t border-n1-border-subtle">
              <p>
                The N1 Toolbox provides {TOOLS.length} essential developer and mathematical utilities running completely inside your browser runtime.
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong className="text-n1-text-primary">Developer Utilities:</strong> JSON Formatter/Validator, JWT Decoder, Regex Tester, UUID Generator, Hash Generator (SHA-256, MD5), Base64 Encoder/Decoder, URL Encoder, Unix Timestamp Converter.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Text &amp; Calculators:</strong> Markdown Previewer, Word/Char Counter, Diff Checker, Case Converter, GST, EMI, Percentage, Discount, and Age calculators.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Dedicated Studios &amp; Flow (6 Studios + Flow):</strong> Image Studio, PDF Studio, Developer Studio (local SQLite WASM + optional network API Studio), File Studio (client-side AES-256-GCM encryption), Local OCR Studio (fetches WASM/language packs once online, then recognizes locally when cached), Audio &amp; Video Studio (browser codec support varies), and N1 Flow.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Global Command Center Shortcut:</strong> Press <kbd className="font-mono text-xs px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border">Ctrl+K</kbd> on Windows/Linux or <kbd className="font-mono text-xs px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border">Cmd+K (⌘K)</kbd> on macOS anywhere in N1.
                </li>
                <li>
                  <strong className="text-n1-text-primary">Local Processing Scope:</strong> Tools and local studio features run in browser Workers, Canvas, and Web Crypto without uploading inputs to N1 servers. API Studio sends requests only to URLs you explicitly enter, and Drop transfers files through temporary N1 server storage.
                </li>
              </ul>
              <div className="pt-2">
                <Link href="/tools">
                  <Button variant="secondary" size="sm">Browse {TOOLS.length} Tools →</Button>
                </Link>
              </div>
            </div>
          </Card>
        </section>

        {/* Frequently Asked Questions */}
        <Card variant="raised" className="p-6 sm:p-8 space-y-4">
          <h2 className="text-xl font-bold text-n1-text-primary">Frequently Asked Questions</h2>
          <div className="space-y-4 divide-y divide-n1-border-subtle text-sm text-n1-text-secondary">
            <div className="pt-3 first:pt-0 space-y-1">
              <h3 className="font-semibold text-n1-text-primary">Do I need to create an account?</h3>
              <p>No. N1 requires no accounts, sign-ups, or third-party analytics/ad tracking pixels. Basic rate-limiting and abuse-prevention controls apply on server-mediated routes (Drop, Board, Duel, Pair).</p>
            </div>
            <div className="pt-3 space-y-1">
              <h3 className="font-semibold text-n1-text-primary">Can anyone access my Drop?</h3>
              <p>Only people who have the 6-character access code or direct link can view the Drop. If you enabled passphrase protection, they also need the passphrase.</p>
            </div>
            <div className="pt-3 space-y-1">
              <h3 className="font-semibold text-n1-text-primary">Can expired content or deleted Drops be recovered?</h3>
              <p>No. Once expired, burned, or deleted, disk files unlink and text payloads clear so content cannot be restored (minimal status metadata or moderation records may remain).</p>
            </div>
            <div className="pt-3 space-y-1">
              <h3 className="font-semibold text-n1-text-primary">How does Session Recovery work?</h3>
              <p>Workspace tab layouts persist locally by default; unsaved non-secret inputs and IndexedDB file refs require explicit opt-in in Privacy Center. Interrupted jobs are flagged rather than auto-resumed for remote actions. Recovery snapshots exclude passwords, tokens, and clipboard items (Recent Drops history is stored separately in your browser).</p>
            </div>
            <div className="pt-3 space-y-1">
              <h3 className="font-semibold text-n1-text-primary">How do I access recent drops on my device?</h3>
              <p>Click &quot;Recent Drops&quot; in the navigation bar. Your browser keeps an unencrypted client-side list of Drop codes and owner deletion tokens in localStorage so you can recall or delete Drops you created. On a shared or public computer, clear Recent Drops and browser storage in Privacy Center before leaving.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
