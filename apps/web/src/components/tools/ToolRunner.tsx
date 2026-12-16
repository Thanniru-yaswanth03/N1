'use client';

import React, { Component } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '../ui/Button';
import { resolveToolSlug } from '../../lib/tools/registry';

function ToolLoadingState({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[380px] sm:min-h-[420px] p-8 rounded-2xl border border-n1-border bg-n1-surface space-y-4 animate-pulse"
    >
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-n1-surface-raised border border-n1-border-subtle" />
        <div className="space-y-1.5 flex-1 max-w-xs">
          <div className="h-3.5 rounded bg-n1-surface-raised w-48" />
          <div className="h-2.5 rounded bg-n1-surface-recessed w-32" />
        </div>
      </div>
      <p className="text-xs font-mono text-n1-text-muted">{label}</p>
    </div>
  );
}

interface BoundaryProps {
  slug: string;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryCount: number;
}

class ToolChunkErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', retryCount: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Failed to load tool workspace bundle.',
    };
  }

  override componentDidUpdate(prevProps: BoundaryProps) {
    if (prevProps.slug !== this.props.slug && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleRetry = () => {
    this.setState(prev => ({
      hasError: false,
      errorMessage: '',
      retryCount: prev.retryCount + 1,
    }));
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="p-6 sm:p-8 rounded-2xl border border-n1-error-border bg-n1-error-soft text-center space-y-4"
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-n1-error-text">
              Unable to load tool module
            </h2>
            <p className="text-xs text-n1-text-secondary font-mono">
              {this.state.errorMessage}
            </p>
          </div>
          <Button type="button" variant="primary" size="sm" onClick={this.handleRetry}>
            Retry Loading Tool
          </Button>
        </div>
      );
    }

    return <React.Fragment key={`${this.props.slug}_${this.state.retryCount}`}>{this.props.children}</React.Fragment>;
  }
}

// Per-tool statically analyzable Next.js dynamic chunks (isolates heavy deps cleanly)
const LazyJsonFormatterTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.JsonFormatterTool), {
  loading: () => <ToolLoadingState label="Loading JSON Formatter..." />,
});
const LazyBase64Tool = dynamic(() => import('./impl/DeveloperTools').then(m => m.Base64Tool), {
  loading: () => <ToolLoadingState label="Loading Base64 Codec..." />,
});
const LazyUrlEncoderTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.UrlEncoderTool), {
  loading: () => <ToolLoadingState label="Loading URL Encoder..." />,
});
const LazyUuidGeneratorTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.UuidGeneratorTool), {
  loading: () => <ToolLoadingState label="Loading UUID Generator..." />,
});
const LazyJwtDecoderTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.JwtDecoderTool), {
  loading: () => <ToolLoadingState label="Loading JWT Decoder..." />,
});
const LazyRegexTesterTool = dynamic(() => import('./impl/RegexTesterTool').then(m => m.RegexTesterTool), {
  loading: () => <ToolLoadingState label="Loading Regex Worker Engine..." />,
});
const LazyHashGeneratorTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.HashGeneratorTool), {
  loading: () => <ToolLoadingState label="Loading Hash Generator..." />,
});
const LazyTimestampConverterTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.TimestampConverterTool), {
  loading: () => <ToolLoadingState label="Loading Timestamp Converter..." />,
});
const LazySqlFormatterTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.SqlFormatterTool), {
  loading: () => <ToolLoadingState label="Loading SQL Formatter..." />,
});
const LazyCronParserTool = dynamic(() => import('./impl/CronParserTool').then(m => m.CronParserTool), {
  loading: () => <ToolLoadingState label="Loading Cron Schedule Parser..." />,
});
const LazyHttpStatusTool = dynamic(() => import('./impl/DeveloperTools').then(m => m.HttpStatusTool), {
  loading: () => <ToolLoadingState label="Loading HTTP Status Reference..." />,
});

const LazyWordCounterTool = dynamic(() => import('./impl/TextTools').then(m => m.WordCounterTool), {
  loading: () => <ToolLoadingState label="Loading Word Counter..." />,
});
const LazyCharacterCounterTool = dynamic(() => import('./impl/TextTools').then(m => m.CharacterCounterTool), {
  loading: () => <ToolLoadingState label="Loading Character Analyzer..." />,
});
const LazyCaseConverterTool = dynamic(() => import('./impl/TextTools').then(m => m.CaseConverterTool), {
  loading: () => <ToolLoadingState label="Loading Case Converter..." />,
});
const LazyDuplicateLinesTool = dynamic(() => import('./impl/TextTools').then(m => m.DuplicateLinesTool), {
  loading: () => <ToolLoadingState label="Loading Duplicate Line Remover..." />,
});
const LazyTextCleanerTool = dynamic(() => import('./impl/TextTools').then(m => m.TextCleanerTool), {
  loading: () => <ToolLoadingState label="Loading Text Cleaner..." />,
});
const LazyTextDiffTool = dynamic(() => import('./impl/TextTools').then(m => m.TextDiffTool), {
  loading: () => <ToolLoadingState label="Loading Text Diff Comparator..." />,
});
const LazyMarkdownFormatterTool = dynamic(() => import('./impl/MarkdownFormatterTool').then(m => m.MarkdownFormatterTool), {
  loading: () => <ToolLoadingState label="Loading Sanitized Markdown Preview..." />,
});
const LazySlugGeneratorTool = dynamic(() => import('./impl/TextTools').then(m => m.SlugGeneratorTool), {
  loading: () => <ToolLoadingState label="Loading Slug Generator..." />,
});

