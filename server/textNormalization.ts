/**
 * PUMA — Moteur Universel de Normalisation & Gouvernance des Saisies
 *
 * Source de vérité unique partagée entre le Back-end (Express / SQLite)
 * et le Front-end (React / onBlur / soumission).
 *
 * Garantit :
 *  - Homogénéité typographique (Sentence Case / Title Case, ponctuation française)
 *  - Préservation des acronymes et codes métiers (API, SLA, VPN, PDF, N°, CMX-IMP-07…)
 *  - Filtrage des caractères parasites & emojis sur les titres
 *  - Protection Anti-Scream Case (> 80 % de majuscules hors sigles courts)
 *  - Bornes de longueur configurables (Min / Max)
 *  - Index de recherche normalisé invisible (minuscules + sans accents ni ligatures)
 *  - Détection non bloquante de doublons similaires
 */

export type TitleCaseMode = 'sentence' | 'title';

export interface InputGovernanceConfig {
  id: 'input_governance';
  enabled: boolean;

  // 1. Titre de l'opération
  titleCaseMode: TitleCaseMode;
  titleMinLength: number;
  titleMaxLength: number;
  stripTrailingPeriodOnTitle: boolean;
  filterSpecialCharsOnTitle: boolean;
  /** Ponctuations métiers autorisées sur les titres (en plus des lettres, accents, chiffres et espaces) */
  titleAllowedPunctuation: string;

  // 2. Description détaillée & textes longs
  descriptionRequired: boolean;
  descriptionMinLength: number;
  descriptionMaxLength: number;
  capitalizeAfterSentenceEnd: boolean;
  normalizeFrenchPunctuation: boolean;
  preserveAcronyms: boolean;

  // 3. Anti-Scream Case (TOUT EN MAJUSCULES)
  antiScreamCaseEnabled: boolean;
  antiScreamCaseThresholdPct: number;
  antiScreamCaseMinLetters: number;

  // 4. Détection de doublons à la saisie (non bloquante)
  duplicateDetectionEnabled: boolean;
  duplicateSimilarityThresholdPct: number;
}

export const DEFAULT_INPUT_GOVERNANCE: InputGovernanceConfig = {
  id: 'input_governance',
  enabled: true,
  titleCaseMode: 'sentence',
  titleMinLength: 5,
  titleMaxLength: 120,
  stripTrailingPeriodOnTitle: true,
  filterSpecialCharsOnTitle: true,
  titleAllowedPunctuation: "-_/():.,'’°–—",
  descriptionRequired: false,
  descriptionMinLength: 10,
  descriptionMaxLength: 3000,
  capitalizeAfterSentenceEnd: true,
  normalizeFrenchPunctuation: true,
  preserveAcronyms: true,
  antiScreamCaseEnabled: true,
  antiScreamCaseThresholdPct: 80,
  antiScreamCaseMinLetters: 6,
  duplicateDetectionEnabled: true,
  duplicateSimilarityThresholdPct: 65
};

export type NormalizationAdjustmentCode =
  | 'trimmed_spaces'
  | 'capitalized'
  | 'stripped_trailing_period'
  | 'filtered_special_chars'
  | 'anti_scream_case'
  | 'french_punctuation';

export interface NormalizationResult {
  value: string;
  changed: boolean;
  antiScreamTriggered: boolean;
  specialCharsRemoved: boolean;
  adjustments: NormalizationAdjustmentCode[];
  /** Message court prêt à afficher à l'utilisateur lorsqu'une règle notable s'est appliquée */
  notice?: string;
  searchIndex: string;
}

export interface TextValidationResult {
  valid: boolean;
  error?: string;
}

export interface DuplicateCandidateInput {
  id: string;
  title: string;
  searchTitle?: string;
  status?: string;
  priority?: string;
  dueDate?: string;
  createdAt?: string;
  internalReference?: string;
}

export interface DuplicateMatch {
  id: string;
  title: string;
  status?: string;
  priority?: string;
  dueDate?: string;
  internalReference?: string;
  similarity: number;
}

