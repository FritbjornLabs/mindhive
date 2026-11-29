import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ShieldAlert, RefreshCw, Smartphone, HardDrive } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('MindHive Unhandled Error Boundary Caught:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetToTranscribe = () => {
    try {
      window.location.href = window.location.origin + window.location.pathname;
    } catch (e) {
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5 text-center">
            <div className="w-14 h-14 bg-red-950/80 border border-red-800/80 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-red-950/50">
              <ShieldAlert className="w-7 h-7 text-red-400" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold text-white tracking-tight">MindHive Resilience Guard</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                An interface glitch was caught safely. Your offline recordings, local storage, and media vault remain preserved in your device database.
              </p>
            </div>

            {this.state.error && (
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 text-left overflow-auto max-h-28 text-[11px] font-mono text-red-300">
                {this.state.error.message || 'Unknown render exception'}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={this.handleReload}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-950/60 transition-all active:scale-95"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Application</span>
              </button>

              <button
                onClick={this.handleResetToTranscribe}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs flex items-center justify-center gap-2 border border-slate-700 transition-all active:scale-95"
              >
                <Smartphone className="w-4 h-4 text-slate-400" />
                <span>Return to Home</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 text-[10px] text-slate-500 font-mono">
              <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
              <span>Offline Database Vault Protected</span>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
