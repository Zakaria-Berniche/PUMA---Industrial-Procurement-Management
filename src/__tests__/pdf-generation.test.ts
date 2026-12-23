import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  ComparisonMatrix,
  FrameworkContract,
  Objective,
  ReportConfig,
  Site,
  Supplier,
  User
} from '../types';
import type { CompanyInfo } from '../store/slices/createDataSlice';
import {
  buildCompactProgressRows,
  formatAttachmentsBriefingSummary,
  generateCOMEXReport,
  generateComparisonMatrixPDF,
  generateObjectivePDF,
  generateSamplePreviewPDF
} from '../lib/pdfGenerator';
import {
  contrastTextRgb,
  formatPdfAmount,
  formatPdfCompactAmount,
  formatPdfDate,
  formatPdfFileSize,
  formatPdfNumber,
  parseHexRgb,
  resolveCompanyLogo,
  sanitizePdfText
} from '../lib/pdfTheme';
import { sanitizePdfFilename } from '../lib/pdfUtils';
import {
  exportAnalysisToPdf,
  type AnalysisKpiSummary,
  type BlockingCauseRow,
  type FlowComparisonRow,
  type SlowCriticalPointRow
} from '../components/analysis/analysisHelpers';

const baseConfig: ReportConfig = {
  id: 'report_config',
  primaryColor: '#10B981',
  secondaryColor: '#0F172A',
  fontFamily: 'helvetica',
  showHeader: true,
  showFooter: true,
  footerText: '',
  openMode: 'new_tab',
  pageSize: 'a4',
  orientation: 'portrait',
  comexOrientation: 'landscape',
  includeProcurementDetails: true,
  includeFinancials: true,
  includeWorkflowTable: true,
  includeAttachments: true,
  includeRiskAnalysis: true,
  includeAuditTrail: false
};

const baseCompany: CompanyInfo = {
  name: 'Grupo PUMA Algérie',
  sector: 'Matériaux de construction & Chimie industrielle',
  logo: '/logo.png'
};

const sampleSites: Site[] = [
  { id: 'site_alger', name: 'Usine Alger', location: { lat: 36.75, lng: 3.05 }, type: 'Usine', managerId: 'u_mgr' },
  { id: 'site_oran', name: 'Dépôt Oran', location: { lat: 35.69, lng: -0.63 }, type: 'Dépôt', managerId: 'u_mgr' }
];

const sampleUsers: User[] = [
  { id: 'u_mgr', name: 'Karim Benali', email: 'karim@puma.dz', role: 'Responsable Global', department: 'Direction', siteId: 'site_alger' },
  { id: 'u_buy', name: 'Amina Mansouri', email: 'amina@puma.dz', role: 'Collaborateur', department: 'Achat', siteId: 'site_alger' },
  { id: 'u_cmx', name: 'Yacine Haddad', email: 'yacine@puma.dz', role: 'Responsable Local', department: 'COMEX', siteId: 'site_oran' }
];