/** Acronymes métiers & IT standards ré-appliqués uniquement après conversion Anti-Scream Case */
const KNOWN_INDUSTRIAL_ACRONYMS = new Set([
  'API',
  'SLA',
  'VPN',
  'PDF',
  'CSV',
  'KPI',
  'ERP',
  'COMEX',
  'DZD',
  'EUR',
  'USD',
  'RFQ',
  'QHSE',
  'HSE',
  'DSI',
  'IT',
  'AD',
  'LDAP',
  'LDAPS',
  'SMTP',
  'TLS',
  'SSL',
  'TVA',
  'TTC',
  'HT',
  'TCO',
  'ISO',
  'NIF',
  'NIS',
  'RC',
  'BC',
  'BL',
  'PV',
  'DA',
  'D10',
  'HVAC',
  'PLC',
  'SCADA',
  'UPS',
  'GMAO',
  'RBAC',
  'URL',
  'HTTP',
  'HTTPS',
  'SSH',
  'DNS',
  'IP',
  'ID',
  'RH',
  'DAF',
  'DG',
  'SAV',
  'BTP',
  'SARL',
  'SPA',
  'EURL',
  'PUMA'
]);

/** Mots courts français laissés en minuscules en mode Title Case (sauf en 1re position) */
const FRENCH_TITLE_MINOR_WORDS = new Set([
  'a',
  'à',
  'au',
  'aux',
  'avec',
  'chez',
  'dans',
  'de',
  'des',
  'du',
  'en',
  'et',
  'la',
  'le',
  'les',
  'ou',
  'par',
  'pour',
  'sans',
  'sous',
  'sur',
  'un',
  'une',
  'vers'
]);

/** Abréviations françaises courantes suivies d'un point qui ne marquent pas une fin de phrase */
const FRENCH_ABBREVIATIONS_REGEX =
  /\b(?:ex|etc|cf|env|min|max|réf|ref|art|tél|tel|fig|vol|approx|st|ste|mr|mme|mlle|dr|pr|no|pp|ch|chap|av|bd|imp|ind|sté|dept|dép)$/i;

/** Mots vides ignorés lors du calcul de similarité par tokens (détection de doublons) */
const SEARCH_STOPWORDS = new Set([
  'a',
  'au',
  'aux',
  'avec',
  'ce',
  'ces',
  'd',
  'dans',
  'de',
  'des',
  'du',
  'en',
  'et',
  'l',
  'la',
  'le',
  'les',
  'ou',
  'par',
  'pour',
  'sans',
  'sous',
  'sur',
  'un',
  'une'
]);