const LazyGstCalculatorTool = dynamic(() => import('./impl/CalculatorTools').then(m => m.GstCalculatorTool), {
  loading: () => <ToolLoadingState label="Loading GST Calculator..." />,
});
const LazyEmiCalculatorTool = dynamic(() => import('./impl/CalculatorTools').then(m => m.EmiCalculatorTool), {
  loading: () => <ToolLoadingState label="Loading EMI Calculator..." />,
});
const LazyPercentageCalculatorTool = dynamic(() => import('./impl/CalculatorTools').then(m => m.PercentageCalculatorTool), {
  loading: () => <ToolLoadingState label="Loading Percentage Calculator..." />,
});
const LazyDiscountCalculatorTool = dynamic(() => import('./impl/CalculatorTools').then(m => m.DiscountCalculatorTool), {
  loading: () => <ToolLoadingState label="Loading Discount Calculator..." />,
});
const LazyAgeCalculatorTool = dynamic(() => import('./impl/CalculatorTools').then(m => m.AgeCalculatorTool), {
  loading: () => <ToolLoadingState label="Loading Age Calculator..." />,
});

const LazyImageConverterTool = dynamic(
  () => import('./impl/ImageConverterTool').then(m => m.ImageConverterTool),
  {
    ssr: false,
    loading: () => <ToolLoadingState label="Loading Universal Image Converter workspace..." />,
  }
);
const LazyJpgToPdfTool = dynamic(() => import('./impl/JpgToPdfTool').then(m => m.JpgToPdfTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading PDF Document Builder..." />,
});
const LazyImageCompressorTool = dynamic(() => import('./impl/ImagePdfTools').then(m => m.ImageCompressorTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading Image Compressor..." />,
});
const LazyImageResizerTool = dynamic(() => import('./impl/ImagePdfTools').then(m => m.ImageResizerTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading Image Resizer..." />,
});
const LazyJpgToPngTool = dynamic(() => import('./impl/ImagePdfTools').then(m => m.JpgToPngTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading JPG to PNG Converter..." />,
});
const LazyQrGeneratorTool = dynamic(() => import('./impl/QrGeneratorTool').then(m => m.QrGeneratorTool), {
  loading: () => <ToolLoadingState label="Loading QR Code Studio..." />,
});
const LazyWebpConverterTool = dynamic(() => import('./impl/ImagePdfTools').then(m => m.WebpConverterTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading WebP Converter..." />,
});
const LazyImageMetadataTool = dynamic(() => import('./impl/ImageMetadataTool').then(m => m.ImageMetadataTool), {
  ssr: false,
  loading: () => <ToolLoadingState label="Loading EXIF Metadata Inspector..." />,
});

function renderToolContent(slug: string): React.ReactNode {
  const canonical = resolveToolSlug(slug);
  switch (canonical) {
    case 'json-formatter':
      return <LazyJsonFormatterTool />;
    case 'base64':
      return <LazyBase64Tool />;
    case 'url-encoder':
      return <LazyUrlEncoderTool />;
    case 'uuid-generator':
      return <LazyUuidGeneratorTool />;
    case 'jwt-decoder':
      return <LazyJwtDecoderTool />;
    case 'regex-tester':
      return <LazyRegexTesterTool />;
    case 'hash-generator':
      return <LazyHashGeneratorTool />;
    case 'timestamp-converter':
      return <LazyTimestampConverterTool />;
    case 'sql-formatter':
      return <LazySqlFormatterTool />;
    case 'cron-parser':
      return <LazyCronParserTool />;
    case 'http-status':
      return <LazyHttpStatusTool />;

    case 'word-counter':
      return <LazyWordCounterTool />;
    case 'character-counter':
      return <LazyCharacterCounterTool />;
    case 'case-converter':
      return <LazyCaseConverterTool />;
    case 'duplicate-lines':
      return <LazyDuplicateLinesTool />;
    case 'text-cleaner':
      return <LazyTextCleanerTool />;
    case 'text-diff':
      return <LazyTextDiffTool />;
    case 'markdown-formatter':
      return <LazyMarkdownFormatterTool />;
    case 'slug-generator':
      return <LazySlugGeneratorTool />;

    case 'gst-calculator':
      return <LazyGstCalculatorTool />;
    case 'emi-calculator':
      return <LazyEmiCalculatorTool />;
    case 'percentage-calculator':
      return <LazyPercentageCalculatorTool />;
    case 'discount-calculator':
      return <LazyDiscountCalculatorTool />;
    case 'age-calculator':
      return <LazyAgeCalculatorTool />;

    case 'image-converter':
      return <LazyImageConverterTool />;
    case 'jpg-to-pdf':
      return <LazyJpgToPdfTool />;
    case 'image-compressor':
      return <LazyImageCompressorTool />;
    case 'image-resizer':
      return <LazyImageResizerTool />;
    case 'jpg-to-png':
      return <LazyJpgToPngTool />;
    case 'qr-code-generator':
      return <LazyQrGeneratorTool />;
    case 'webp-converter':
      return <LazyWebpConverterTool />;
    case 'image-metadata':
      return <LazyImageMetadataTool />;

    default:
      return (
        <div className="p-8 text-center text-sm text-n1-text-muted">
          Tool not implemented yet.
        </div>
      );
  }
}

export function ToolRunner({ slug }: { slug: string }) {
  return (
    <ToolChunkErrorBoundary slug={slug}>
      {renderToolContent(slug)}
    </ToolChunkErrorBoundary>
  );
}
