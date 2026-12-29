import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erreur inattendue',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#0b1120] p-6 text-[#f3ead8]">
          <div className="max-w-md rounded-lg border border-[#fb7185]/50 bg-[#111827] p-6 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-bold text-[#fecdd3]">
              Incident de synchronisation
            </h2>
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              Une erreur est survenue lors de la connexion au salon en ligne. Vos parties locales restent intactes.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded bg-[#d97706] hover:bg-[#b45309] px-4 py-2 text-xs font-bold text-[#1a0f04] cursor-pointer"
            >
              Recharger Kaelimnor
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