export function resolveInputGovernanceConfig(
  partial?: Partial<InputGovernanceConfig> | null
): InputGovernanceConfig {
  if (!partial) return { ...DEFAULT_INPUT_GOVERNANCE };
  return {
    ...DEFAULT_INPUT_GOVERNANCE,
    ...partial,
    id: 'input_governance',
    titleCaseMode: partial.titleCaseMode === 'title' ? 'title' : 'sentence',
    titleMinLength: clampInt(partial.titleMinLength, 1, 50, DEFAULT_INPUT_GOVERNANCE.titleMinLength),
    titleMaxLength: clampInt(partial.titleMaxLength, 20, 300, DEFAULT_INPUT_GOVERNANCE.titleMaxLength),
    descriptionMinLength: clampInt(
      partial.descriptionMinLength,
      0,
      200,
      DEFAULT_INPUT_GOVERNANCE.descriptionMinLength
    ),
    descriptionMaxLength: clampInt(
      partial.descriptionMaxLength,
      200,
      10_000,
      DEFAULT_INPUT_GOVERNANCE.descriptionMaxLength
    ),
    antiScreamCaseThresholdPct: clampInt(
      partial.antiScreamCaseThresholdPct,
      50,
      100,
      DEFAULT_INPUT_GOVERNANCE.antiScreamCaseThresholdPct
    ),
    antiScreamCaseMinLetters: clampInt(
      partial.antiScreamCaseMinLetters,
      3,
      20,
      DEFAULT_INPUT_GOVERNANCE.antiScreamCaseMinLetters
    ),
    duplicateSimilarityThresholdPct: clampInt(
      partial.duplicateSimilarityThresholdPct,
      40,
      100,
      DEFAULT_INPUT_GOVERNANCE.duplicateSimilarityThresholdPct
    ),
    titleAllowedPunctuation:
      typeof partial.titleAllowedPunctuation === 'string'
        ? partial.titleAllowedPunctuation
        : DEFAULT_INPUT_GOVERNANCE.titleAllowedPunctuation
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function escapeRegExpCharClass(chars: string): string {
  return chars.replace(/[\\\]^-]/g, '\\$&');
}

function uppercaseFirstLetter(str: string): string {
  return str.replace(/^([«"(\s]*)(\p{Ll})/u, (_m, prefix: string, ch: string) => {
    return `${prefix}${ch.toLocaleUpperCase('fr-FR')}`;
  });
}

/**
 * Détecte le « TOUT EN MAJUSCULES » (Scream Case) hors sigles courts & références machines.
 */
export function isScreamCase(text: string, config: InputGovernanceConfig): boolean {
  if (!config.antiScreamCaseEnabled) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Exclure les codes/références techniques sans espace (ex. CMX-IMP-07, PR-2026-001, COMEX)
  if (!/\s/.test(trimmed) && trimmed.length <= 16 && /^[A-Z0-9._/-]+$/i.test(trimmed)) {
    return false;
  }

  const upperMatches = trimmed.match(/\p{Lu}/gu);
  const lowerMatches = trimmed.match(/\p{Ll}/gu);
  const upperCount = upperMatches ? upperMatches.length : 0;
  const lowerCount = lowerMatches ? lowerMatches.length : 0;
  const totalLetters = upperCount + lowerCount;

  if (totalLetters < config.antiScreamCaseMinLetters) {
    return false;
  }

  const upperRatioPct = (upperCount / totalLetters) * 100;
  if (config.antiScreamCaseThresholdPct >= 100) {
    return upperRatioPct >= 100;
  }
  return upperRatioPct > config.antiScreamCaseThresholdPct;
}

/**
 * Convertit un texte en Scream Case vers du Sentence Case tout en restaurant
 * les acronymes industriels standards (API, SLA, VPN, PDF, COMEX, N°…) et codes références (CMX-IMP-07).
 */
function convertScreamCaseToSentence(text: string, preserveAcronyms: boolean): string {
  const lowered = text.toLocaleLowerCase('fr-FR');
  if (!preserveAcronyms) return lowered;

  // 1. Restaurer N° (ex. n° -> N°)
  let restored = lowered.replace(/(^|[\s(«])n°/giu, '$1N°');

  // 2. Restaurer les codes alphanumériques avec tiret contenant au moins un chiffre (ex. cmx-imp-07 -> CMX-IMP-07)
  restored = restored.replace(/\b[a-z]{2,5}(?:-[a-z0-9]{1,6})+\b/g, (token) => {
    if (/\d/.test(token)) return token.toUpperCase();
    return token;
  });

  // 3. Restaurer les acronymes industriels/IT reconnus
  restored = restored.replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}]{2,8})(?![\p{L}\p{N}])/gu, (token) => {
    const upper = token.toUpperCase();
    if (KNOWN_INDUSTRIAL_ACRONYMS.has(upper)) {
      return upper;
    }
    return token;
  });

  return restored;
}

/**
 * Retire les emojis, caractères de contrôle et caractères hors liste blanche sur un titre.
 */
function sanitizeTitleCharacters(raw: string, allowedPunctuation: string): { value: string; removed: boolean } {
  // 1. Remplacer les sauts de ligne / tabulations par un espace simple
  let text = raw.replace(/[\r\n\t]+/g, ' ');
  const afterNewlines = text;

  // 2. Supprimer explicitement les séquences emoji / pictographes / ZWJ / variation selectors
  text = text.replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D]/gu, '');

  // 3. Filtrer tout caractère hors lettres Unicode (accents inclus), chiffres, espaces et ponctuation blanche
  const safePunct = escapeRegExpCharClass(allowedPunctuation);
  const disallowedRegex = new RegExp(`[^\\p{L}\\p{N} ${safePunct}]`, 'gu');
  text = text.replace(disallowedRegex, '');

  const removed = text !== afterNewlines || /[\r\n]/.test(raw);
  return { value: text, removed };
}

/**
 * Applique un Title Case respectueux du français et des acronymes déjà saisis.
 */