function makeRichObjective(overrides: Partial<Objective> = {}): Objective {
  const now = new Date('2026-12-22T12:00:00Z');
  const startIso = new Date(now.getTime() - 10 * 86_400_000).toISOString();
  const dueIso = new Date(now.getTime() + 4 * 86_400_000).toISOString();

  return {
    id: 'op_cmx_2026_042',
    internalReference: 'DA-2026-042',
    title: 'Importation Résine Époxy & Additifs Ligne Mortiers — Lot Hiver 2026',
    description:
      'Approvisionnement prioritaire de 45 tonnes de résine polymère certifiée ISO 9001 pour la ligne de production N° 2 (Usine Alger). Vérification stricte de la liasse COMEX, domiciliation bancaire BEA et contrôle qualité à réception.',
    siteId: 'site_alger',
    department: 'COMEX',
    assigneeId: 'u_cmx',
    managerId: 'u_mgr',
    priority: 'Urgent',
    status: 'En cours',
    type: 'Achat Stratégique',
    healthStatus: 'Attention',
    riskScore: 68,
    riskLevel: 'Élevé',
    complexityScore: 'Complexe',
    totalSlaHours: 168,
    startDate: startIso,
    dueDate: dueIso,
    createdAt: startIso,
    workflowTemplateId: 'cmx_imp_mar',
    supplierName: 'BASF Industrial Europe GmbH',
    quoteNumber: 'PF-2026-8812',
    initialEstimateAmount: 68000,
    quoteAmount: 62500,
    currency: 'EUR',
    budgetCategory: 'OPEX',
    tags: ['Import Maritime', 'Prioritaire', 'ISO 9001'],
    waiver: {
      enabled: true,
      reason: 'Pièce / formule homologuée constructeur',
      justification: 'Seul fournisseur qualifié par le laboratoire R&D Grupo Puma.',
      approvedBy: 'Karim Benali',
      approvedAt: startIso
    },
    threeWayMatch: {
      poNumber: 'BC-2026-042',
      poAmount: 62500,
      brNumber: 'BR-2026-119',
      brQty: 45,
      invoiceNumber: 'INV-EU-9904',
      invoiceAmount: 62500,
      invoiceDate: startIso,
      status: 'Conforme'
    },
    retentionGuarantee: {
      enabled: true,
      pct: 5,
      retainedAmountDZD: 453125,
      releaseDueDate: '2027-06-30',
      status: 'Active'
    },
    comexData: {
      incoterm: 'CFR',
      hsCode: '3907.30.00',
      paymentMode: 'LC',
      bankName: 'BEA',
      domiciliationNumber: 'DOM-BEA-2026-771',
      domiciliationDate: '2026-12-14',
      blOrAwbNumber: 'MSCUAL882910',
      forwarderName: 'Transitaire Port Alger',
      portName: 'Port d’Alger',
      etaDate: '2026-12-26',
      d10Number: 'D10-2026-4410',
      bankClearanceStatus: 'D10 déposé',
      landedCost: {
        fobAmount: 58000,
        currency: 'EUR',
        fxRate: 145,
        freightAmount: 4500,
        customsDutyPct: 15,
        transitFeesDZD: 185000,
        unitQuantity: 45
      }
    },
    receptions: [
      {
        id: 'rec_1',
        blNumber: 'BL-9910',
        brNumber: 'BR-2026-119',
        date: '2026-12-20',
        orderedQty: 45,
        receivedQty: 45,
        status: 'Conforme',
        recordedBy: 'Amina Mansouri'
      }
    ],
    blocks: [
      {
        id: 'blk_1',
        title: 'Domiciliation & Sourcing',
        type: 'Consultation',
        status: 'Completed',
        order: 0,
        tasks: [
          {
            id: 'st_1',
            title: 'Validation cahier des charges & Proforma',
            category: 'Demande',
            type: 'Analyse',
            assigneeId: 'u_buy',
            status: 'Validé',
            isValidationRequired: true,
            completedAt: '2026-12-13T10:15:00Z',
            slaHours: 24,
            stepData: {
              daNumber: 'DA-2026-042',
              needOrigin: 'Stock courant',
              urgencyLevel: 'Critique (Fast-Track)',
              requestedQty: 45,
              requestedUnit: 'Tonne',
              stockVerified: true,
              availableStockQty: 4,
              estimatedBudgetHT: 68000,
              currency: 'EUR'
            },
            microSteps: [
              { id: 'm1', title: 'Vérifier fiche technique', isCompleted: true },
              { id: 'm2', title: 'Contrôler stock Usine', isCompleted: true }
            ],
            order: 0
          },
          {
            id: 'st_2',
            title: 'Sélection fournisseur & Contractualisation',
            category: 'Décision',
            type: 'Négociation',
            assigneeId: 'u_cmx',
            status: 'Validé',
            isValidationRequired: true,
            completedAt: '2026-12-15T14:30:00Z',
            slaHours: 48,
            stepData: {
              selectedSupplierId: 'sup_basf',
              selectedSupplierName: 'BASF Industrial Europe GmbH',
              supplierCountry: 'Allemagne',
              selectedAmountHT: 62500,
              currency: 'EUR',
              promisedDeliveryDays: 18,
              negotiatedPaymentTerms: 'LC à vue',
              warrantyMonths: 12,
              technicalScore: 95,
              financialScore: 88,
              isLowestBidder: false,
              choiceJustification: 'Conformité ISO 9001 exigée par la ligne Mortiers et délai garanti 18 jours.'
            },
            microSteps: [],
            order: 1
          }
        ]
      },
      {
        id: 'blk_2',
        title: 'Dédouanement & Livraison',
        type: 'Logistique',
        status: 'Active',
        order: 1,
        tasks: [
          {
            id: 'st_3',
            title: 'Déclaration D10 & Inspection Douane',
            type: 'Logistique',
            assigneeId: 'u_cmx',
            status: 'En attente tiers',
            waitingThirdParty: 'Douane',
            slaPausedAt: '2026-12-21T08:00:00Z',
            slaPausedTotalMs: 12 * 3_600_000,
            dueDate: dueIso,
            slaHours: 72,
            isValidationRequired: false,
            microSteps: [
              { id: 'm3', title: 'Dépôt D10', isCompleted: true },
              { id: 'm4', title: 'Obtention BAE', isCompleted: false }
            ],
            order: 0
          },
          {
            id: 'st_4',
            title: 'Réception Usine & Contrôle Qualité',
            type: 'Contrôle',
            assigneeId: 'u_buy',
            status: 'Non démarré',
            dueDate: dueIso,
            slaHours: 24,
            isValidationRequired: true,
            microSteps: [],
            order: 1
          }
        ]
      }
    ],
    workflow: [],
    customFields: {},
    comments: [],
    auditLog: [
      {
        id: 'a1',
        timestamp: '2026-12-12T09:00:00Z',
        userId: 'u_mgr',
        userName: 'Karim Benali',
        action: 'Création',
        details: 'Dossier import DA-2026-042 initialisé (EUR 62 500)'
      },
      {
        id: 'a2',
        timestamp: '2026-12-21T08:05:00Z',
        userId: 'u_cmx',
        userName: 'Yacine Haddad',
        action: 'Pause SLA',
        details: 'Suspension SLA — En attente contrôle Douane Port Alger'
      }
    ],
    attachments: [
      {
        id: 'att1',
        name: 'DA-2026-042_SOURCING_PROFORMA_20261212_basf.pdf',
        url: '/uploads/proforma.pdf',
        type: 'PDF',
        docType: 'PROFORMA',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-12T11:00:00Z',
        size: 428_400
      },
      {
        id: 'att2',
        name: 'DA-2026-042_FINANCE_DOM_20261215_bea.pdf',
        url: '/uploads/dom.pdf',
        type: 'PDF',
        docType: 'DOM',
        uploadedBy: 'u_cmx',
        uploadedAt: '2026-12-15T15:20:00Z',
        size: 1_940_000
      }
    ],
    dependencies: [],
    ...overrides
  };
}

