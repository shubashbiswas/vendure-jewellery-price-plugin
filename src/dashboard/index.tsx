import React, { useEffect, useState } from 'react';
import {
  Button,
  FullWidthPageBlock,
  Page,
  PageActionBar,
  PageLayout,
  PageTitle,
  api,
  defineDashboardExtension,
} from '@vendure/dashboard';

const BHORI_TO_GRAM = 11.664;
const ANA_TO_GRAM = 0.729;
const ROTTI_TO_GRAM = 0.1215;
// Keep in sync with WEIGHT_CONSTANTS.POINT_TO_GRAM (11.664 / 960; avoid importing @vendure/core in browser bundle)
const POINT_TO_GRAM = 0.01215;
const TEN_GRAMS = 10;
const TOLA_TO_GRAM = 11.6638038;
const POUN_TO_GRAM = 8;
const TROY_OZ_TO_GRAM = 31.1034768;
const DWT_TO_GRAM = 1.55517384;
const CARAT_TO_GRAM = 0.2;

type MetalType = 'Gold' | 'Silver' | 'Platinum' | 'Palladium';
type QuoteUnit = 'bhori' | 'tola' | 'ten_gram' | 'poun' | 'troy_oz';
type GlobalUnit =
  | 'gram'
  | 'ten_gram'
  | 'bhori'
  | 'tola'
  | 'poun'
  | 'troy_oz'
  | 'dwt'
  | 'carat';
type PageTab = 'rates' | 'history' | 'variants' | 'settings' | 'converter';

interface MetalRateHistoryRow {
  id: string;
  createdAt: string;
  metalType: MetalType;
  purity: string;
  currencyCode: string;
  previousRatePerGram?: number | null;
  newRatePerGram: number;
  deltaPerGram: number;
  changePercent?: number | null;
  effectiveDate?: string | null;
  circularNote?: string | null;
  changedByUserId?: string | null;
}

const METAL_PURITIES: Record<MetalType, readonly string[]> = {
  Gold: ['24K', '22K', '21K', '20K', '18K', '14K', '10K', '9K', 'Traditional'],
  Silver: ['Silver 999', 'Silver 925'],
  Platinum: ['Platinum 950'],
  Palladium: ['Palladium 950'],
};

interface VariantRow {
  id: string;
  name: string;
  sku: string;
  priceWithTax: number;
  currencyCode: string;
  customFields: {
    isJewellery?: boolean | null;
    metalType?: MetalType | null;
    goldPurity?: string | null;
    netWeightGrams?: number | null;
    grossWeight?: string | null;
    stoneWeight?: string | null;
    stoneValue?: number | null;
    customMakingCharge?: number | null;
    wastagePercent?: number | null;
    hallmarkCert?: string | null;
    hsnCode?: string | null;
  };
}

const UNIT_FACTORS: Record<GlobalUnit, { label: string; factor: number }> = {
  gram: { label: 'Grams (g)', factor: 1 },
  ten_gram: { label: '10 Grams (India)', factor: TEN_GRAMS },
  bhori: { label: 'Bhori (BD)', factor: BHORI_TO_GRAM },
  tola: { label: 'Tola (IN / PK / NP)', factor: TOLA_TO_GRAM },
  poun: { label: 'Poun / Sovereign (8g — LK)', factor: POUN_TO_GRAM },
  troy_oz: { label: 'Troy Ounce (oz t)', factor: TROY_OZ_TO_GRAM },
  dwt: { label: 'Pennyweight (dwt)', factor: DWT_TO_GRAM },
  carat: { label: 'Carat (ct)', factor: CARAT_TO_GRAM },
};

interface MetalRateRow {
  id: string;
  metalType: MetalType;
  purity: string;
  displayName: string;
  purityLabel: string;
  ratePerGram: number;
  ratePer10Grams: number;
  ratePerBhori: number;
  ratePerTroyOz: number;
  currencyCode: string;
  effectiveDate?: string | null;
  circularNote?: string | null;
  isActive: boolean;
}

interface SettingsState {
  makingChargeType: 'percentage' | 'fixed_per_gram' | 'fixed_per_bhori';
  makingChargeValue: number;
  defaultWastagePercent: number;
  enableGovtVat: boolean;
  govtVatRate: number;
  enableSplitTax: boolean;
  makingChargeTaxRate: number;
  vatPricingMode: 'inclusive' | 'exclusive';
  effectiveDate: string;
  circularNote: string;
  currencySymbol: string;
  rateSourceLabel: string;
  taxLabel: string;
  quoteUnit: QuoteUnit;
  enableRateHistory: boolean;
  allowedCurrencies: string;
}

interface SyncPreview {
  dryRun: boolean;
  totalScanned: number;
  totalUpdated: number;
  skipped: number;
}

const GET_JEWELLERY_DATA = `
  query GetJewelleryDashboardData {
    metalRates {
      id
      metalType
      purity
      displayName
      purityLabel
      ratePerGram
      ratePer10Grams
      ratePerBhori
      ratePerTroyOz
      currencyCode
      effectiveDate
      circularNote
      isActive
    }
    jewelleryPriceSettings {
      id
      makingChargeType
      makingChargeValue
      defaultWastagePercent
      enableGovtVat
      govtVatRate
      enableSplitTax
      makingChargeTaxRate
      vatPricingMode
      effectiveDate
      circularNote
      currencySymbol
      rateSourceLabel
      taxLabel
      quoteUnit
      enableRateHistory
      allowedCurrencies
    }
  }
`;

const BULK_UPDATE_RATES = `
  mutation BulkUpdateMetalRates($input: [UpdateMetalRateInput!]!) {
    bulkUpdateMetalRates(input: $input) {
      id
      metalType
      purity
      displayName
      purityLabel
      ratePerGram
      ratePer10Grams
      ratePerBhori
      ratePerTroyOz
      currencyCode
      effectiveDate
      circularNote
      isActive
    }
  }
`;

const GET_SETTINGS_BY_CURRENCY = `
  query GetJewellerySettingsByCurrency($currencyCode: String) {
    jewelleryPriceSettings(currencyCode: $currencyCode) {
      id
      currencyCode
      makingChargeType
      makingChargeValue
      defaultWastagePercent
      enableGovtVat
      govtVatRate
      enableSplitTax
      makingChargeTaxRate
      vatPricingMode
      effectiveDate
      circularNote
      currencySymbol
      rateSourceLabel
      taxLabel
      quoteUnit
      enableRateHistory
      allowedCurrencies
    }
  }
`;

const UPDATE_SETTINGS = `
  mutation UpdateJewelleryPriceSettings($input: UpdateJewelleryPriceSettingsInput!) {
    updateJewelleryPriceSettings(input: $input) {
      id
      makingChargeType
      makingChargeValue
      defaultWastagePercent
      enableGovtVat
      govtVatRate
      enableSplitTax
      makingChargeTaxRate
      vatPricingMode
      effectiveDate
      circularNote
      currencySymbol
      rateSourceLabel
      taxLabel
      quoteUnit
      enableRateHistory
      allowedCurrencies
    }
  }
`;

const SYNC_CATALOG_DRY_RUN = `
  mutation SyncJewelleryCatalogPrices($dryRun: Boolean) {
    syncJewelleryCatalogPrices(dryRun: $dryRun) {
      dryRun
      totalScanned
      totalUpdated
      skipped
    }
  }
`;

const QUEUE_CATALOG_SYNC = `
  mutation QueueJewelleryCatalogSync($dryRun: Boolean) {
    queueJewelleryCatalogSync(dryRun: $dryRun) {
      id
      queueName
      state
    }
  }
`;

const GET_VARIANTS_FOR_JEWELLERY = `
  query GetVariantsForJewellery($options: ProductVariantListOptions) {
    productVariants(options: $options) {
      items {
        id
        name
        sku
        priceWithTax
        currencyCode
        customFields {
          isJewellery
          metalType
          goldPurity
          netWeightGrams
          grossWeight
          stoneWeight
          stoneValue
          customMakingCharge
          wastagePercent
          hallmarkCert
          hsnCode
        }
      }
    }
  }
`;

const GET_PRODUCT_VARIANTS_FOR_JEWELLERY = `
  query GetProductVariantsForJewellery($id: ID!) {
    jewelleryFacetValueCode
    product(id: $id) {
      id
      name
      facetValues {
        id
        code
        name
      }
      variants {
        id
        name
        sku
        priceWithTax
        currencyCode
        customFields {
          isJewellery
          metalType
          goldPurity
          netWeightGrams
          grossWeight
          stoneWeight
          stoneValue
          customMakingCharge
          wastagePercent
          hallmarkCert
          hsnCode
        }
      }
    }
  }
`;

const GET_METAL_RATE_HISTORY = `
  query GetMetalRateHistory(
    $currencyCode: String
    $metalType: JewelleryMetalType
    $take: Int
  ) {
    metalRateHistory(
      currencyCode: $currencyCode
      metalType: $metalType
      take: $take
    ) {
      id
      createdAt
      metalType
      purity
      currencyCode
      previousRatePerGram
      newRatePerGram
      deltaPerGram
      changePercent
      effectiveDate
      circularNote
      changedByUserId
    }
  }
`;

