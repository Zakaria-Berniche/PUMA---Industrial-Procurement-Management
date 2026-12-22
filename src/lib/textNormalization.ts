/**
 * Frontend entry point re-exporting the single-source-of-truth
 * normalization & input governance engine from server/textNormalization.ts.
 */
export {
  DEFAULT_INPUT_GOVERNANCE,
  resolveInputGovernanceConfig,
  isScreamCase,
  normalizeForSearch,
  matchesNormalizedSearch,
  buildTaskSearchText,
  normalizeOperationTitle,
  normalizeDescription,
  normalizeShortText,
  validateOperationTitle,
  validateOperationDescription,
  computeTitleSimilarityPct,
  findSimilarOperations,
  type TitleCaseMode,
  type InputGovernanceConfig,
  type NormalizationAdjustmentCode,
  type NormalizationResult,
  type TextValidationResult,
  type DuplicateCandidateInput,
  type DuplicateMatch
} from '../../server/textNormalization';
