import React from 'react';
import Link from 'next/link';
import { Card, Badge } from '../../components/ui';
import { PrivacyCenterWorkbench } from '../../components/privacy/PrivacyCenterWorkbench';

export const metadata = {
  title: 'Privacy Center & Offline Controls | N1',
  description:
    'Live browser storage audit, offline PWA packs, opt-in session recovery controls, and accurate local vs ephemeral network privacy disclosures on N1.',
};

export default function PrivacyCenterPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 text-n1-text-primary">
      {/* Header */}
      <div className="space-y-3 text-center sm:text-left">
        <div className="inline-flex items-center gap-2 flex-wrap justify-center sm:justify-start">
          <Badge variant="primary" dot>
            Privacy Center &amp; Offline Controls
          </Badge>
          <span className="text-xs text-n1-text-muted">Zero Accounts · Local-First Processing</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight font-brand">
          Privacy Center &amp; Data Architecture
        </h1>
        <p className="text-sm sm:text-base text-n1-text-secondary leading-relaxed max-w-3xl">
          Inspect live browser storage usage, download optional offline worker packs, manage opt-in session recovery, and verify exactly which N1 capabilities stay 100% inside your browser versus connecting to ephemeral servers.
        </p>
      </div>

      {/* Live Interactive Privacy Center */}
      <PrivacyCenterWorkbench />

      {/* Technical Architecture & Retention Policy */}
      <div className="space-y-6 pt-4 border-t border-n1-border">
        <h2 className="text-xl font-bold tracking-tight text-n1-text-primary">
          Technical Transparency &amp; Retention Policy
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card variant="raised" className="p-5 space-y-3">
            <h3 className="text-base font-bold flex items-center gap-2">
              <span className="text-n1-accent-text">1.</span> Zero User Accounts
            </h3>
            <p className="text-xs sm:text-sm text-n1-text-secondary leading-relaxed">
              N1 requires no registration, email, username, phone number, or external identity provider to create Drops, join Study Boards, enter Quably Duels, or run local Studios and Tools.
            </p>
          </Card>

          <Card variant="raised" className="p-5 space-y-3">
            <h3 className="text-base font-bold flex items-center gap-2">
              <span className="text-n1-accent-text">2.</span> Data Processed, Encryption &amp; Hashing
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-n1-text-secondary leading-relaxed">
              <li>
                <strong className="text-n1-text-primary">Browser-Local Tools &amp; Studios:</strong> All 32 tools and local modules across the 6 studios process inputs inside your browser. File Studio supports client-side <code className="font-mono text-xs">AES-256-GCM</code> encryption (<code className="font-mono text-xs">PBKDF2-HMAC-SHA-256</code>, 600,000 iterations). Local OCR fetches WASM and language packs once online, then recognizes locally when cached. Developer Studio&rsquo;s API Studio is network-dependent and sends requests directly to URLs you enter.
              </li>
              <li>
                <strong className="text-n1-text-primary">Drop Server Storage:</strong> Drop transfers travel over HTTPS and are stored temporarily on N1 servers (15 minutes to 7 days), unencrypted at rest unless you encrypt files beforehand (e.g., via File Studio). View limits enforce single-opening session semantics; expiry, burn-after-reading, or deletion unlinks disk files and clears text payloads while minimal status and moderation records may remain.
              </li>
              <li>
                <strong className="text-n1-text-primary">Passphrases &amp; Recent Drops:</strong> Optional Drop passphrases are hashed server-side using 12-round salted <code className="font-mono text-xs">bcryptjs</code> with scoped HMAC tokens. Browser &ldquo;Recent Drops&rdquo; stores codes and owner deletion tokens in plain <code className="font-mono text-xs">localStorage</code> on your device only.
              </li>
              <li>
                <strong className="text-n1-text-primary">Real-Time Rooms &amp; Voice Chat:</strong> Study Board and Quably Duel state lives temporarily on N1 servers/memory until expiration. Optional Study Board Live Voice (max 5 participants) uses peer-to-peer WebRTC audio that travels directly between connected browsers—never recorded, transcribed, or stored—and never routes audio through the Node.js server. Because connections are peer-to-peer, participants who join the same voice room may see each other&rsquo;s network IP address.
              </li>
            </ul>
          </Card>

          <Card variant="raised" className="p-5 space-y-3">
            <h3 className="text-base font-bold flex items-center gap-2">
              <span className="text-n1-accent-text">3.</span> Security &amp; Operational Logging
            </h3>
            <p className="text-xs sm:text-sm text-n1-text-secondary leading-relaxed">
              N1 maintains volatile IP sliding-window rate limits, SHA-256 IP-hash blocklists, moderation report metadata, and admin audit trails to mitigate abuse and DDoS without tracking user profiles or embedding third-party analytics pixels.
            </p>
          </Card>

          <Card variant="raised" className="p-5 space-y-3">
            <h3 className="text-base font-bold flex items-center gap-2">
              <span className="text-n1-accent-text">4.</span> Shared Links &amp; Shared Devices
            </h3>
            <p className="text-xs sm:text-sm text-n1-text-secondary leading-relaxed">
              Temporary links do not make transfers anonymous at the network level, and anyone with an active 6-character code (and password if set) can open the link until expiry or its view limit. On a shared computer, clear Recent Drops, Workspace snapshots, and Clipboard data above before closing the browser, since owner deletion tokens in <code className="font-mono text-xs">localStorage</code> are not encrypted.
            </p>
          </Card>
        </div>
      </div>

      <div className="pt-6 border-t border-n1-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-n1-text-muted">
        <div>N1 Privacy Center · Local-First · Ephemeral Network Transport</div>
        <div className="flex items-center gap-4">
          <Link href="/terms" className="hover:text-n1-text-primary transition-colors">
            Terms of Service
          </Link>
          <Link href="/tools" className="hover:text-n1-text-primary transition-colors">
            All Tools
          </Link>
          <Link href="/drop" className="text-n1-accent-text font-semibold hover:underline">
            Create a Drop →
          </Link>
        </div>
      </div>
    </div>
  );
}