const UPDATE_VARIANT_SPECS = `
  mutation UpdateJewelleryVariantSpecs($input: UpdateJewelleryVariantSpecsInput!) {
    updateJewelleryVariantSpecs(input: $input) {
      currencyCode
      totalPrice
      netWeightGrams
      metalType
      purity
    }
  }
`;

function deriveRowFromGram(row: MetalRateRow, ratePerGram: number): MetalRateRow {
  return {
    ...row,
    ratePerGram,
    ratePer10Grams: Math.round(ratePerGram * TEN_GRAMS),
    ratePerBhori: Math.round(ratePerGram * BHORI_TO_GRAM),
    ratePerTroyOz: Math.round(ratePerGram * TROY_OZ_TO_GRAM * 100) / 100,
  };
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  BDT: '৳',
  INR: '₹',
  USD: '$',
  PKR: 'Rs',
  NPR: 'रू',
  LKR: 'Rs',
  EUR: '€',
  GBP: '£',
  AED: 'د.إ',
  SAR: '﷼',
  SGD: 'S$',
  CAD: 'CA$',
  AUD: 'A$',
};

function getCurrencySymbol(code: string, fallback = ''): string {
  return CURRENCY_SYMBOLS[code.toUpperCase()] ?? fallback ?? code;
}

const inputClassName =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50';

const labelClassName = 'grid gap-1.5 text-xs font-medium text-foreground';

const TABS: { id: PageTab; label: string; description: string }[] = [
  {
    id: 'rates',
    label: 'Metal Rates',
    description: 'Live multi-currency precious metal rates and source metadata',
  },
  {
    id: 'history',
    label: 'Rate History',
    description: 'Audit log of precious metal rate changes over time',
  },
  {
    id: 'variants',
    label: 'Jewellery Variants',
    description:
      'Safely assign and manage jewellery specifications separate from apparel',
  },
  {
    id: 'settings',
    label: 'Pricing & Tax',
    description: 'Making charges, wastage / VA %, and VAT / GST configuration',
  },
  {
    id: 'converter',
    label: 'Weight Converter',
    description: 'Convert between global units and traditional Bhori / Ana / Rotti',
  },
];