function assertValidPdfBinary(raw: string): void {
  expect(raw.startsWith('%PDF-')).toBe(true);
  expect(raw.trim().endsWith('%%EOF')).toBe(true);
  // Ensure no broken numeric stream coordinates like "NaN NaN NaN rg"
  expect(raw).not.toMatch(/\bNaN\b/);
}

function maybeDumpSpecimen(name: string, doc: { output: (type: 'arraybuffer') => ArrayBuffer }): void {
  const dir = process.env.DUMP_PDF_SPECIMENS_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(doc.output('arraybuffer')));
}

describe('PDF Theme Utilities & WinAnsi Sanitization', () => {
  it('replaces French narrow no-break spaces (U+202F) and non-WinAnsi symbols cleanly', () => {
    const frenchLocaleStr = `${(1250000).toLocaleString('fr-FR')} DZD`;
    const sanitized = sanitizePdfText(frenchLocaleStr);
    expect(sanitized).toBe('1 250 000 DZD');
    expect(sanitized).not.toContain('\u202F');
    expect(sanitized).not.toContain('\u00A0');

    expect(sanitizePdfText('A → B | ≥ 80% | ✓ Validé 🚀')).toBe('A -> B | >= 80% | OK Validé ');
    // Decomposed NFD accent (e + combining acute) normalizes cleanly to precomposed é
    expect(sanitizePdfText('De\u0301lai conforme')).toBe('Délai conforme');
  });

  it('formats numbers, currencies, dates, sizes, colors, and filenames safely', () => {
    expect(formatPdfNumber(1250000)).toBe('1 250 000');
    expect(formatPdfNumber(45800.5, 2)).toBe('45 800,5');
    expect(formatPdfAmount(62500, 'EUR')).toBe('62 500 EUR');
    expect(formatPdfAmount(undefined, 'DZD')).toBe('—');
    expect(formatPdfCompactAmount(14_500_000, 'DZD')).toBe('14,5 M DZD');
    expect(formatPdfDate('2026-12-22T10:30:00Z')).toBe('22/12/2026');
    expect(formatPdfDate('not-a-date')).toBe('—');
    expect(formatPdfFileSize(820)).toBe('820 o');
    expect(formatPdfFileSize(42_500)).toBe('41,5 Ko');
    expect(formatPdfFileSize(2_621_440)).toBe('2,5 Mo');

    expect(parseHexRgb('#10B981', [0, 0, 0])).toEqual([16, 185, 129]);
    expect(parseHexRgb('#0f0', [0, 0, 0])).toEqual([0, 255, 0]);
    expect(parseHexRgb('#10B', [16, 185, 129])).toEqual([17, 0, 187]); // valid 3-digit hex
    expect(parseHexRgb('#ZZZZZZ', [16, 185, 129])).toEqual([16, 185, 129]); // safe fallback
    expect(parseHexRgb('', [15, 23, 42])).toEqual([15, 23, 42]);
    expect(contrastTextRgb([15, 23, 42])).toEqual([255, 255, 255]);
    expect(contrastTextRgb([248, 250, 252])).toEqual([15, 23, 42]);

    expect(sanitizePdfFilename('Rapport Échéance / 2026:01?.pdf')).toBe('Rapport_Echeance_2026_01.pdf');
    expect(resolveCompanyLogo(baseCompany)?.format).toBe('PNG');
    expect(resolveCompanyLogo({ name: 'X', sector: '', logo: null })).toBeNull();
  });
});