function applyFrenchTitleCase(text: string): string {
  const words = text.split(' ');
  return words
    .map((word, index) => {
      if (!word) return word;
      const cleanWord = word.replace(/^['’"«(]+|['’"»),.:]+$/g, '');
      // Préserver un acronyme ou code déjà en majuscules (ex. API, CMX-IMP-07)
      if (cleanWord.length >= 2 && cleanWord === cleanWord.toUpperCase() && /\p{Lu}/u.test(cleanWord)) {
        return word;
      }
      if (index > 0 && FRENCH_TITLE_MINOR_WORDS.has(cleanWord.toLocaleLowerCase('fr-FR'))) {
        return word;
      }
      return uppercaseFirstLetter(word);
    })
    .join(' ');
}

/**
 * Normalise la typographie française dans les descriptions / textes longs :
 * - Espace insécable (\u00A0) avant :, ;, !, ?
 * - Zéro espace avant , et .
 * - Un espace après , ; : ! ? si suivi d'une lettre
 * - Protection intégrale des URLs, emails et heures/ratios (14:30, https://...)
 */
function applyFrenchPunctuationSpacing(text: string): string {
  const protectedTokens: string[] = [];
  const stash = (match: string): string => {
    const idx = protectedTokens.length;
    protectedTokens.push(match);
    return `\uE000${idx}\uE001`;
  };

  // Masquer URLs, emails et horaires/ratios numériques (ex. 14:30, 08:00:00)
  let working = text.replace(
    /\b(?:https?|ftps?|ldaps?):\/\/[^\s]+|\bmailto:[^\s]+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b/gi,
    stash
  );

  // Supprimer les espaces superflus avant virgule ou point simple (sans casser les ellipses)
  working = working.replace(/[ \t\u00A0]+([,.])(?!\.)/g, '$1');

  // Normaliser l'espace insécable avant ; ! ? (uniquement en début de séquence de ponctuation double)
  working = working.replace(/([^\s\u00A0!?])(?:[ \t\u00A0]*)([;!?]+)/g, '$1\u00A0$2');

  // Normaliser l'espace insécable avant : (hors contexte numérique déjà masqué et hors double ::)
  working = working.replace(/([^\s\u00A0:])(?:[ \t\u00A0]*):(?!:)/g, '$1\u00A0:');

  // Garantir un espace après ; : ! ? s'ils sont suivis immédiatement d'une lettre, chiffre ou token protégé (URL/heure)
  working = working.replace(/([;:!?])([\p{L}\p{N}«"(\uE000])/gu, '$1 $2');

  // Garantir un espace après virgule si suivi d'une lettre (ne pas casser 12,50)
  working = working.replace(/,([\p{L}«"(])/gu, ', $1');

  // Nettoyer d'éventuels espaces multiples créés hors espace insécable
  working = working.replace(/[ \t]{2,}/g, ' ');
  working = working.replace(/\u00A0[ \t]+/g, '\u00A0');
  working = working.replace(/[ \t]+\u00A0/g, '\u00A0');

  // Restaurer les tokens protégés
  working = working.replace(/\uE000(\d+)\uE001/g, (_m, i: string) => protectedTokens[Number(i)] ?? '');

  return working;
}

/**
 * Capitalise la première lettre du texte, après chaque retour à la ligne
 * et après chaque ponctuation de fin de phrase (. ! ? …), en ignorant les abréviations courantes.
 */
function applySentenceCapitalization(text: string): string {
  // 1. Première lettre du texte
  let result = uppercaseFirstLetter(text);

  // 2. Première lettre au début de chaque nouvelle ligne (y compris après puce "- " / "• ")
  result = result.replace(
    /(\n[ \t]*(?:[-–—•*][ \t]+)?[«"(]?)(\p{Ll})/gu,
    (_m, prefix: string, ch: string) => `${prefix}${ch.toLocaleUpperCase('fr-FR')}`
  );

  // 3. Première lettre après ponctuation de fin de phrase (. ! ? …) + espace
  result = result.replace(
    /([.!?…])([ \t\u00A0]+[«"(]?)(\p{Ll})/gu,
    (match, punct: string, space: string, ch: string, offset: number, full: string) => {
      if (punct === '.') {
        const beforeDot = full.slice(Math.max(0, offset - 12), offset);
        if (FRENCH_ABBREVIATIONS_REGEX.test(beforeDot)) {
          return match;
        }
      }
      return `${punct}${space}${ch.toLocaleUpperCase('fr-FR')}`;
    }
  );

  return result;
}

/**
 * Normalisation invisible pour le moteur de recherche :
 * minuscules, suppression complète des accents & ligatures (œ->oe, æ->ae), ponctuation aplatie.
 * Ex. : "Opération réseau — Ligne 2" -> "operation reseau ligne 2"
 */
export function normalizeForSearch(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Vérifie si un texte cible correspond à une requête utilisateur de façon insensible à la casse et aux accents.
 */
export function matchesNormalizedSearch(haystack: string, query: string): boolean {
  const normQuery = normalizeForSearch(query);
  if (!normQuery) return true;
  const normHaystack = normalizeForSearch(haystack);
  return normHaystack.includes(normQuery);
}

/**
 * Construit le champ d'indexation plein-texte normalisé d'une opération (stocké en SQLite).
 */
export function buildTaskSearchText(task: {
  title?: string;
  description?: string;
  id?: string;
  internalReference?: string;
  supplierName?: string;
  quoteNumber?: string;
  department?: string;
  type?: string;
  customType?: string;
  tags?: string[];
}): string {
  return normalizeForSearch(
    [
      task.title || '',
      task.description || '',
      task.id || '',
      task.internalReference || '',
      task.supplierName || '',
      task.quoteNumber || '',
      task.department || '',
      task.type || '',
      task.customType || '',
      ...(Array.isArray(task.tags) ? task.tags : [])
    ].join(' ')
  );
}

/**
 * Normalise un Titre d'opération selon la loi de gouvernance active.
 */
export function normalizeOperationTitle(
  raw: string,
  partialConfig?: Partial<InputGovernanceConfig> | null
): NormalizationResult {
  const config = resolveInputGovernanceConfig(partialConfig);
  const original = typeof raw === 'string' ? raw : '';

  if (!config.enabled) {
    const trimmed = original.trim();
    return {
      value: trimmed,
      changed: trimmed !== original,
      antiScreamTriggered: false,
      specialCharsRemoved: false,
      adjustments: trimmed !== original ? ['trimmed_spaces'] : [],
      searchIndex: normalizeForSearch(trimmed)
    };
  }

  const adjustments: NormalizationAdjustmentCode[] = [];
  let value = original;
  let specialCharsRemoved = false;
  let antiScreamTriggered = false;

  // 1. Filtrage des caractères spéciaux, sauts de ligne & emojis
  if (config.filterSpecialCharsOnTitle) {
    const sanitized = sanitizeTitleCharacters(value, config.titleAllowedPunctuation);
    if (sanitized.removed) {
      specialCharsRemoved = true;
      adjustments.push('filtered_special_chars');
    }
    value = sanitized.value;
  } else {
    value = value.replace(/[\r\n\t]+/g, ' ');
  }

  // 2. Nettoyage des espaces (Trim & Collapse)
  const collapsed = value.replace(/[\s\u00A0]+/g, ' ').trim();
  if (collapsed !== value) {
    adjustments.push('trimmed_spaces');
  }
  value = collapsed;

  if (!value) {
    return {
      value: '',
      changed: original !== '',
      antiScreamTriggered: false,
      specialCharsRemoved,
      adjustments,
      searchIndex: ''
    };
  }

  // 3. Suppression du point final
  if (config.stripTrailingPeriodOnTitle) {
    const withoutPeriod = value.replace(/\s*\.+$/g, '').trim();
    if (withoutPeriod !== value) {
      adjustments.push('stripped_trailing_period');
      value = withoutPeriod;
    }
  }

  // 4. Anti-Scream Case (> 80 % de majuscules hors sigles courts)
  if (isScreamCase(value, config)) {
    antiScreamTriggered = true;
    adjustments.push('anti_scream_case');
    value = convertScreamCaseToSentence(value, config.preserveAcronyms);
  }

  // 5. Casse : Sentence Case strict (défaut) ou Title Case
  const beforeCase = value;
  value = config.titleCaseMode === 'title' ? applyFrenchTitleCase(value) : uppercaseFirstLetter(value);
  if (value !== beforeCase && !adjustments.includes('capitalized')) {
    adjustments.push('capitalized');
  }

  let notice: string | undefined;
  if (antiScreamTriggered) {
    notice = 'Casse ajustée automatiquement';
  } else if (specialCharsRemoved) {
    notice = 'Caractères non autorisés nettoyés';
  } else if (value !== original && adjustments.some((a) => a !== 'trimmed_spaces')) {
    notice = 'Mise en forme normalisée';
  }

  return {
    value,
    changed: value !== original,
    antiScreamTriggered,
    specialCharsRemoved,
    adjustments,
    notice,
    searchIndex: normalizeForSearch(value)
  };
}

/**
 * Normalise une Description détaillée ou un texte libre multi-lignes.
 */
export function normalizeDescription(
  raw: string,
  partialConfig?: Partial<InputGovernanceConfig> | null
): NormalizationResult {
  const config = resolveInputGovernanceConfig(partialConfig);
  const original = typeof raw === 'string' ? raw : '';

  if (!config.enabled) {
    const trimmed = original.trim();
    return {
      value: trimmed,
      changed: trimmed !== original,
      antiScreamTriggered: false,
      specialCharsRemoved: false,
      adjustments: trimmed !== original ? ['trimmed_spaces'] : [],
      searchIndex: normalizeForSearch(trimmed)
    };
  }

  const adjustments: NormalizationAdjustmentCode[] = [];
  let antiScreamTriggered = false;

  // 1. Nettoyage des retours à la ligne et espaces multiples ligne par ligne
  let value = original
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim();

  if (value !== original) {
    adjustments.push('trimmed_spaces');
  }

  if (!value) {
    return {
      value: '',
      changed: original !== '',
      antiScreamTriggered: false,
      specialCharsRemoved: false,
      adjustments,
      searchIndex: ''
    };
  }

  // 2. Anti-Scream Case
  if (isScreamCase(value, config)) {
    antiScreamTriggered = true;
    adjustments.push('anti_scream_case');
    value = convertScreamCaseToSentence(value, config.preserveAcronyms);
  }

  // 3. Ponctuation française (espace insécable avant :, ;, !, ?)
  if (config.normalizeFrenchPunctuation) {
    const spaced = applyFrenchPunctuationSpacing(value);
    if (spaced !== value) {
      adjustments.push('french_punctuation');
      value = spaced;
    }
  }

  // 4. Sentence Case intelligent (début de texte + après . ! ? … + après \n)
  const beforeCap = value;
  if (config.capitalizeAfterSentenceEnd) {
    value = applySentenceCapitalization(value);
  } else {
    value = uppercaseFirstLetter(value);
  }
  if (value !== beforeCap) {
    adjustments.push('capitalized');
  }

  let notice: string | undefined;
  if (antiScreamTriggered) {
    notice = 'Casse ajustée automatiquement';
  } else if (value !== original && adjustments.some((a) => a !== 'trimmed_spaces')) {
    notice = 'Mise en forme normalisée';
  }

  return {
    value,
    changed: value !== original,
    antiScreamTriggered,
    specialCharsRemoved: false,
    adjustments,
    notice,
    searchIndex: normalizeForSearch(value)
  };
}

/**
 * Normalise un champ texte court libre (ex. nom de site, nom de modèle, étape, fournisseur, commentaire court).
 */
export function normalizeShortText(
  raw: string,
  partialConfig?: Partial<InputGovernanceConfig> | null,
  options?: { stripTrailingPeriod?: boolean; filterSpecialChars?: boolean }
): NormalizationResult {
  const config = resolveInputGovernanceConfig(partialConfig);
  return normalizeOperationTitle(raw, {
    ...config,
    stripTrailingPeriodOnTitle: options?.stripTrailingPeriod ?? true,
    filterSpecialCharsOnTitle: options?.filterSpecialChars ?? false
  });
}

/**
 * Valide un titre déjà normalisé selon les bornes configurées.
 */
export function validateOperationTitle(
  normalizedTitle: string,
  partialConfig?: Partial<InputGovernanceConfig> | null
): TextValidationResult {
  const config = resolveInputGovernanceConfig(partialConfig);
  const len = normalizedTitle.trim().length;

  if (len === 0) {
    return { valid: false, error: 'Le titre de l’opération est requis.' };
  }
  if (!config.enabled) {
    return { valid: true };
  }
  if (len < config.titleMinLength) {
    return {
      valid: false,
      error: `Le titre doit contenir au moins ${config.titleMinLength} caractères (actuellement ${len}).`
    };
  }
  if (len > config.titleMaxLength) {
    return {
      valid: false,
      error: `Le titre ne doit pas dépasser ${config.titleMaxLength} caractères (actuellement ${len}).`
    };
  }
  return { valid: true };
}

/**
 * Valide une description déjà normalisée selon les bornes configurées.
 */
export function validateOperationDescription(
  normalizedDescription: string,
  partialConfig?: Partial<InputGovernanceConfig> | null
): TextValidationResult {
  const config = resolveInputGovernanceConfig(partialConfig);
  const len = normalizedDescription.trim().length;

  if (config.descriptionRequired && len === 0) {
    return { valid: false, error: 'La description détaillée est requise.' };
  }
  if (!config.enabled) {
    return { valid: true };
  }
  if (len > 0 && config.descriptionMinLength > 0 && len < config.descriptionMinLength) {
    return {
      valid: false,
      error: `La description doit contenir au moins ${config.descriptionMinLength} caractères (actuellement ${len}).`
    };
  }
  if (len > config.descriptionMaxLength) {
    return {
      valid: false,
      error: `La description ne doit pas dépasser ${config.descriptionMaxLength} caractères (actuellement ${len}).`
    };
  }
  return { valid: true };
}

function getBigrams(str: string): Map<string, number> {
  const map = new Map<string, number>();
  const compact = str.replace(/\s+/g, ' ');
  for (let i = 0; i < compact.length - 1; i += 1) {
    const bg = compact.slice(i, i + 2);
    map.set(bg, (map.get(bg) || 0) + 1);
  }
  return map;
}

function diceBigramSimilarity(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const mapA = getBigrams(a);
  const mapB = getBigrams(b);
  let intersection = 0;
  for (const [bg, countA] of mapA.entries()) {
    const countB = mapB.get(bg);
    if (countB) intersection += Math.min(countA, countB);
  }
  const total = a.length - 1 + (b.length - 1);
  return total > 0 ? (2 * intersection) / total : 0;
}

function tokenizeForSimilarity(norm: string): string[] {
  const all = norm.split(' ').filter(Boolean);
  const significant = all.filter((t) => t.length > 1 && !SEARCH_STOPWORDS.has(t));
  return significant.length > 0 ? significant : all;
}

function diceTokenSimilarity(a: string, b: string): number {
  const setA = new Set(tokenizeForSimilarity(a));
  const setB = new Set(tokenizeForSimilarity(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  return (2 * intersection) / (setA.size + setB.size);
}

/**
 * Calcule un score de similarité (0 à 100) entre deux titres normalisés.
 */
export function computeTitleSimilarityPct(titleA: string, titleB: string): number {
  const a = normalizeForSearch(titleA);
  const b = normalizeForSearch(titleB);
  if (!a || !b) return 0;
  if (a === b) return 100;

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length > b.length ? a : b;
  if (shorter.length >= 6 && longer.includes(shorter)) {
    const ratio = shorter.length / longer.length;
    return Math.round(75 + ratio * 25);
  }

  const tokenScore = diceTokenSimilarity(a, b);
  const bigramScore = diceBigramSimilarity(a, b);
  return Math.round(Math.max(tokenScore, bigramScore) * 100);
}

/**
 * Détecte de façon non bloquante les opérations existantes portant un titre très similaire.
 */
export function findSimilarOperations(
  candidateTitle: string,
  candidates: DuplicateCandidateInput[],
  partialConfig?: Partial<InputGovernanceConfig> | null,
  excludeId?: string
): DuplicateMatch[] {
  const config = resolveInputGovernanceConfig(partialConfig);
  if (!config.duplicateDetectionEnabled) return [];

  const candNorm = normalizeForSearch(candidateTitle);
  if (candNorm.length < 4) return [];

  const matches: DuplicateMatch[] = [];
  for (const item of candidates) {
    if (!item || (excludeId && item.id === excludeId)) continue;
    const targetNorm = item.searchTitle || normalizeForSearch(item.title);
    if (!targetNorm) continue;

    const similarity = computeTitleSimilarityPct(candNorm, targetNorm);
    if (similarity >= config.duplicateSimilarityThresholdPct) {
      matches.push({
        id: item.id,
        title: item.title,
        status: item.status,
        priority: item.priority,
        dueDate: item.dueDate,
        internalReference: item.internalReference,
        similarity
      });
    }
  }

  return matches
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3);
}