function JewelleryPricesPage() {
  const [activeTab, setActiveTab] = useState<PageTab>('rates');
  const [rates, setRates] = useState<MetalRateRow[]>([]);
  const [savedRatesSnapshot, setSavedRatesSnapshot] = useState<
    Record<string, number>
  >({});
  const [settings, setSettings] = useState<SettingsState>({
    makingChargeType: 'percentage',
    makingChargeValue: 12,
    defaultWastagePercent: 0,
    enableGovtVat: true,
    govtVatRate: 5,
    enableSplitTax: false,
    makingChargeTaxRate: 5,
    vatPricingMode: 'inclusive',
    effectiveDate: new Date().toISOString().slice(0, 10),
    circularNote: 'Standard Market Rate',
    currencySymbol: '৳',
    rateSourceLabel: 'BAJUS',
    taxLabel: 'NBR VAT',
    quoteUnit: 'bhori',
    enableRateHistory: true,
    allowedCurrencies: '',
  });
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [settingsCurrency, setSettingsCurrency] = useState<string>('GLOBAL');
  const [autoSyncOnSave, setAutoSyncOnSave] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'success' | 'error'>('success');
  const [syncPreview, setSyncPreview] = useState<SyncPreview | null>(null);

  // Rate history state
  const [historyRows, setHistoryRows] = useState<MetalRateHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyCurrency, setHistoryCurrency] = useState<string>('ALL');
  const [historyMetal, setHistoryMetal] = useState<string>('ALL');

  // Variants management state
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);
  const [variantSearch, setVariantSearch] = useState('');
  const [variantFilter, setVariantFilter] = useState<'jewellery' | 'all'>(
    'jewellery',
  );
  const [editingVariant, setEditingVariant] = useState<VariantRow | null>(null);
  const [editingWasJewellery, setEditingWasJewellery] = useState(false);
  const [savingVariant, setSavingVariant] = useState(false);
  const [variantForm, setVariantForm] = useState({
    isJewellery: false,
    metalType: 'Gold' as MetalType,
    goldPurity: '22K',
    netWeightGrams: '',
    grossWeight: '',
    stoneWeight: '',
    stoneValue: '0',
    customMakingCharge: '',
    wastagePercent: '',
    hallmarkCert: '',
    hsnCode: '',
  });

  // Calculator tab state
  const [calcTab, setCalcTab] = useState<'global' | 'bangla'>('global');
  const [globalWeight, setGlobalWeight] = useState(1);
  const [globalUnit, setGlobalUnit] = useState<GlobalUnit>('troy_oz');
  const [bhori, setBhori] = useState(0);
  const [ana, setAna] = useState(0);
  const [rotti, setRotti] = useState(0);
  const [point, setPoint] = useState(0);

  const calculatedGrams =
    calcTab === 'bangla'
      ? Math.round(
          (bhori * BHORI_TO_GRAM +
            ana * ANA_TO_GRAM +
            rotti * ROTTI_TO_GRAM +
            point * POINT_TO_GRAM) *
            1000,
        ) / 1000
      : Math.round(globalWeight * UNIT_FACTORS[globalUnit].factor * 10000) /
        10000;

  const notify = (message: string, tone: 'success' | 'error' = 'success') => {
    setStatusMessage(message);
    setStatusTone(tone);
  };

  const loadHistory = async (
    nextCurrency = historyCurrency,
    nextMetal = historyMetal,
  ) => {
    setHistoryLoading(true);
    try {
      const res: any = await api.query(GET_METAL_RATE_HISTORY as any, {
        currencyCode: nextCurrency === 'ALL' ? undefined : nextCurrency,
        metalType: nextMetal === 'ALL' ? undefined : nextMetal,
        take: 100,
      });
      setHistoryRows(res?.metalRateHistory ?? []);
    } catch (err: any) {
      notify(
        `Failed to load rate history: ${err?.message ?? err}`,
        'error',
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      void loadHistory();
    }
  }, [activeTab, historyCurrency, historyMetal]);

  const loadVariants = async () => {
    setVariantsLoading(true);
    try {
      const res: any = await api.query(GET_VARIANTS_FOR_JEWELLERY as any, {
        options: { take: 100 },
      });
      if (res?.productVariants?.items) {
        setVariants(res.productVariants.items);
      }
    } catch (err: any) {
      notify(
        `Failed to load product variants: ${err?.message ?? err}`,
        'error',
      );
    } finally {
      setVariantsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'variants' && variants.length === 0 && !variantsLoading) {
      void loadVariants();
    }
  }, [activeTab]);

  const openVariantEditor = (variant: VariantRow) => {
    const cf = variant.customFields ?? {};
    const initialMetal: MetalType =
      cf.metalType && cf.metalType in METAL_PURITIES ? cf.metalType : 'Gold';
    const validPurities = METAL_PURITIES[initialMetal];
    const initialPurity =
      cf.goldPurity && validPurities.includes(cf.goldPurity)
        ? cf.goldPurity
        : validPurities[0];

    setEditingVariant(variant);
    setEditingWasJewellery(Boolean(cf.isJewellery));
    setVariantForm({
      isJewellery: Boolean(cf.isJewellery),
      metalType: initialMetal,
      goldPurity: initialPurity,
      netWeightGrams:
        cf.netWeightGrams !== undefined && cf.netWeightGrams !== null
          ? String(cf.netWeightGrams)
          : '',
      grossWeight: cf.grossWeight ?? '',
      stoneWeight: cf.stoneWeight ?? '',
      stoneValue:
        cf.stoneValue !== undefined && cf.stoneValue !== null
          ? String(cf.stoneValue)
          : '0',
      customMakingCharge:
        cf.customMakingCharge !== undefined && cf.customMakingCharge !== null
          ? String(cf.customMakingCharge)
          : '',
      wastagePercent:
        cf.wastagePercent !== undefined && cf.wastagePercent !== null
          ? String(cf.wastagePercent)
          : '',
      hallmarkCert: cf.hallmarkCert ?? '',
      hsnCode: cf.hsnCode ?? '',
    });
  };

  const handleSaveVariantSpecs = async () => {
    if (!editingVariant) return;

    if (
      variantForm.isJewellery &&
      (!variantForm.netWeightGrams || Number(variantForm.netWeightGrams) <= 0)
    ) {
      notify(
        'Net Metal Weight (g) must be greater than 0 when Jewellery Pricing is enabled.',
        'error',
      );
      return;
    }

    setSavingVariant(true);
    setStatusMessage(null);
    try {
      const payload = {
        productVariantId: editingVariant.id,
        isJewellery: variantForm.isJewellery,
        metalType: variantForm.isJewellery ? variantForm.metalType : null,
        goldPurity: variantForm.isJewellery ? variantForm.goldPurity : null,
        netWeightGrams: variantForm.isJewellery
          ? Number(variantForm.netWeightGrams)
          : null,
        grossWeight: variantForm.isJewellery
          ? variantForm.grossWeight.trim() || null
          : null,
        stoneWeight: variantForm.isJewellery
          ? variantForm.stoneWeight.trim() || null
          : null,
        stoneValue: variantForm.isJewellery
          ? Number(variantForm.stoneValue || 0)
          : 0,
        customMakingCharge:
          variantForm.isJewellery && variantForm.customMakingCharge !== ''
            ? Number(variantForm.customMakingCharge)
            : null,
        wastagePercent:
          variantForm.isJewellery && variantForm.wastagePercent !== ''
            ? Number(variantForm.wastagePercent)
            : null,
        hallmarkCert: variantForm.isJewellery
          ? variantForm.hallmarkCert.trim() || null
          : null,
        hsnCode: variantForm.isJewellery
          ? variantForm.hsnCode.trim() || null
          : null,
      };
      const res: any = await api.mutate(UPDATE_VARIANT_SPECS as any, {
        input: payload,
      });
      const breakdown = res?.updateJewelleryVariantSpecs;
      notify(
        variantForm.isJewellery
          ? breakdown
            ? `Saved jewellery specs for "${editingVariant.name}" (live total: ${breakdown.currencyCode} ${breakdown.totalPrice}).`
            : `Saved jewellery specs for "${editingVariant.name}".`
          : `Removed jewellery pricing from "${editingVariant.name}" and cleared metal fields.`,
        'success',
      );
      setEditingVariant(null);
      await loadVariants();
    } catch (err: any) {
      notify(`Failed to save variant specs: ${err?.message ?? err}`, 'error');
    } finally {
      setSavingVariant(false);
    }
  };

  const filteredVariants = variants.filter((v) => {
    if (variantFilter === 'jewellery' && !v.customFields?.isJewellery) {
      return false;
    }
    if (!variantSearch.trim()) return true;
    const q = variantSearch.toLowerCase();
    return (
      v.name.toLowerCase().includes(q) ||
      v.sku.toLowerCase().includes(q) ||
      (v.customFields?.metalType ?? '').toLowerCase().includes(q) ||
      (v.customFields?.goldPurity ?? '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res: any = await api.query(GET_JEWELLERY_DATA as any);
        if (!mounted) return;
        if (res?.metalRates) {
          setRates(res.metalRates);
          const snapshot: Record<string, number> = {};
          for (const r of res.metalRates as MetalRateRow[]) {
            snapshot[`${r.currencyCode}-${r.metalType}-${r.purity}`] = Number(
              r.ratePerGram,
            );
          }
          setSavedRatesSnapshot(snapshot);
        }
        if (res?.jewelleryPriceSettings) {
          const s = res.jewelleryPriceSettings;
          setSettings({
            makingChargeType: s.makingChargeType,
            makingChargeValue: Number(s.makingChargeValue),
            defaultWastagePercent: Number(s.defaultWastagePercent ?? 0),
            enableGovtVat: Boolean(s.enableGovtVat),
            govtVatRate: Number(s.govtVatRate),
            enableSplitTax: Boolean(s.enableSplitTax),
            makingChargeTaxRate: Number(s.makingChargeTaxRate ?? 0),
            vatPricingMode: s.vatPricingMode,
            effectiveDate:
              s.effectiveDate ?? new Date().toISOString().slice(0, 10),
            circularNote: s.circularNote ?? '',
            currencySymbol: s.currencySymbol ?? '',
            rateSourceLabel: s.rateSourceLabel ?? 'Market',
            taxLabel: s.taxLabel ?? 'Tax / VAT',
            quoteUnit: (s.quoteUnit as QuoteUnit) ?? 'bhori',
            enableRateHistory: s.enableRateHistory ?? true,
            allowedCurrencies: s.allowedCurrencies ?? '',
          });
          if (s.quoteUnit === 'bhori') setCalcTab('bangla');
        }
      } catch (err: any) {
        if (mounted) {
          notify(
            `Failed to load metal rates: ${err?.message ?? err}`,
            'error',
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const availableCurrencies = Array.from(
    new Set(rates.map((r) => r.currencyCode)),
  ).sort();

  const visibleRates =
    currencyFilter === 'ALL'
      ? rates
      : rates.filter((r) => r.currencyCode === currencyFilter);

  const updateRateByIndex = (targetRow: MetalRateRow, nextGram: number) => {
    setRates((prev) =>
      prev.map((row) =>
        row.metalType === targetRow.metalType &&
        row.purity === targetRow.purity &&
        row.currencyCode === targetRow.currencyCode
          ? deriveRowFromGram(row, nextGram)
          : row,
      ),
    );
  };

  const loadSettingsForCurrency = async (scope: string) => {
    try {
      const res: any = await api.query(GET_SETTINGS_BY_CURRENCY as any, {
        currencyCode: scope === 'GLOBAL' ? undefined : scope,
      });
      const s = res?.jewelleryPriceSettings;
      if (s) {
        setSettings({
          makingChargeType: s.makingChargeType,
          makingChargeValue: Number(s.makingChargeValue),
          defaultWastagePercent: Number(s.defaultWastagePercent ?? 0),
          enableGovtVat: Boolean(s.enableGovtVat),
          govtVatRate: Number(s.govtVatRate),
          enableSplitTax: Boolean(s.enableSplitTax),
          makingChargeTaxRate: Number(s.makingChargeTaxRate ?? 0),
          vatPricingMode: s.vatPricingMode,
          effectiveDate:
            s.effectiveDate ?? new Date().toISOString().slice(0, 10),
          circularNote: s.circularNote ?? '',
          currencySymbol: s.currencySymbol ?? '',
          rateSourceLabel: s.rateSourceLabel ?? 'Market',
          taxLabel: s.taxLabel ?? 'Tax / VAT',
          quoteUnit: (s.quoteUnit as QuoteUnit) ?? 'bhori',
          enableRateHistory: s.enableRateHistory ?? true,
          allowedCurrencies: s.allowedCurrencies ?? '',
        });
      }
    } catch (err: any) {
      notify(`Failed to load settings: ${err?.message ?? err}`, 'error');
    }
  };

  const handleExportHistoryCsv = () => {
    if (historyRows.length === 0) {
      notify('No history rows to export.', 'error');
      return;
    }
    const headers = [
      'Recorded At',
      'Metal',
      'Purity',
      'Currency',
      'Previous Rate/g',
      'New Rate/g',
      'Delta/g',
      'Change %',
      'Effective Date',
      'Circular Note',
      'User ID',
    ];
    const csvEscape = (v: unknown) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(csvEscape).join(','),
      ...historyRows.map((r) =>
        [
          new Date(r.createdAt).toISOString(),
          r.metalType,
          r.purity,
          r.currencyCode,
          r.previousRatePerGram ?? '',
          r.newRatePerGram,
          r.deltaPerGram,
          r.changePercent ?? '',
          r.effectiveDate ?? '',
          r.circularNote ?? '',
          r.changedByUserId ?? '',
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metal-rate-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${historyRows.length} history row(s) to CSV.`, 'success');
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const changedRates = rates.filter((r) => {
        const key = `${r.currencyCode}-${r.metalType}-${r.purity}`;
        const prev = savedRatesSnapshot[key];
        return prev === undefined || Math.abs(Number(r.ratePerGram) - prev) > 0.00001;
      });

      // ±10% typo guardrail before committing large rate swings
      const largeChanges = changedRates.filter((r) => {
        const key = `${r.currencyCode}-${r.metalType}-${r.purity}`;
        const prev = savedRatesSnapshot[key];
        if (!prev || prev <= 0) return false;
        return Math.abs(Number(r.ratePerGram) - prev) / prev >= 0.1;
      });
      if (largeChanges.length > 0 && typeof window !== 'undefined') {
        const summary = largeChanges
          .map((r) => {
            const key = `${r.currencyCode}-${r.metalType}-${r.purity}`;
            const prev = savedRatesSnapshot[key];
            const pct = (((Number(r.ratePerGram) - prev) / prev) * 100).toFixed(1);
            return `• ${r.currencyCode} ${r.metalType} ${r.purity}: ${prev} → ${r.ratePerGram} (${pct}%)`;
          })
          .join('\n');
        const confirmed = window.confirm(
          `Large rate change detected (≥10%):\n\n${summary}\n\nContinue saving?`,
        );
        if (!confirmed) {
          setSaving(false);
          return;
        }
      }

      if (changedRates.length > 0) {
        const rateInputs = changedRates.map((r) => ({
          metalType: r.metalType,
          purity: r.purity,
          displayName: r.displayName,
          purityLabel: r.purityLabel,
          ratePerGram: Number(r.ratePerGram),
          currencyCode: r.currencyCode,
          effectiveDate: settings.effectiveDate,
          circularNote: settings.circularNote,
          isActive: r.isActive,
        }));
        const res: any = await api.mutate(BULK_UPDATE_RATES as any, {
          input: rateInputs,
        });
        if (res?.bulkUpdateMetalRates) {
          const updatedMap = new Map<string, MetalRateRow>();
          for (const u of res.bulkUpdateMetalRates as MetalRateRow[]) {
            updatedMap.set(`${u.currencyCode}-${u.metalType}-${u.purity}`, u);
          }
          setRates((prev) =>
            prev.map((row) => {
              const key = `${row.currencyCode}-${row.metalType}-${row.purity}`;
              return updatedMap.get(key) ?? row;
            }),
          );
          setSavedRatesSnapshot((prev) => {
            const next = { ...prev };
            for (const u of res.bulkUpdateMetalRates as MetalRateRow[]) {
              next[`${u.currencyCode}-${u.metalType}-${u.purity}`] = Number(
                u.ratePerGram,
              );
            }
            return next;
          });
        }
      }
      await api.mutate(UPDATE_SETTINGS as any, {
        input: {
          currencyCode:
            settingsCurrency === 'GLOBAL' ? null : settingsCurrency,
          makingChargeType: settings.makingChargeType,
          makingChargeValue: Number(settings.makingChargeValue),
          defaultWastagePercent: Number(settings.defaultWastagePercent),
          enableGovtVat: settings.enableGovtVat,
          govtVatRate: Number(settings.govtVatRate),
          enableSplitTax: settings.enableSplitTax,
          makingChargeTaxRate: Number(settings.makingChargeTaxRate),
          vatPricingMode: settings.vatPricingMode,
          effectiveDate: settings.effectiveDate,
          circularNote: settings.circularNote,
          currencySymbol: settings.currencySymbol,
          rateSourceLabel: settings.rateSourceLabel,
          taxLabel: settings.taxLabel,
          quoteUnit: settings.quoteUnit,
          enableRateHistory: settings.enableRateHistory,
          allowedCurrencies: settings.allowedCurrencies.trim() || null,
        },
      });
      let syncMsg = '';
      if (changedRates.length > 0 && autoSyncOnSave) {
        try {
          const syncRes: any = await api.mutate(QUEUE_CATALOG_SYNC as any, {
            dryRun: false,
          });
          if (syncRes?.queueJewelleryCatalogSync?.id) {
            syncMsg = ` Catalog sync queued (Job #${syncRes.queueJewelleryCatalogSync.id}).`;
          }
        } catch {
          syncMsg = ' (Auto-sync could not be queued.)';
        }
      }
      notify(
        changedRates.length > 0
          ? `Saved ${changedRates.length} changed rate${changedRates.length === 1 ? '' : 's'} and settings.${syncMsg}`
          : 'Saved pricing settings (no rate values changed).',
        'success',
      );
    } catch (err: any) {
      notify(`Save failed: ${err?.message ?? err}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDryRunSync = async () => {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res: any = await api.mutate(SYNC_CATALOG_DRY_RUN as any, {
        dryRun: true,
      });
      if (res?.syncJewelleryCatalogPrices) {
        setSyncPreview(res.syncJewelleryCatalogPrices);
        notify(
          `Dry run complete: ${res.syncJewelleryCatalogPrices.totalUpdated} of ${res.syncJewelleryCatalogPrices.totalScanned} variants would update.`,
          'success',
        );
      }
    } catch (err: any) {
      notify(`Dry run failed: ${err?.message ?? err}`, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleQueueSync = async () => {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res: any = await api.mutate(QUEUE_CATALOG_SYNC as any, {
        dryRun: false,
      });
      const job = res?.queueJewelleryCatalogSync;
      notify(
        job
          ? `Background catalog sync queued (Job #${job.id}, state: ${job.state}).`
          : 'Background catalog sync job queued.',
        'success',
      );
    } catch (err: any) {
      notify(`Failed to queue sync job: ${err?.message ?? err}`, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const copyGrams = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(calculatedGrams.toFixed(3));
      notify(`Copied ${calculatedGrams.toFixed(3)} g to clipboard.`, 'success');
    }
  };

  const secondaryHeader =
    settings.quoteUnit === 'ten_gram'
      ? 'Rate / 10g'
      : settings.quoteUnit === 'poun'
        ? 'Rate / Poun (8g)'
        : settings.quoteUnit === 'tola'
          ? 'Rate / Tola'
          : settings.quoteUnit === 'troy_oz'
            ? 'Rate / Troy Oz'
            : 'Rate / Bhori';

  return (
    <Page pageId="jewellery-prices">
      <PageTitle>{settings.rateSourceLabel} Metal Rates &amp; Pricing</PageTitle>
      <PageActionBar>
        <Button
          variant="outline"
          onClick={handleDryRunSync}
          disabled={loading || syncing}
        >
          Preview Sync
        </Button>
        <Button
          variant="outline"
          onClick={handleQueueSync}
          disabled={loading || syncing}
        >
          Queue Catalog Sync
        </Button>
        <Button onClick={handleSaveAll} disabled={loading || saving}>
          {saving ? 'Saving…' : 'Save Rates & Settings'}
        </Button>
      </PageActionBar>

      <PageLayout>
        <FullWidthPageBlock blockId="jewellery-prices-content">
          <div className="flex flex-col gap-6">
            {/* Section Tabs */}
            <div className="border-b border-border">
              <nav
                className="flex items-center gap-6 overflow-x-auto"
                aria-label="Jewellery pricing sections"
              >
                {TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      title={tab.description}
                      aria-current={isActive ? 'page' : undefined}
                      className={`inline-flex shrink-0 items-center border-b-2 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'border-primary text-foreground'
                          : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {statusMessage && (
              <div
                className={`flex items-center justify-between rounded-md border px-4 py-2.5 text-sm ${
                  statusTone === 'error'
                    ? 'border-destructive/40 bg-destructive/10 text-destructive'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <span>{statusMessage}</span>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  className="ml-4 text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {loading ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
                Loading jewellery metal rates…
              </div>
            ) : (
              <>
                {activeTab === 'rates' && (
                  <div className="space-y-6">
                    {/* Source & Unit Metadata Card */}
                    <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Market Rate Source
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Edit Gram or {secondaryHeader.replace('Rate / ', '')}{' '}
                          values below to auto-sync both columns in real time.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <label className={labelClassName}>
                          Effective Date
                          <input
                            type="date"
                            className={inputClassName}
                            value={settings.effectiveDate}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                effectiveDate: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          Rate Source Label
                          <input
                            type="text"
                            className={inputClassName}
                            value={settings.rateSourceLabel}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                rateSourceLabel: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          Quote Unit
                          <select
                            className={inputClassName}
                            value={settings.quoteUnit}
                            onChange={(e) => {
                              const nextUnit = e.target.value as QuoteUnit;
                              setSettings({
                                ...settings,
                                quoteUnit: nextUnit,
                              });
                              // Sync Weight Converter tab & unit
                              if (nextUnit === 'bhori') {
                                setCalcTab('bangla');
                              } else {
                                setCalcTab('global');
                                setGlobalUnit(nextUnit);
                              }
                              // Auto-switch Currency filter if matching regional currency exists
                              const unitCurrencyMap: Partial<
                                Record<QuoteUnit, string>
                              > = {
                                bhori: 'BDT',
                                ten_gram: 'INR',
                                troy_oz: 'USD',
                              };
                              const targetCurrency = unitCurrencyMap[nextUnit];
                              if (
                                targetCurrency &&
                                availableCurrencies.includes(targetCurrency)
                              ) {
                                setCurrencyFilter(targetCurrency);
                              }
                            }}
                          >
                            <option value="bhori">Bhori (11.664 g — BD)</option>
                            <option value="tola">
                              Tola (11.6638 g — PK / NP / IN)
                            </option>
                            <option value="ten_gram">10 Grams (India)</option>
                            <option value="poun">
                              Poun / Sovereign (8 g — LK)
                            </option>
                            <option value="troy_oz">
                              Troy Ounce (31.103 g — Global)
                            </option>
                          </select>
                        </label>
                        <label className={labelClassName}>
                          Display Symbol
                          <input
                            type="text"
                            className={inputClassName}
                            value={
                              currencyFilter !== 'ALL'
                                ? getCurrencySymbol(
                                    currencyFilter,
                                    settings.currencySymbol,
                                  )
                                : settings.currencySymbol
                            }
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                currencySymbol: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                      <label className={labelClassName}>
                        Circular / Market Reference Note
                        <input
                          type="text"
                          className={inputClassName}
                          value={settings.circularNote}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              circularNote: e.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input accent-primary"
                          checked={autoSyncOnSave}
                          onChange={(e) => setAutoSyncOnSave(e.target.checked)}
                        />
                        <span>
                          Auto-queue catalog price sync when rate values change
                        </span>
                      </label>
                    </div>

                    {/* Multi-currency Filter & Live Rates Table */}
                    <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
                        <div>
                          <h2 className="text-base font-semibold text-foreground">
                            Live Metal Rates
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            {visibleRates.length} rate
                            {visibleRates.length === 1 ? '' : 's'} shown
                            {syncPreview
                              ? ` • Last preview: scanned ${syncPreview.totalScanned}, would update ${syncPreview.totalUpdated}, skipped ${syncPreview.skipped}`
                              : ''}
                          </p>
                        </div>
                        {availableCurrencies.length > 1 && (
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor="jewellery-currency-filter"
                              className="text-xs font-medium text-muted-foreground"
                            >
                              Currency
                            </label>
                            <select
                              id="jewellery-currency-filter"
                              value={currencyFilter}
                              onChange={(e) =>
                                setCurrencyFilter(e.target.value)
                              }
                              className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            >
                              <option value="ALL">All Currencies</option>
                              {availableCurrencies.map((code) => (
                                <option key={code} value={code}>
                                  {code}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                              <th className="px-6 py-3">Metal / Karat</th>
                              <th className="px-4 py-3">Currency</th>
                              <th className="px-6 py-3 text-right">
                                Rate / Gram
                              </th>
                              <th className="px-2 py-3 text-center">⇄</th>
                              <th className="px-6 py-3 text-right">
                                {secondaryHeader}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {visibleRates.map((row) => {
                              const round2 = (n: number) =>
                                Math.round(n * 100) / 100;
                              const secondaryVal =
                                settings.quoteUnit === 'ten_gram'
                                  ? round2(row.ratePerGram * TEN_GRAMS)
                                  : settings.quoteUnit === 'poun'
                                    ? round2(row.ratePerGram * POUN_TO_GRAM)
                                    : settings.quoteUnit === 'tola'
                                      ? round2(row.ratePerGram * TOLA_TO_GRAM)
                                      : settings.quoteUnit === 'troy_oz'
                                        ? round2(
                                            row.ratePerGram * TROY_OZ_TO_GRAM,
                                          )
                                        : round2(
                                            row.ratePerGram * BHORI_TO_GRAM,
                                          );

                              const onSecondaryChange = (val: number) => {
                                const factor =
                                  settings.quoteUnit === 'ten_gram'
                                    ? TEN_GRAMS
                                    : settings.quoteUnit === 'poun'
                                      ? POUN_TO_GRAM
                                      : settings.quoteUnit === 'tola'
                                        ? TOLA_TO_GRAM
                                        : settings.quoteUnit === 'troy_oz'
                                          ? TROY_OZ_TO_GRAM
                                          : BHORI_TO_GRAM;
                                const nextGram =
                                  Math.round((val / factor) * 10000) / 10000;
                                updateRateByIndex(row, nextGram);
                              };

                              return (
                                <tr
                                  key={`${row.currencyCode}-${row.metalType}-${row.purity}`}
                                  className="transition-colors hover:bg-muted/30"
                                >
                                  <td className="px-6 py-3">
                                    <div className="font-medium text-foreground">
                                      {row.displayName}
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                      {row.purityLabel}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                                      <span>
                                        {getCurrencySymbol(row.currencyCode)}
                                      </span>
                                      <span>{row.currencyCode}</span>
                                    </span>
                                  </td>
                                  <td className="px-6 py-3 text-right">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={row.ratePerGram}
                                      onChange={(e) =>
                                        updateRateByIndex(
                                          row,
                                          Number(e.target.value),
                                        )
                                      }
                                      className="ml-auto w-36 rounded-md border border-input bg-background px-3 py-1.5 text-right text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                    />
                                  </td>
                                  <td className="px-2 py-3 text-center text-muted-foreground">
                                    ⇄
                                  </td>
                                  <td className="px-6 py-3 text-right">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={secondaryVal}
                                      onChange={(e) =>
                                        onSecondaryChange(
                                          Number(e.target.value),
                                        )
                                      }
                                      className="ml-auto w-36 rounded-md border border-input bg-background px-3 py-1.5 text-right text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'history' && (
                  <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Metal Rate Change History
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Immutable log recorded automatically whenever rates,
                          effective dates, or circular notes change.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Filter history by currency"
                          value={historyCurrency}
                          onChange={(e) => setHistoryCurrency(e.target.value)}
                          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                          <option value="ALL">All Currencies</option>
                          {availableCurrencies.map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Filter history by metal"
                          value={historyMetal}
                          onChange={(e) => setHistoryMetal(e.target.value)}
                          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                          <option value="ALL">All Metals</option>
                          <option value="Gold">Gold</option>
                          <option value="Silver">Silver</option>
                          <option value="Platinum">Platinum</option>
                          <option value="Palladium">Palladium</option>
                        </select>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleExportHistoryCsv}
                          disabled={historyLoading || historyRows.length === 0}
                        >
                          Export CSV
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void loadHistory()}
                          disabled={historyLoading}
                        >
                          Refresh
                        </Button>
                      </div>
                    </div>

                    {!historyLoading && historyRows.length >= 2 && (() => {
                      const ordered = [...historyRows].reverse();
                      const values = ordered.map((r) => Number(r.newRatePerGram));
                      const min = Math.min(...values);
                      const max = Math.max(...values);
                      const range = max - min || 1;
                      const width = 760;
                      const height = 110;
                      const pad = 16;
                      const points = ordered
                        .map((r, i) => {
                          const x =
                            pad +
                            (i / Math.max(ordered.length - 1, 1)) *
                              (width - pad * 2);
                          const y =
                            height -
                            pad -
                            ((Number(r.newRatePerGram) - min) / range) *
                              (height - pad * 2);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      return (
                        <div className="border-b border-border bg-muted/20 px-6 py-4">
                          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                            <span>
                              Rate Trend ({ordered.length} data points)
                            </span>
                            <span>
                              Min: {min.toFixed(2)} • Max: {max.toFixed(2)} / g
                            </span>
                          </div>
                          <svg
                            viewBox={`0 0 ${width} ${height}`}
                            className="h-28 w-full"
                            role="img"
                            aria-label="Metal rate trend chart"
                          >
                            <polyline
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="text-primary"
                              points={points}
                            />
                            {ordered.map((r, i) => {
                              const x =
                                pad +
                                (i / Math.max(ordered.length - 1, 1)) *
                                  (width - pad * 2);
                              const y =
                                height -
                                pad -
                                ((Number(r.newRatePerGram) - min) / range) *
                                  (height - pad * 2);
                              return (
                                <circle
                                  key={r.id}
                                  cx={x}
                                  cy={y}
                                  r="3.5"
                                  className="fill-primary"
                                >
                                  <title>{`${r.currencyCode} ${r.metalType} ${r.purity}: ${r.newRatePerGram}/g (${new Date(r.createdAt).toLocaleString()})`}</title>
                                </circle>
                              );
                            })}
                          </svg>
                        </div>
                      );
                    })()}

                    {historyLoading ? (
                      <div className="p-8 text-center text-sm text-muted-foreground">
                        Loading rate history…
                      </div>
                    ) : historyRows.length === 0 ? (
                      <div className="p-8 text-center text-sm text-muted-foreground">
                        No rate changes recorded yet. Update a rate in the Metal
                        Rates tab and save to create the first entry.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                              <th className="px-6 py-3">Recorded At</th>
                              <th className="px-4 py-3">Metal / Purity</th>
                              <th className="px-4 py-3">Currency</th>
                              <th className="px-4 py-3 text-right">
                                Previous / g
                              </th>
                              <th className="px-4 py-3 text-right">New / g</th>
                              <th className="px-4 py-3 text-right">Change</th>
                              <th className="px-4 py-3">Effective Date</th>
                              <th className="px-6 py-3">Note / User</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {historyRows.map((row) => {
                              const isInitial =
                                row.previousRatePerGram === null ||
                                row.previousRatePerGram === undefined;
                              const isUp = row.deltaPerGram > 0;
                              const isDown = row.deltaPerGram < 0;
                              return (
                                <tr
                                  key={row.id}
                                  className="transition-colors hover:bg-muted/30"
                                >
                                  <td className="px-6 py-3 text-xs text-muted-foreground whitespace-nowrap">
                                    {new Date(row.createdAt).toLocaleString()}
                                  </td>
                                  <td className="px-4 py-3 font-medium text-foreground">
                                    {row.metalType} • {row.purity}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                                      <span>
                                        {getCurrencySymbol(row.currencyCode)}
                                      </span>
                                      <span>{row.currencyCode}</span>
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right text-muted-foreground">
                                    {isInitial
                                      ? '—'
                                      : Number(
                                          row.previousRatePerGram,
                                        ).toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3 text-right font-medium text-foreground">
                                    {Number(row.newRatePerGram).toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3 text-right whitespace-nowrap">
                                    {isInitial ? (
                                      <span className="text-xs text-muted-foreground">
                                        Initial
                                      </span>
                                    ) : (
                                      <span
                                        className={`text-xs font-medium ${
                                          isUp
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : isDown
                                              ? 'text-destructive'
                                              : 'text-muted-foreground'
                                        }`}
                                      >
                                        {isUp ? '+' : ''}
                                        {Number(row.deltaPerGram).toFixed(2)}
                                        {row.changePercent !== null &&
                                        row.changePercent !== undefined
                                          ? ` (${isUp ? '+' : ''}${Number(row.changePercent).toFixed(2)}%)`
                                          : ''}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                                    {row.effectiveDate ?? '—'}
                                  </td>
                                  <td className="px-6 py-3 text-xs text-muted-foreground">
                                    <div>{row.circularNote || '—'}</div>
                                    {row.changedByUserId && (
                                      <div className="opacity-70">
                                        User #{row.changedByUserId}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'variants' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
                        <div>
                          <h2 className="text-base font-semibold text-foreground">
                            Jewellery Variant Assignment
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            Only variants marked as Jewellery use dynamic metal
                            pricing. Purity options are strictly filtered by
                            metal type.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Search name, SKU, metal..."
                            value={variantSearch}
                            onChange={(e) => setVariantSearch(e.target.value)}
                            className="w-56 rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          />
                          <Button
                            size="sm"
                            variant={
                              variantFilter === 'jewellery'
                                ? 'default'
                                : 'outline'
                            }
                            onClick={() => setVariantFilter('jewellery')}
                          >
                            Jewellery Only
                          </Button>
                          <Button
                            size="sm"
                            variant={
                              variantFilter === 'all' ? 'default' : 'outline'
                            }
                            onClick={() => setVariantFilter('all')}
                          >
                            All Variants
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void loadVariants()}
                            disabled={variantsLoading}
                          >
                            Refresh
                          </Button>
                        </div>
                      </div>

                      {variantsLoading ? (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                          Loading product variants…
                        </div>
                      ) : filteredVariants.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                          {variantFilter === 'jewellery'
                            ? 'No variants are marked as jewellery yet. Switch to "All Variants" to opt in a product variant.'
                            : 'No matching variants found.'}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-sm">
                            <thead>
                              <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                                <th className="px-6 py-3">Variant / SKU</th>
                                <th className="px-4 py-3">Category</th>
                                <th className="px-4 py-3">Metal &amp; Purity</th>
                                <th className="px-4 py-3 text-right">
                                  Net Weight (g)
                                </th>
                                <th className="px-4 py-3 text-right">
                                  Current Price
                                </th>
                                <th className="px-6 py-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {filteredVariants.map((v) => {
                                const cf = v.customFields ?? {};
                                const isJewellery = Boolean(cf.isJewellery);
                                return (
                                  <tr
                                    key={v.id}
                                    className="transition-colors hover:bg-muted/30"
                                  >
                                    <td className="px-6 py-3">
                                      <div className="font-medium text-foreground">
                                        {v.name}
                                      </div>
                                      <div className="text-xs text-muted-foreground">
                                        {v.sku}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <span
                                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                                          isJewellery
                                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                            : 'border-border bg-muted text-muted-foreground'
                                        }`}
                                      >
                                        {isJewellery
                                          ? 'Jewellery'
                                          : 'Standard / Apparel'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-foreground">
                                      {isJewellery && cf.metalType
                                        ? `${cf.metalType} • ${cf.goldPurity ?? '—'}`
                                        : '—'}
                                    </td>
                                    <td className="px-4 py-3 text-right text-foreground">
                                      {isJewellery && cf.netWeightGrams
                                        ? `${cf.netWeightGrams} g`
                                        : '—'}
                                    </td>
                                    <td className="px-4 py-3 text-right text-foreground">
                                      {v.currencyCode}{' '}
                                      {(v.priceWithTax / 100).toFixed(2)}
                                    </td>
                                    <td className="px-6 py-3 text-right">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => openVariantEditor(v)}
                                      >
                                        {isJewellery ? 'Edit' : 'Assign'}
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {editingVariant && (
                      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-xs">
                        <div className="w-full max-w-2xl rounded-xl border border-border bg-card p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
                          <div className="flex items-start justify-between border-b border-border pb-3">
                            <div>
                              <h3 className="text-base font-semibold text-foreground">
                                {editingWasJewellery
                                  ? 'Edit Jewellery Specifications'
                                  : 'Assign Variant to Jewellery'}
                              </h3>
                              <p className="text-xs text-muted-foreground">
                                {editingVariant.name} ({editingVariant.sku})
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingVariant(null)}
                            >
                              Close
                            </Button>
                          </div>

                          <div className="space-y-4">
                            <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm cursor-pointer">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                                checked={variantForm.isJewellery}
                                onChange={(e) =>
                                  setVariantForm({
                                    ...variantForm,
                                    isJewellery: e.target.checked,
                                  })
                                }
                              />
                              <span>
                                <span className="font-medium text-foreground block">
                                  Enable Jewellery Pricing
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  When unchecked, all metal fields are cleared
                                  and this variant uses standard Vendure /
                                  tailoring pricing.
                                </span>
                              </span>
                            </label>

                            {!editingWasJewellery && variantForm.isJewellery && (
                              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                                Warning: Enabling this switches{' '}
                                <strong>{editingVariant.name}</strong> from
                                standard/apparel pricing to live precious-metal
                                pricing. Confirm this is a jewellery item.
                              </div>
                            )}

                            {variantForm.isJewellery && (
                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <label className={labelClassName}>
                                  Metal Type *
                                  <select
                                    className={inputClassName}
                                    value={variantForm.metalType}
                                    onChange={(e) => {
                                      const nextMetal = e.target
                                        .value as MetalType;
                                      setVariantForm({
                                        ...variantForm,
                                        metalType: nextMetal,
                                        goldPurity:
                                          METAL_PURITIES[nextMetal][0],
                                      });
                                    }}
                                  >
                                    {(
                                      Object.keys(METAL_PURITIES) as MetalType[]
                                    ).map((m) => (
                                      <option key={m} value={m}>
                                        {m}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className={labelClassName}>
                                  Purity / Karat *
                                  <select
                                    className={inputClassName}
                                    value={variantForm.goldPurity}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        goldPurity: e.target.value,
                                      })
                                    }
                                  >
                                    {METAL_PURITIES[variantForm.metalType].map(
                                      (p) => (
                                        <option key={p} value={p}>
                                          {p}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </label>

                                <label className={labelClassName}>
                                  Net Metal Weight (g) *
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0.001"
                                    required
                                    className={inputClassName}
                                    value={variantForm.netWeightGrams}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        netWeightGrams: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  Gross Weight
                                  <input
                                    type="text"
                                    placeholder="e.g. 12.50 g"
                                    className={inputClassName}
                                    value={variantForm.grossWeight}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        grossWeight: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  Stone Weight
                                  <input
                                    type="text"
                                    placeholder="e.g. 0.85 g"
                                    className={inputClassName}
                                    value={variantForm.stoneWeight}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        stoneWeight: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  Stone Value (minor units)
                                  <input
                                    type="number"
                                    min="0"
                                    className={inputClassName}
                                    value={variantForm.stoneValue}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        stoneValue: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  Wastage / VA (%)
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    placeholder="Default setting"
                                    className={inputClassName}
                                    value={variantForm.wastagePercent}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        wastagePercent: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  Custom Making (minor units)
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="Default setting"
                                    className={inputClassName}
                                    value={variantForm.customMakingCharge}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        customMakingCharge: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={labelClassName}>
                                  HSN / Tariff Code
                                  <input
                                    type="text"
                                    placeholder="e.g. 7113"
                                    className={inputClassName}
                                    value={variantForm.hsnCode}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        hsnCode: e.target.value,
                                      })
                                    }
                                  />
                                </label>

                                <label className={`${labelClassName} sm:col-span-3`}>
                                  Hallmark Certificate No.
                                  <input
                                    type="text"
                                    className={inputClassName}
                                    value={variantForm.hallmarkCert}
                                    onChange={(e) =>
                                      setVariantForm({
                                        ...variantForm,
                                        hallmarkCert: e.target.value,
                                      })
                                    }
                                  />
                                </label>
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditingVariant(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                disabled={savingVariant}
                                onClick={() => void handleSaveVariantSpecs()}
                              >
                                {savingVariant ? 'Saving…' : 'Save Variant'}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'settings' && (
                  <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Making Charge, Wastage &amp; {settings.taxLabel}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Configure rules globally or override them per market
                          currency (e.g. BD 5% VAT inclusive vs IN 3% GST
                          exclusive + 5% making tax).
                        </p>
                      </div>
                      <select
                        aria-label="Select currency scope for pricing settings"
                        value={settingsCurrency}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSettingsCurrency(next);
                          void loadSettingsForCurrency(next);
                        }}
                        className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <option value="GLOBAL">Global Default</option>
                        {(availableCurrencies.length > 0
                          ? availableCurrencies
                          : ['BDT', 'INR', 'USD']
                        ).map((code) => (
                          <option key={code} value={code}>
                            {getCurrencySymbol(code)} {code} Rules
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <label className={labelClassName}>
                        Making Charge Method
                        <select
                          className={inputClassName}
                          value={settings.makingChargeType}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              makingChargeType: e.target
                                .value as SettingsState['makingChargeType'],
                            })
                          }
                        >
                          <option value="percentage">% of Metal Value</option>
                          <option value="fixed_per_gram">Fixed per Gram</option>
                          <option value="fixed_per_bhori">
                            Fixed per Bhori
                          </option>
                        </select>
                      </label>
                      <label className={labelClassName}>
                        Default Making Value
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          className={inputClassName}
                          value={settings.makingChargeValue}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              makingChargeValue: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <label className={labelClassName}>
                        Default Wastage / VA (%)
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          className={inputClassName}
                          value={settings.defaultWastagePercent}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              defaultWastagePercent: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="border-t border-border pt-6 space-y-4">
                      <div className="flex flex-wrap items-center gap-6 text-sm">
                        <label className="inline-flex items-center gap-2 text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-input accent-primary"
                            checked={settings.enableGovtVat}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                enableGovtVat: e.target.checked,
                              })
                            }
                          />
                          <span>Enable {settings.taxLabel}</span>
                        </label>
                        <label className="inline-flex items-center gap-2 text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-input accent-primary"
                            checked={settings.enableSplitTax}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                enableSplitTax: e.target.checked,
                              })
                            }
                          />
                          <span>Split Tax (India GST)</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <label className={labelClassName}>
                          Metal Tax (%)
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            className={inputClassName}
                            value={settings.govtVatRate}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                govtVatRate: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                        {settings.enableSplitTax && (
                          <label className={labelClassName}>
                            Making Tax (%)
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              className={inputClassName}
                              value={settings.makingChargeTaxRate}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  makingChargeTaxRate: Number(e.target.value),
                                })
                              }
                            />
                          </label>
                        )}
                        <label className={labelClassName}>
                          Tax Mode
                          <select
                            className={inputClassName}
                            value={settings.vatPricingMode}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                vatPricingMode: e.target
                                  .value as SettingsState['vatPricingMode'],
                              })
                            }
                          >
                            <option value="inclusive">Tax Inclusive</option>
                            <option value="exclusive">Tax Exclusive</option>
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className={labelClassName}>
                          Tax Label
                          <input
                            type="text"
                            className={inputClassName}
                            value={settings.taxLabel}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                taxLabel: e.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>

                    {/* Rate History & Regional Currency Toggles */}
                    <div className="border-t border-border pt-6 space-y-4">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Rate History &amp; Recorded Regions
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Only actual rate value changes are recorded. Toggle
                          individual currencies off for single-region stores.
                        </p>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
                        <div>
                          <div className="text-sm font-medium text-foreground">
                            Enable Rate History Recording
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Logs previous/new rate per gram, delta, and user
                            whenever a metal rate changes.
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={settings.enableRateHistory}
                          onClick={() =>
                            setSettings({
                              ...settings,
                              enableRateHistory: !settings.enableRateHistory,
                            })
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            settings.enableRateHistory
                              ? 'bg-primary'
                              : 'bg-muted-foreground/30'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${
                              settings.enableRateHistory
                                ? 'translate-x-5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {(() => {
                        const knownCurrencies =
                          availableCurrencies.length > 0
                            ? availableCurrencies
                            : ['BDT', 'INR', 'USD'];
                        const activeList = settings.allowedCurrencies
                          .split(',')
                          .map((c) => c.trim().toUpperCase())
                          .filter(Boolean);
                        const isAll = activeList.length === 0;
                        const isCurrencyOn = (code: string) =>
                          isAll || activeList.includes(code);

                        const toggleCurrency = (code: string) => {
                          const current = isAll
                            ? [...knownCurrencies]
                            : [...activeList];
                          const exists = current.includes(code);
                          const next = exists
                            ? current.filter((c) => c !== code)
                            : [...current, code];
                          if (next.length === 0) {
                            return; // Keep at least one currency enabled when restricting
                          }
                          setSettings({
                            ...settings,
                            allowedCurrencies:
                              next.length === knownCurrencies.length
                                ? ''
                                : next.join(','),
                          });
                        };

                        return (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-foreground">
                                Currencies to Record (allowedCurrencies)
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {isAll
                                  ? 'All currencies enabled'
                                  : `Recording: ${activeList.join(', ')}`}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              {knownCurrencies.map((code) => {
                                const enabled = isCurrencyOn(code);
                                return (
                                  <div
                                    key={code}
                                    className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-2.5"
                                  >
                                    <span className="text-sm font-medium text-foreground">
                                      {code}
                                    </span>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={enabled}
                                      aria-label={`Record ${code} rate history`}
                                      disabled={!settings.enableRateHistory}
                                      onClick={() => toggleCurrency(code)}
                                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                        enabled
                                          ? 'bg-primary'
                                          : 'bg-muted-foreground/30'
                                      }`}
                                    >
                                      <span
                                        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-background shadow-sm transition-transform ${
                                          enabled
                                            ? 'translate-x-4'
                                            : 'translate-x-0'
                                        }`}
                                      />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {activeTab === 'converter' && (
                  <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          Weight Converter
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Calculate net metal weight in grams for product
                          variants.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant={calcTab === 'global' ? 'default' : 'outline'}
                          onClick={() => setCalcTab('global')}
                        >
                          Global / IN
                        </Button>
                        <Button
                          size="sm"
                          variant={calcTab === 'bangla' ? 'default' : 'outline'}
                          onClick={() => setCalcTab('bangla')}
                        >
                          Bhori (BD)
                        </Button>
                      </div>
                    </div>

                    {calcTab === 'global' ? (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className={labelClassName}>
                          Value
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className={inputClassName}
                            value={globalWeight}
                            onChange={(e) =>
                              setGlobalWeight(
                                Math.max(0, Number(e.target.value)),
                              )
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          Unit
                          <select
                            className={inputClassName}
                            value={globalUnit}
                            onChange={(e) =>
                              setGlobalUnit(e.target.value as GlobalUnit)
                            }
                          >
                            {(Object.keys(UNIT_FACTORS) as GlobalUnit[]).map(
                              (u) => (
                                <option key={u} value={u}>
                                  {UNIT_FACTORS[u].label}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <label className={labelClassName}>
                          ভরি (Bhori)
                          <input
                            type="number"
                            min="0"
                            className={inputClassName}
                            value={bhori}
                            onChange={(e) =>
                              setBhori(Math.max(0, Number(e.target.value)))
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          আনা (Ana)
                          <input
                            type="number"
                            min="0"
                            max="15"
                            className={inputClassName}
                            value={ana}
                            onChange={(e) =>
                              setAna(Math.max(0, Number(e.target.value)))
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          রতি (Rotti)
                          <input
                            type="number"
                            min="0"
                            max="5"
                            className={inputClassName}
                            value={rotti}
                            onChange={(e) =>
                              setRotti(Math.max(0, Number(e.target.value)))
                            }
                          />
                        </label>
                        <label className={labelClassName}>
                          পয়েন্ট (Point)
                          <input
                            type="number"
                            min="0"
                            max="99"
                            className={inputClassName}
                            value={point}
                            onChange={(e) =>
                              setPoint(Math.max(0, Number(e.target.value)))
                            }
                          />
                        </label>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-4">
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Calculated Net Weight
                        </div>
                        <div className="text-2xl font-semibold tracking-tight text-foreground">
                          {calculatedGrams.toFixed(3)} g
                        </div>
                      </div>
                      <Button variant="outline" onClick={copyGrams}>
                        Copy grams
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}

interface VariantJewelleryFormState {
  isJewellery: boolean;
  metalType: MetalType;
  goldPurity: string;
  netWeightGrams: string;
  grossWeight: string;
  stoneWeight: string;
  stoneValue: string;
  customMakingCharge: string;
  wastagePercent: string;
  hallmarkCert: string;
  hsnCode: string;
}

function buildInitialVariantForm(variant: VariantRow): VariantJewelleryFormState {
  const cf = variant.customFields ?? {};
  const initialMetal: MetalType =
    cf.metalType && cf.metalType in METAL_PURITIES ? cf.metalType : 'Gold';
  const validPurities = METAL_PURITIES[initialMetal];
  const initialPurity =
    cf.goldPurity && validPurities.includes(cf.goldPurity)
      ? cf.goldPurity
      : validPurities[0];

  return {
    isJewellery: Boolean(cf.isJewellery),
    metalType: initialMetal,
    goldPurity: initialPurity,
    netWeightGrams:
      cf.netWeightGrams !== undefined && cf.netWeightGrams !== null
        ? String(cf.netWeightGrams)
        : '',
    grossWeight: cf.grossWeight ?? '',
    stoneWeight: cf.stoneWeight ?? '',
    stoneValue:
      cf.stoneValue !== undefined && cf.stoneValue !== null
        ? String(cf.stoneValue)
        : '0',
    customMakingCharge:
      cf.customMakingCharge !== undefined && cf.customMakingCharge !== null
        ? String(cf.customMakingCharge)
        : '',
    wastagePercent:
      cf.wastagePercent !== undefined && cf.wastagePercent !== null
        ? String(cf.wastagePercent)
        : '',
    hallmarkCert: cf.hallmarkCert ?? '',
    hsnCode: cf.hsnCode ?? '',
  };
}

function VariantJewelleryModal({
  variant,
  form,
  setForm,
  saving,
  error,
  onClose,
  onSave,
}: {
  variant: VariantRow;
  form: VariantJewelleryFormState;
  setForm: React.Dispatch<React.SetStateAction<VariantJewelleryFormState>>;
  saving: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: () => void;
}) {
  const wasJewellery = Boolean(variant.customFields?.isJewellery);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-xl border border-border bg-card p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-border pb-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">
              {wasJewellery
                ? 'Edit Jewellery Specifications'
                : 'Assign Variant to Jewellery'}
            </h3>
            <p className="text-xs text-muted-foreground">
              {variant.name} ({variant.sku})
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>

        <div className="space-y-4">
          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
              {error}
            </div>
          )}
          <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              checked={form.isJewellery}
              onChange={(e) =>
                setForm({ ...form, isJewellery: e.target.checked })
              }
            />
            <span>
              <span className="font-medium text-foreground block">
                Enable Jewellery Pricing
              </span>
              <span className="text-xs text-muted-foreground">
                When unchecked, all metal fields are cleared and this variant
                uses standard Vendure / tailoring pricing.
              </span>
            </span>
          </label>

          {!wasJewellery && form.isJewellery && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              Warning: Enabling this switches <strong>{variant.name}</strong>{' '}
              from standard/apparel pricing to live precious-metal pricing.
              Confirm this is a jewellery item.
            </div>
          )}

          {form.isJewellery && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className={labelClassName}>
                Metal Type *
                <select
                  className={inputClassName}
                  value={form.metalType}
                  onChange={(e) => {
                    const nextMetal = e.target.value as MetalType;
                    setForm({
                      ...form,
                      metalType: nextMetal,
                      goldPurity: METAL_PURITIES[nextMetal][0],
                    });
                  }}
                >
                  {(Object.keys(METAL_PURITIES) as MetalType[]).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className={labelClassName}>
                Purity / Karat *
                <select
                  className={inputClassName}
                  value={form.goldPurity}
                  onChange={(e) =>
                    setForm({ ...form, goldPurity: e.target.value })
                  }
                >
                  {METAL_PURITIES[form.metalType].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className={labelClassName}>
                Net Metal Weight (g) *
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  className={inputClassName}
                  value={form.netWeightGrams}
                  onChange={(e) =>
                    setForm({ ...form, netWeightGrams: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                Gross Weight
                <input
                  type="text"
                  placeholder="e.g. 12.50 g"
                  className={inputClassName}
                  value={form.grossWeight}
                  onChange={(e) =>
                    setForm({ ...form, grossWeight: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                Stone Weight
                <input
                  type="text"
                  placeholder="e.g. 0.85 g"
                  className={inputClassName}
                  value={form.stoneWeight}
                  onChange={(e) =>
                    setForm({ ...form, stoneWeight: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                Stone Value (minor units)
                <input
                  type="number"
                  min="0"
                  className={inputClassName}
                  value={form.stoneValue}
                  onChange={(e) =>
                    setForm({ ...form, stoneValue: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                Wastage / VA (%)
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="Default setting"
                  className={inputClassName}
                  value={form.wastagePercent}
                  onChange={(e) =>
                    setForm({ ...form, wastagePercent: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                Custom Making (minor units)
                <input
                  type="number"
                  min="0"
                  placeholder="Default setting"
                  className={inputClassName}
                  value={form.customMakingCharge}
                  onChange={(e) =>
                    setForm({ ...form, customMakingCharge: e.target.value })
                  }
                />
              </label>

              <label className={labelClassName}>
                HSN / Tariff Code
                <input
                  type="text"
                  placeholder="e.g. 7113"
                  className={inputClassName}
                  value={form.hsnCode}
                  onChange={(e) =>
                    setForm({ ...form, hsnCode: e.target.value })
                  }
                />
              </label>

              <label className={`${labelClassName} sm:col-span-3`}>
                Hallmark Certificate No.
                <input
                  type="text"
                  className={inputClassName}
                  value={form.hallmarkCert}
                  onChange={(e) =>
                    setForm({ ...form, hallmarkCert: e.target.value })
                  }
                />
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={onSave}>
              {saving ? 'Saving…' : 'Save Variant'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductJewelleryVariantsBlock({
  context,
}: {
  context: { entity?: any };
}) {
  const productId = context.entity?.id ? String(context.entity.id) : null;
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [facetGateCode, setFacetGateCode] = useState<string | null>(null);
  const [hasJewelleryFacet, setHasJewelleryFacet] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [editingVariant, setEditingVariant] = useState<VariantRow | null>(null);
  const [form, setForm] = useState<VariantJewelleryFormState>({
    isJewellery: false,
    metalType: 'Gold',
    goldPurity: '22K',
    netWeightGrams: '',
    grossWeight: '',
    stoneWeight: '',
    stoneValue: '0',
    customMakingCharge: '',
    wastagePercent: '',
    hallmarkCert: '',
    hsnCode: '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);

  const loadProductVariants = async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const res: any = await api.query(
        GET_PRODUCT_VARIANTS_FOR_JEWELLERY as any,
        { id: productId },
      );
      const nextVariants: VariantRow[] = res?.product?.variants ?? [];
      const gateCode: string | null = res?.jewelleryFacetValueCode ?? null;
      const facetValues: Array<{ code?: string; name?: string }> =
        res?.product?.facetValues ?? [];
      setFacetGateCode(gateCode);
      setHasJewelleryFacet(
        !gateCode ||
          facetValues.some(
            (fv) =>
              fv.code?.toLowerCase() === gateCode.toLowerCase() ||
              fv.name?.toLowerCase() === gateCode.toLowerCase(),
          ) ||
          nextVariants.some((v) => Boolean(v.customFields?.isJewellery)),
      );
      setVariants(nextVariants);
    } catch (err: any) {
      setMessage({
        text: `Failed to load variants: ${err?.message ?? err}`,
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProductVariants();
  }, [productId]);

  const handleOpen = (variant: VariantRow) => {
    setMessage(null);
    setForm(buildInitialVariantForm(variant));
    setEditingVariant(variant);
  };

  const handleSave = async () => {
    if (!editingVariant) return;

    if (
      form.isJewellery &&
      (!form.netWeightGrams || Number(form.netWeightGrams) <= 0)
    ) {
      setMessage({
        text: 'Net Metal Weight (g) must be greater than 0 when Jewellery Pricing is enabled.',
        tone: 'error',
      });
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const res: any = await api.mutate(UPDATE_VARIANT_SPECS as any, {
        input: {
          productVariantId: editingVariant.id,
          isJewellery: form.isJewellery,
          metalType: form.isJewellery ? form.metalType : null,
          goldPurity: form.isJewellery ? form.goldPurity : null,
          netWeightGrams: form.isJewellery
            ? Number(form.netWeightGrams)
            : null,
          grossWeight: form.isJewellery
            ? form.grossWeight.trim() || null
            : null,
          stoneWeight: form.isJewellery
            ? form.stoneWeight.trim() || null
            : null,
          stoneValue: form.isJewellery ? Number(form.stoneValue || 0) : 0,
          customMakingCharge:
            form.isJewellery && form.customMakingCharge !== ''
              ? Number(form.customMakingCharge)
              : null,
          wastagePercent:
            form.isJewellery && form.wastagePercent !== ''
              ? Number(form.wastagePercent)
              : null,
          hallmarkCert: form.isJewellery
            ? form.hallmarkCert.trim() || null
            : null,
          hsnCode: form.isJewellery ? form.hsnCode.trim() || null : null,
        },
      });
      const breakdown = res?.updateJewelleryVariantSpecs;
      setMessage({
        text: form.isJewellery
          ? breakdown
            ? `Saved jewellery specs for "${editingVariant.name}" (live total: ${breakdown.currencyCode} ${breakdown.totalPrice}).`
            : `Saved jewellery specs for "${editingVariant.name}".`
          : `Cleared jewellery pricing for "${editingVariant.name}".`,
        tone: 'success',
      });
      setEditingVariant(null);
      await loadProductVariants();
    } catch (err: any) {
      setMessage({
        text: `Failed to save: ${err?.message ?? err}`,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!productId) return null;

  if (!loading && facetGateCode && !hasJewelleryFacet) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        Hidden for non-jewellery products. Add the{' '}
        <span className="font-medium text-foreground">{facetGateCode}</span>{' '}
        facet value to this product to manage dynamic metal pricing.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {message && (
        <div
          className={`flex items-center justify-between rounded-md border px-3 py-2 text-xs ${
            message.tone === 'error'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="ml-3 underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-4 text-xs text-muted-foreground">
          Loading variant jewellery specs…
        </div>
      ) : variants.length === 0 ? (
        <div className="py-4 text-xs text-muted-foreground">
          No variants found for this product yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-2.5">Variant / SKU</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Metal &amp; Purity</th>
                <th className="px-3 py-2.5 text-right">Net Weight (g)</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {variants.map((v) => {
                const cf = v.customFields ?? {};
                const isJewellery = Boolean(cf.isJewellery);
                return (
                  <tr
                    key={v.id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-foreground">
                        {v.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {v.sku}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                          isJewellery
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-border bg-muted text-muted-foreground'
                        }`}
                      >
                        {isJewellery ? 'Jewellery' : 'Standard / Apparel'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-foreground">
                      {isJewellery && cf.metalType
                        ? `${cf.metalType} • ${cf.goldPurity ?? '—'}`
                        : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-foreground">
                      {isJewellery && cf.netWeightGrams
                        ? `${cf.netWeightGrams} g`
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpen(v)}
                      >
                        {isJewellery ? 'Edit' : 'Assign'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editingVariant && (
        <VariantJewelleryModal
          variant={editingVariant}
          form={form}
          setForm={setForm}
          saving={saving}
          error={message?.tone === 'error' ? message.text : null}
          onClose={() => setEditingVariant(null)}
          onSave={() => void handleSave()}
        />
      )}
    </div>
  );
}

export default defineDashboardExtension({
  routes: [
    {
      path: '/jewellery-prices',
      component: JewelleryPricesPage,
      navMenuItem: {
        sectionId: 'settings',
        id: 'jewellery-prices-nav',
        title: 'Metal Rates & Pricing',
        order: 180,
      },
    },
  ],
  pageBlocks: [
    {
      id: 'product-jewellery-variants',
      title: 'Jewellery Pricing & Specs',
      description:
        'Enable dynamic metal pricing per variant. Keep OFF for apparel or fixed-price items.',
      location: {
        pageId: 'product-detail',
        column: 'main',
        position: {
          blockId: 'product-variants-table',
          order: 'after',
        },
      },
      shouldRender: (context) => {
        if (!context.entity?.id) return false;
        const facetValues: Array<{ code?: string; name?: string }> =
          context.entity?.facetValues ?? [];
        const hasJewelleryFacet = facetValues.some(
          (fv) =>
            fv.code?.toLowerCase() === 'jewellery' ||
            fv.name?.toLowerCase() === 'jewellery',
        );
        const variants: Array<{ customFields?: { isJewellery?: boolean } }> =
          context.entity?.variants ?? [];
        const hasJewelleryVariant = variants.some((v) =>
          Boolean(v.customFields?.isJewellery),
        );
        return hasJewelleryFacet || hasJewelleryVariant;
      },
      component: ProductJewelleryVariantsBlock,
    },
  ],
});