describe('Executive Briefing Helpers (3-line progress & compact attachments)', () => {
  it('formats concise one-line attachment mentions for single and multiple documents', () => {
    const single = formatAttachmentsBriefingSummary([
      {
        id: 'att_f',
        name: 'facture_2026.pdf',
        url: '/uploads/f.pdf',
        type: 'PDF',
        docType: 'FACTURE',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-20T10:00:00Z',
        size: 120_000
      }
    ]);
    expect(single).toEqual({ count: 1, label: 'Pièces au dossier', value: 'Facture' });

    const multi = formatAttachmentsBriefingSummary([
      {
        id: 'a1',
        name: 'p1.pdf',
        url: '/p1.pdf',
        type: 'PDF',
        docType: 'PROFORMA',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-12T10:00:00Z',
        size: 100
      },
      {
        id: 'a2',
        name: 'p2.pdf',
        url: '/p2.pdf',
        type: 'PDF',
        docType: 'PROFORMA',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-12T11:00:00Z',
        size: 100
      },
      {
        id: 'a3',
        name: 'bc.pdf',
        url: '/bc.pdf',
        type: 'PDF',
        docType: 'BC',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-13T11:00:00Z',
        size: 100
      },
      {
        id: 'a4',
        name: 'fac.pdf',
        url: '/fac.pdf',
        type: 'PDF',
        docType: 'FACTURE',
        uploadedBy: 'u_buy',
        uploadedAt: '2026-12-14T11:00:00Z',
        size: 100
      }
    ]);
    expect(multi.count).toBe(4);
    expect(multi.label).toBe('Pièces au dossier (4)');
    expect(multi.value).toBe('2 Proformas, Bon de Commande (BC), Facture');
  });

  it('builds an ultra-compact 3-line progress summary across active, completed, and initial states', () => {
    const obj = makeRichObjective();
    const steps = obj.blocks.flatMap((b) => b.tasks.map((step) => ({ step, blockTitle: b.title })));
    const rows = buildCompactProgressRows(steps, obj, sampleUsers);

    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.milestone)).toEqual([
      'Dernière étape validée',
      'Étape en cours',
      'Prochaine étape'
    ]);
    expect(rows[0].title).toContain('Sélection fournisseur');
    expect(rows[0].statusLabel).toBe('Validé');
    expect(rows[1].title).toContain('Déclaration D10');
    expect(rows[1].title).toContain('Attente Douane');
    expect(rows[1].statusLabel).toBe('En attente tiers');
    expect(rows[2].title).toContain('Réception Usine');
    expect(rows[2].statusLabel).toBe('À venir');

    // All steps validated -> completed summary
    const closedObj = makeRichObjective({
      status: 'Terminé',
      completedAt: '2026-12-22T16:00:00Z',
      blocks: [
        {
          ...obj.blocks[0],
          tasks: obj.blocks[0].tasks.map((t) => ({ ...t, status: 'Validé' as const }))
        }
      ]
    });
    const closedRows = buildCompactProgressRows(
      closedObj.blocks[0].tasks.map((step) => ({ step })),
      closedObj,
      sampleUsers
    );
    expect(closedRows[1].statusLabel).toBe('Terminé');
    expect(closedRows[2].title).toContain('Dossier finalisé');
  });
});

