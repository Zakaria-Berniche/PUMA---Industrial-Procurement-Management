import { StateCreator } from 'zustand';
import { ComparisonMatrix, ComparisonCriteria } from '../../types';
import { api } from '../../lib/api';

export interface AnalysisSettings {
  defaultCriteria: ComparisonCriteria[];
  defaultCompareWindow?: '7d' | '30d' | '90d';
  autoRecommendThreshold?: number;
}

export interface AnalysisSlice {
  comparisonMatrices: ComparisonMatrix[];
  analysisSettings: AnalysisSettings;
  addComparisonMatrix: (matrix: ComparisonMatrix) => Promise<void>;
  updateComparisonMatrix: (matrix: ComparisonMatrix) => Promise<void>;
  deleteComparisonMatrix: (matrixId: string) => Promise<void>;
  updateAnalysisSettings: (settings: AnalysisSettings) => Promise<{ ok: boolean; error?: string }>;
}

export const createAnalysisSlice: StateCreator<AnalysisSlice, [], [], AnalysisSlice> = (set, get) => ({
  comparisonMatrices: [],
  analysisSettings: {
    defaultCriteria: [
      { id: 'c1', label: 'Prix Final', weight: 5, type: 'numeric', unit: 'DZD', betterDirection: 'lower' },
      { id: 'c2', label: 'Délai Livraison', weight: 4, type: 'numeric', unit: 'Jours', betterDirection: 'lower' },
      { id: 'c3', label: 'Qualité Technique', weight: 4, type: 'numeric', unit: '/10', betterDirection: 'higher' }
    ]
  },
  
  addComparisonMatrix: async (matrix) => {
    set((state) => ({ comparisonMatrices: [...state.comparisonMatrices, matrix] }));
    await api.post('/comparison_matrices', matrix).catch(console.error);
  },
  
  updateComparisonMatrix: async (matrix) => {
    set((state) => ({
      comparisonMatrices: state.comparisonMatrices.map((m) => (m.id === matrix.id ? matrix : m))
    }));
    await api.put(`/comparison_matrices/${matrix.id}`, matrix).catch(console.error);
  },
  
  deleteComparisonMatrix: async (matrixId) => {
    set((state) => ({
      comparisonMatrices: state.comparisonMatrices.filter((m) => m.id !== matrixId)
    }));
    await api.delete(`/comparison_matrices/${matrixId}`).catch(console.error);
  },

  updateAnalysisSettings: async (settings) => {
    const prev = get().analysisSettings;
    set({ analysisSettings: settings });
    try {
      await api.put('/settings/analysis_settings', settings);
      return { ok: true };
    } catch (err) {
      set({ analysisSettings: prev });
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement des critères d'analyses"
      };
    }
  }
});
