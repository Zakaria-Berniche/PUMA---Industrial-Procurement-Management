import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    // Update state so the next render will show the fallback UI.
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    this.setState({
      error: error,
      errorInfo: errorInfo
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="liquid-canvas min-h-dvh flex flex-col items-center justify-center p-4">
          <Card className="w-full max-w-lg border-red-500/30">
            <CardHeader className="text-center pb-2">
              <div className="w-14 h-14 rounded-2xl bg-red-500/12 flex items-center justify-center mx-auto mb-3 text-red-500">
                <AlertTriangle className="w-7 h-7" aria-hidden="true" />
              </div>
              <CardTitle className="text-xl text-slate-50">Une erreur inattendue est survenue</CardTitle>
              <CardDescription>
                L'application a rencontré un problème d'affichage. Rechargez la page pour reprendre votre session.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-4">
              {import.meta.env.DEV && this.state.error && (
                <div className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-4 overflow-x-auto text-left">
                  <p className="text-red-500 text-xs font-mono mb-2">{this.state.error.toString()}</p>
                  {this.state.errorInfo && (
                    <pre className="text-slate-400 text-[11px] font-mono mt-2 whitespace-pre-wrap">
                      {this.state.errorInfo.componentStack}
                    </pre>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/';
                  }}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-5 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-[var(--surface-subtle-hover)]"
                >
                  Retour à l’accueil
                </button>
                <button
                  type="button"
                  title="Recharger l'application"
                  onClick={() => window.location.reload()}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-500"
                >
                  <RefreshCcw className="w-4 h-4" aria-hidden="true" /> Recharger l’application
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