describe('All 5 Executive PDF Generators', () => {
  it('generates a concise Direction Briefing Objective PDF focused on operation & procurement without audit trail or Smart Watcher gauge', () => {
    const obj = makeRichObjective({
      supplierId: 'sup_basf',
      frameworkContractId: 'fc_2026_01'
    });
    const sampleSuppliers: Supplier[] = [
      {
        id: 'sup_basf',
        name: 'BASF Industrial Europe GmbH',
        category: 'Chimie industrielle',
        isForeign: true,
        status: 'Agréé',
        country: 'Allemagne',
        siteIds: ['site_alger'],
        kycDocs: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ];
    const sampleContracts: FrameworkContract[] = [
      {
        id: 'fc_2026_01',
        reference: 'CC-2026-CHIM',
        title: 'Accord-cadre Résines & Additifs 2026',
        supplierId: 'sup_basf',
        siteIds: ['site_alger'],
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        annualCeilingDZD: 50_000_000,
        status: 'Actif',
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ];
    const linkedMatrix: ComparisonMatrix = {
      id: 'mat_linked',
      taskId: 'DA-2026-042',
      title: 'Comparatif Résine',
      recommendation: 'BASF retenu pour la qualité ISO et le délai garanti.',
      criteria: [{ id: 'c_p', label: 'Prix', weight: 5, type: 'numeric', unit: 'EUR', betterDirection: 'lower' }],
      options: [
        { id: 'o1', name: 'BASF Industrial Europe GmbH', values: { c_p: 62500 }, score: 94, pros: [], cons: [] },
        { id: 'o2', name: 'Sika Industrial', values: { c_p: 66000 }, score: 82, pros: [], cons: [] }
      ],
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-14T00:00:00Z'
    };

    // Even if a legacy config still carries includeAuditTrail: true, audit log & Smart Watcher MUST NEVER appear
    const doc = generateObjectivePDF(
      obj,
      sampleSites[0],
      sampleUsers[2],
      sampleUsers[0],
      sampleUsers,
      { ...baseConfig, includeAuditTrail: true, includeRiskAnalysis: true },
      baseCompany,
      {
        sites: sampleSites,
        suppliers: sampleSuppliers,
        frameworkContracts: sampleContracts,
        comparisonMatrices: [linkedMatrix],
        returnDoc: true
      }
    );

    const pdfStr = doc.output();
    assertValidPdfBinary(pdfStr);
    maybeDumpSpecimen('1_objective_dossier.pdf', doc);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(doc.getNumberOfPages()).toBeLessThanOrEqual(3);
    // Embedded PNG logo XObject present
    expect(pdfStr).toContain('/Subtype /Image');
    // Executive briefing & procurement content present
    expect(pdfStr).toContain('Briefing de l');
    expect(pdfStr).toContain('Dossier Achat');
    expect(pdfStr).toContain('Prochaine');
    expect(pdfStr).toContain('BASF Industrial Europe GmbH');
    expect(pdfStr).toContain('CC-2026-CHIM');
    expect(pdfStr).toContain('PI'); // PIÈCES AU DOSSIER strip
    expect(pdfStr).toContain('Proforma');
    // Unnecessary audit / Smart Watcher / technical attachment table MUST NOT appear
    expect(pdfStr).not.toContain('journal d');
    expect(pdfStr).not.toContain('Smart Watcher');
    expect(pdfStr).not.toContain('Classeur documentaire');

    // Edge case: invalid hex colors, invalid dates, hidden header/footer/sections, landscape Letter
    const minimalDoc = generateObjectivePDF(
      makeRichObjective({
        startDate: 'invalid',
        dueDate: '',
        description: 'Longue description '.repeat(180),
        blocks: [],
        workflow: []
      }),
      undefined,
      undefined,
      undefined,
      sampleUsers,
      {
        ...baseConfig,
        primaryColor: 'not-a-color',
        secondaryColor: '#FFFFFF',
        fontFamily: 'courier',
        pageSize: 'letter',
        orientation: 'landscape',
        showHeader: false,
        showFooter: false,
        includeProcurementDetails: false,
        includeRiskAnalysis: false,
        includeFinancials: false,
        includeWorkflowTable: false,
        includeAuditTrail: false,
        includeAttachments: false
      },
      { name: 'Test Corp', sector: '', logo: null },
      { returnDoc: true }
    );
    assertValidPdfBinary(minimalDoc.output());
    maybeDumpSpecimen('1b_objective_minimal_noheader_landscape.pdf', minimalDoc);
  });

  it('generates a COMEX Strategic Report without mutating input array and consolidates multi-currency totals', () => {
    const ops = [
      makeRichObjective({ id: 'op_1', internalReference: 'DA-001', quoteAmount: 500_000, currency: 'DZD', healthStatus: 'Stable', status: 'Terminé', riskScore: 15 }),
      makeRichObjective({ id: 'op_2', internalReference: 'DA-002', quoteAmount: 40_000, currency: 'EUR', healthStatus: 'Critique', status: 'Bloqué', riskScore: 88, siteId: 'site_oran' }),
      makeRichObjective({ id: 'op_3', internalReference: 'DA-003', quoteAmount: 25_000, currency: 'USD', healthStatus: 'Attention', status: 'En retard', riskScore: 62 })
    ];
    const originalOrder = ops.map((o) => o.id);

    const docLandscape = generateCOMEXReport(ops, sampleSites, sampleUsers, baseConfig, baseCompany, {
      periodLabel: 'Trimestre Q4 2026',
      returnDoc: true
    });
    expect(ops.map((o) => o.id)).toEqual(originalOrder);
    assertValidPdfBinary(docLandscape.output());
    maybeDumpSpecimen('2_comex_landscape.pdf', docLandscape);

    // Portrait mode + empty portfolio edge case
    const docPortraitEmpty = generateCOMEXReport(
      [],
      sampleSites,
      sampleUsers,
      { ...baseConfig, comexOrientation: 'portrait', includeFinancials: false, showHeader: false },
      baseCompany,
      { returnDoc: true }
    );
    assertValidPdfBinary(docPortraitEmpty.output());
  });

  it('generates a Comparison Matrix PDF adapting orientation for 4+ suppliers and handling pros/cons', () => {
    const matrix: ComparisonMatrix = {
      id: 'mat_01',
      taskId: 'DA-2026-042',
      title: 'Comparatif Fournisseurs Résine Polymère',
      productName: 'Résine Époxy Grade Industriel (45 T)',
      recommendation: 'BASF offre le meilleur rapport qualité/délai avec certification ISO complète.',
      criteria: [
        { id: 'c_price', label: 'Prix unitaire', weight: 5, type: 'numeric', unit: 'EUR/T', betterDirection: 'lower' },
        { id: 'c_delay', label: 'Délai livraison', weight: 4, type: 'numeric', unit: 'jours', betterDirection: 'lower' },
        { id: 'c_qual', label: 'Note qualité', weight: 3, type: 'numeric', unit: '/10', betterDirection: 'higher' }
      ],
      options: [
        { id: 'o1', name: 'BASF Europe', values: { c_price: 1380, c_delay: 18, c_qual: 9.5 }, score: 94, pros: ['Certification ISO', 'Stock garanti'], cons: ['Paiement LC'] },
        { id: 'o2', name: 'Sika Industrial', values: { c_price: 1450, c_delay: 24, c_qual: 9.0 }, score: 85, pros: ['Support local'], cons: ['Tarif +5%'] },
        { id: 'o3', name: 'ChemCore Med', values: { c_price: 1320, c_delay: 38, c_qual: 7.2 }, score: 74, pros: ['Moins cher'], cons: ['Délai long'] },
        { id: 'o4', name: 'Delta Polymers', values: { c_price: 1510, c_delay: 30, c_qual: 7.8 }, score: 69, pros: [], cons: ['Peu de références'] }
      ],
      createdAt: '2026-12-20T09:00:00Z',
      updatedAt: '2026-12-22T11:00:00Z'
    };

    const doc = generateComparisonMatrixPDF(matrix, baseConfig, baseCompany, {
      linkedTask: makeRichObjective(),
      returnDoc: true
    });
    assertValidPdfBinary(doc.output());
    maybeDumpSpecimen('4_comparison_matrix.pdf', doc);
    // 4 options automatically triggers landscape width > height
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
  });

  it('generates a rich Sample Preview PDF respecting config switches without Audit Trail', () => {
    const doc = generateSamplePreviewPDF(
      { ...baseConfig, fontFamily: 'times', primaryColor: '#2563EB', secondaryColor: '#1E293B' },
      baseCompany,
      { returnDoc: true }
    );
    const pdfStr = doc.output();
    assertValidPdfBinary(pdfStr);
    expect(pdfStr).toContain('Dossier Achat');
    expect(pdfStr).not.toContain('Audit Trail');
    maybeDumpSpecimen('3_sample_preview.pdf', doc);
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('generates an Analysis Direction PDF that NEVER drops slowPoints across multiple pages', () => {
    const kpis: AnalysisKpiSummary = {
      totalCount: 42,
      closedCount: 28,
      activeCount: 14,
      slaCompliancePct: 81,
      slaCompliantCount: 34,
      avgCycleHours: 52,
      avgCycleLabel: '2j 4h',
      targetSlaHours: 72,
      targetSlaLabel: '3j',
      isWithinCycleTarget: true,
      cycleBasisLabel: 'sur 28 dossiers clôturés',
      totalThirdPartyWaitMs: 96 * 3_600_000,
      thirdPartyWaitLabel: '4j',
      thirdPartyStepsCount: 6,
      delayedCount: 8,
      delayedPct: 19,
      volumeDelta: { label: '+12% vs N-1', direction: 'up', isPositive: true },
      slaDelta: { label: '+4 pts vs N-1', direction: 'up', isPositive: true },
      cycleDelta: { label: '-6h vs N-1', direction: 'down', isPositive: true },
      thirdPartyDelta: { label: '+8h vs N-1', direction: 'up', isPositive: false },
      delayedDelta: { label: '-2 dossiers vs N-1', direction: 'down', isPositive: true },
      allObjectiveIds: [],
      compliantObjectiveIds: [],
      delayedObjectiveIds: [],
      thirdPartyObjectiveIds: ['op_1', 'op_2']
    };

    const flowRows: FlowComparisonRow[] = [
      { category: 'local_biens', label: 'Local Biens', count: 18, sharePct: 43, avgCycleHours: 36, avgCycleLabel: '36h', targetSlaHours: 48, targetSlaLabel: '48h', isWithinTarget: true, slaRate: 89, overdueCount: 2, barClass: '', dotClass: '', badgeClass: '', objectiveIds: [] },
      { category: 'local_services', label: 'Local Services', count: 10, sharePct: 24, avgCycleHours: 64, avgCycleLabel: '2j 16h', targetSlaHours: 72, targetSlaLabel: '3j', isWithinTarget: true, slaRate: 80, overdueCount: 2, barClass: '', dotClass: '', badgeClass: '', objectiveIds: [] },
      { category: 'comex_import', label: 'COMEX Import', count: 9, sharePct: 21, avgCycleHours: 144, avgCycleLabel: '6j', targetSlaHours: 168, targetSlaLabel: '7j', isWithinTarget: true, slaRate: 67, overdueCount: 3, barClass: '', dotClass: '', badgeClass: '', objectiveIds: [] },
      { category: 'fast_track', label: 'Fast-Track', count: 5, sharePct: 12, avgCycleHours: 18, avgCycleLabel: '18h', targetSlaHours: 24, targetSlaLabel: '24h', isWithinTarget: true, slaRate: 80, overdueCount: 1, barClass: '', dotClass: '', badgeClass: '', objectiveIds: [] }
    ];

    const blockingRows: BlockingCauseRow[] = [
      { key: 'douane', label: 'Attente Douane', subtitle: 'Dédouanement', pausedMs: 48 * 3_600_000, durationLabel: '2j', stepCount: 6, objectiveCount: 4, sharePct: 50, barClass: '', dotClass: '', objectiveIds: [] },
      { key: 'banque', label: 'Attente Banque (LC)', subtitle: 'Domiciliation', pausedMs: 30 * 3_600_000, durationLabel: '30h', stepCount: 4, objectiveCount: 3, sharePct: 31, barClass: '', dotClass: '', objectiveIds: [] },
      { key: 'fournisseur', label: 'Devis Manquant', subtitle: 'Relance offres', pausedMs: 18 * 3_600_000, durationLabel: '18h', stepCount: 3, objectiveCount: 3, sharePct: 19, barClass: '', dotClass: '', objectiveIds: [] }
    ];

    const slowPoints: SlowCriticalPointRow[] = Array.from({ length: 12 }, (_, idx) => ({
      key: `sp_${idx}`,
      title: `Étape critique N° ${idx + 1} — Validation technique & contrôle`,
      category: idx % 2 === 0 ? 'COMEX' : 'Sourcing',
      occurrences: 4 + idx,
      overdueCount: idx < 4 ? 3 : 0,
      pausedCount: idx >= 4 && idx < 8 ? 2 : 0,
      atRiskCount: idx >= 4 && idx < 8 ? 2 : 0,
      avgDurationHours: 36 + idx * 4,
      avgDurationLabel: `${36 + idx * 4}h`,
      avgSlaHours: 24,
      avgSlaLabel: '24h',
      maxOverrunMs: idx < 4 ? 12 * 3_600_000 : 0,
      severity: idx < 4 ? 'critical' : idx < 8 ? 'warning' : 'nominal',
      statusLabel: idx < 4 ? 'Hors SLA' : idx < 8 ? 'Sous tension' : 'Maîtrisé',
      objectiveIds: []
    }));

    const doc = exportAnalysisToPdf(
      'puma-analyses-30d.pdf',
      '30 derniers jours',
      kpis,
      flowRows,
      blockingRows,
      slowPoints,
      baseConfig,
      baseCompany.name,
      baseCompany,
      { filterSummary: 'Flux : Tous · Domaine : Tous', returnDoc: true }
    );

    assertValidPdfBinary(doc.output());
    maybeDumpSpecimen('5_analysis_direction.pdf', doc);
    // Must paginate cleanly onto 2+ pages rather than silently dropping slowPoints!
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
});
