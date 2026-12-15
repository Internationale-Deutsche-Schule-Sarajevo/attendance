import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { IdssAccentStripe, IdssLogo } from '../../components/IdssBrandBar';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Došlo je do neočekivane greške u aplikaciji.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary uhvatio grešku:', error, info);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (this.state.message.startsWith('{') && this.state.message.includes('operationType')) {
        friendly =
          'Pristup ili upis u bazu podataka nije uspio zbog sigurnosnih pravila ili isteka sesije. Provjerite da ste prijavljeni službenim @idss.ba računom.';
      }
      return (
        <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl border border-[#E8262C]/35 bg-white overflow-hidden shadow-sm">
            <IdssAccentStripe />
            <div className="p-6 space-y-4">
              <IdssLogo className="h-9 w-auto" />
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 text-[#E8262C] shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-lg font-bold text-[#000000]">
                    Prekid u radu aplikacije
                  </h1>
                  <p className="mt-2 text-sm text-slate-700">{friendly}</p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2 text-sm font-semibold text-white hover:bg-[#024b82] min-h-[44px]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Ponovo učitaj aplikaciju
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
