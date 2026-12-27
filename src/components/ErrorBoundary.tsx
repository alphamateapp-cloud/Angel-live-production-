import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Angel Live ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something interrupted your session. Please reload to continue.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `Access or sync error (${parsed.operationType || 'data'}): ${parsed.error}`;
        }
      } catch {
        if (this.state.message.length < 180) friendly = this.state.message;
      }

      return (
        <div className="min-h-screen bg-[#0B0814] text-[#F7F4FF] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#151024] border border-white/10 p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mx-auto text-[#F5C451]">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-[#F5C451]">Angel Live Session Interrupted</h2>
            <p className="text-sm text-[#B8AED1] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D99B26] to-[#F5C451] text-[#140D04] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Angel Live
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
