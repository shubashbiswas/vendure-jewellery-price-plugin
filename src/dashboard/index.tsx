import React, { useEffect, useState } from 'react';
import { api, defineDashboardExtension } from '@vendure/dashboard';

const BHORI_TO_GRAM = 11.664;
const ANA_TO_GRAM = 0.729;
const ROTTI_TO_GRAM = 0.1215;
const POINT_TO_GRAM = 0.011664;
const TEN_GRAMS = 10;
const TOLA_TO_GRAM = 11.6638038;
const POUN_TO_GRAM = 8;
const TROY_OZ_TO_GRAM = 31.1034768;
const DWT_TO_GRAM = 1.55517384;
const CARAT_TO_GRAM = 0.2;

type MetalType = 'Gold' | 'Silver' | 'Platinum' | 'Palladium';
type QuoteUnit = 'bhori' | 'tola' | 'ten_gram' | 'poun' | 'troy_oz';
type GlobalUnit = 'gram' | 'ten_gram' | 'bhori' | 'tola' | 'poun' | 'troy_oz' | 'dwt' | 'carat';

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

function deriveRowFromGram(row: MetalRateRow, ratePerGram: number): MetalRateRow {
  return {
    ...row,
    ratePerGram,
    ratePer10Grams: Math.round(ratePerGram * TEN_GRAMS),
    ratePerBhori: Math.round(ratePerGram * BHORI_TO_GRAM),
    ratePerTroyOz: Math.round(ratePerGram * TROY_OZ_TO_GRAM * 100) / 100,
  };
}

function JewelleryPricesPage() {
  const [rates, setRates] = useState<MetalRateRow[]>([]);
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
  });
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [syncPreview, setSyncPreview] = useState<SyncPreview | null>(null);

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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res: any = await api.query(GET_JEWELLERY_DATA as any);
        if (!mounted) return;
        if (res?.metalRates) setRates(res.metalRates);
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
            effectiveDate: s.effectiveDate ?? new Date().toISOString().slice(0, 10),
            circularNote: s.circularNote ?? '',
            currencySymbol: s.currencySymbol ?? '',
            rateSourceLabel: s.rateSourceLabel ?? 'Market',
            taxLabel: s.taxLabel ?? 'Tax / VAT',
            quoteUnit: (s.quoteUnit as QuoteUnit) ?? 'bhori',
          });
          if (s.quoteUnit === 'bhori') setCalcTab('bangla');
        }
      } catch (err: any) {
        if (mounted) {
          setStatusMessage(`Failed to load metal rates: ${err?.message ?? err}`);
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

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const rateInputs = rates.map((r) => ({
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
        setRates(res.bulkUpdateMetalRates);
      }
      await api.mutate(UPDATE_SETTINGS as any, {
        input: {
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
        },
      });
      setStatusMessage(
        `Saved ${settings.rateSourceLabel} metal rates and pricing settings.`,
      );
    } catch (err: any) {
      setStatusMessage(`Save failed: ${err?.message ?? err}`);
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
        setStatusMessage(
          `Dry run complete: ${res.syncJewelleryCatalogPrices.totalUpdated} of ${res.syncJewelleryCatalogPrices.totalScanned} variants would update.`,
        );
      }
    } catch (err: any) {
      setStatusMessage(`Dry run failed: ${err?.message ?? err}`);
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
      setStatusMessage(
        job
          ? `Background catalog sync queued (Job #${job.id}, state: ${job.state}).`
          : 'Background catalog sync job queued.',
      );
    } catch (err: any) {
      setStatusMessage(`Failed to queue sync job: ${err?.message ?? err}`);
    } finally {
      setSyncing(false);
    }
  };

  const copyGrams = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(calculatedGrams.toFixed(3));
      setStatusMessage(`Copied ${calculatedGrams.toFixed(3)} g to clipboard.`);
    }
  };

  if (loading) {
    return <div style={{ padding: 24 }}>Loading jewellery metal rates…</div>;
  }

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
    <div style={{ padding: 24, maxWidth: 1180, margin: '0 auto', display: 'grid', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>
            {settings.rateSourceLabel} Jewellery Metal Rates &amp; Pricing Engine
          </h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 13 }}>
            Multi-currency live rates (BD / India / Global) • Edit Gram or {secondaryHeader.replace('Rate / ', '')} to auto-sync in real time.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleDryRunSync}
            disabled={syncing}
            style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
          >
            Preview Sync
          </button>
          <button
            type="button"
            onClick={handleQueueSync}
            disabled={syncing}
            style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #8f6f2c', background: '#fdf8ee', color: '#8f6f2c', fontWeight: 600, cursor: 'pointer' }}
          >
            Queue Catalog Sync
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving}
            style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#8f6f2c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
          >
            {saving ? 'Saving…' : 'Save Rates & Settings'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#f5f3ef', border: '1px solid #e2d9c5', fontSize: 13 }}>
          {statusMessage}
        </div>
      )}

      {/* Regional Header Metadata */}
      <div style={{ padding: 16, borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Effective Date
          <input
            type="date"
            value={settings.effectiveDate}
            onChange={(e) => setSettings({ ...settings, effectiveDate: e.target.value })}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontWeight: 400 }}
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Rate Source Label
          <input
            type="text"
            value={settings.rateSourceLabel}
            onChange={(e) => setSettings({ ...settings, rateSourceLabel: e.target.value })}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontWeight: 400 }}
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Quote Unit
          <select
            value={settings.quoteUnit}
            onChange={(e) => setSettings({ ...settings, quoteUnit: e.target.value as QuoteUnit })}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontWeight: 400 }}
          >
            <option value="bhori">Bhori (11.664 g — BD)</option>
            <option value="tola">Tola (11.6638 g — PK / NP / IN)</option>
            <option value="ten_gram">10 Grams (India)</option>
            <option value="poun">Poun / Sovereign (8 g — LK)</option>
            <option value="troy_oz">Troy Ounce (31.103 g — Global)</option>
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
          Display Symbol
          <input
            type="text"
            value={settings.currencySymbol}
            onChange={(e) => setSettings({ ...settings, currencySymbol: e.target.value })}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontWeight: 400 }}
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600, gridColumn: '1 / -1' }}>
          Circular / Market Reference Note
          <input
            type="text"
            value={settings.circularNote}
            onChange={(e) => setSettings({ ...settings, circularNote: e.target.value })}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontWeight: 400 }}
          />
        </label>
      </div>

      {/* Multi-currency Filter */}
      {availableCurrencies.length > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
          <span style={{ color: '#6b7280' }}>Currency:</span>
          {['ALL', ...availableCurrencies].map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setCurrencyFilter(code)}
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                border: '1px solid #d1d5db',
                background: currencyFilter === code ? '#8f6f2c' : '#fff',
                color: currencyFilter === code ? '#fff' : '#374151',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {code}
            </button>
          ))}
        </div>
      )}

      {/* Live Multi-Unit Metal Rates Table */}
      <div style={{ borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', textAlign: 'left' }}>
              <th style={{ padding: '10px 14px' }}>Metal / Karat</th>
              <th style={{ padding: '10px 10px' }}>Currency</th>
              <th style={{ padding: '10px 14px', textAlign: 'right' }}>Rate / Gram</th>
              <th style={{ padding: '10px 6px', textAlign: 'center' }}>⇄</th>
              <th style={{ padding: '10px 14px', textAlign: 'right' }}>{secondaryHeader}</th>
            </tr>
          </thead>
          <tbody>
            {visibleRates.map((row) => {
              const secondaryVal =
                settings.quoteUnit === 'ten_gram'
                  ? row.ratePer10Grams
                  : settings.quoteUnit === 'poun'
                    ? Math.round(row.ratePerGram * POUN_TO_GRAM)
                    : settings.quoteUnit === 'tola'
                      ? Math.round(row.ratePerGram * TOLA_TO_GRAM)
                      : settings.quoteUnit === 'troy_oz'
                        ? row.ratePerTroyOz
                        : row.ratePerBhori;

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
                const nextGram = Math.round((val / factor) * 10000) / 10000;
                updateRateByIndex(row, nextGram);
              };

              return (
                <tr key={`${row.currencyCode}-${row.metalType}-${row.purity}`} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ fontWeight: 600 }}>{row.displayName}</div>
                    <div style={{ fontSize: 11, color: '#6b7280' }}>{row.purityLabel}</div>
                  </td>
                  <td style={{ padding: '10px 10px', fontSize: 12, fontWeight: 600, color: '#4b5563' }}>
                    {row.currencyCode}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.ratePerGram}
                      onChange={(e) => updateRateByIndex(row, Number(e.target.value))}
                      style={{ width: 130, padding: '6px 8px', textAlign: 'right', borderRadius: 6, border: '1px solid #d1d5db' }}
                    />
                  </td>
                  <td style={{ padding: '10px 6px', textAlign: 'center', color: '#8f6f2c', fontWeight: 700 }}>⇄</td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    <input
                      type="number"
                      step={settings.quoteUnit === 'troy_oz' ? '0.01' : '1'}
                      min="0"
                      value={secondaryVal}
                      onChange={(e) => onSecondaryChange(Number(e.target.value))}
                      style={{ width: 140, padding: '6px 8px', textAlign: 'right', borderRadius: 6, border: '1px solid #d1d5db' }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Making Charge / Wastage / Tax & Weight Calculator */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        <div style={{ padding: 16, borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', display: 'grid', gap: 12 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
            Making Charge, Wastage &amp; {settings.taxLabel}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              Making Charge Method
              <select
                value={settings.makingChargeType}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    makingChargeType: e.target.value as SettingsState['makingChargeType'],
                  })
                }
                style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              >
                <option value="percentage">% of Metal Value</option>
                <option value="fixed_per_gram">Fixed per Gram</option>
                <option value="fixed_per_bhori">Fixed per Bhori</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              Default Making Value
              <input
                type="number"
                step="0.1"
                min="0"
                value={settings.makingChargeValue}
                onChange={(e) => setSettings({ ...settings, makingChargeValue: Number(e.target.value) })}
                style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              />
            </label>
          </div>
          <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
            Default Wastage / VA (%)
            <input
              type="number"
              step="0.1"
              min="0"
              value={settings.defaultWastagePercent}
              onChange={(e) => setSettings({ ...settings, defaultWastagePercent: Number(e.target.value) })}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
            />
          </label>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.enableGovtVat}
                onChange={(e) => setSettings({ ...settings, enableGovtVat: e.target.checked })}
              />
              Enable {settings.taxLabel}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={settings.enableSplitTax}
                onChange={(e) => setSettings({ ...settings, enableSplitTax: e.target.checked })}
              />
              Split Tax (India GST)
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: settings.enableSplitTax ? '1fr 1fr 1fr' : '1fr 1fr', gap: 10 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              Metal Tax (%)
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={settings.govtVatRate}
                onChange={(e) => setSettings({ ...settings, govtVatRate: Number(e.target.value) })}
                style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              />
            </label>
            {settings.enableSplitTax && (
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                Making Tax (%)
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={settings.makingChargeTaxRate}
                  onChange={(e) => setSettings({ ...settings, makingChargeTaxRate: Number(e.target.value) })}
                  style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
                />
              </label>
            )}
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
              Tax Mode
              <select
                value={settings.vatPricingMode}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    vatPricingMode: e.target.value as SettingsState['vatPricingMode'],
                  })
                }
                style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              >
                <option value="inclusive">Tax Inclusive</option>
                <option value="exclusive">Tax Exclusive</option>
              </select>
            </label>
          </div>
        </div>

        <div style={{ padding: 16, borderRadius: 8, border: '1px solid #e5e7eb', background: '#fdfbf7', display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0, color: '#8f6f2c' }}>
              Weight Converter
            </h2>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                onClick={() => setCalcTab('global')}
                style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: calcTab === 'global' ? '#8f6f2c' : '#fff', color: calcTab === 'global' ? '#fff' : '#374151', fontSize: 12, cursor: 'pointer' }}
              >
                Global / IN
              </button>
              <button
                type="button"
                onClick={() => setCalcTab('bangla')}
                style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: calcTab === 'bangla' ? '#8f6f2c' : '#fff', color: calcTab === 'bangla' ? '#fff' : '#374151', fontSize: 12, cursor: 'pointer' }}
              >
                Bhori (BD)
              </button>
            </div>
          </div>

          {calcTab === 'global' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                Value
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={globalWeight}
                  onChange={(e) => setGlobalWeight(Math.max(0, Number(e.target.value)))}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                Unit
                <select
                  value={globalUnit}
                  onChange={(e) => setGlobalUnit(e.target.value as GlobalUnit)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }}
                >
                  {(Object.keys(UNIT_FACTORS) as GlobalUnit[]).map((u) => (
                    <option key={u} value={u}>
                      {UNIT_FACTORS[u].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                ভরি (Bhori)
                <input type="number" min="0" value={bhori} onChange={(e) => setBhori(Math.max(0, Number(e.target.value)))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                আনা (Ana)
                <input type="number" min="0" max="15" value={ana} onChange={(e) => setAna(Math.max(0, Number(e.target.value)))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                রতি (Rotti)
                <input type="number" min="0" max="5" value={rotti} onChange={(e) => setRotti(Math.max(0, Number(e.target.value)))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                পয়েন্ট (Point)
                <input type="number" min="0" max="99" value={point} onChange={(e) => setPoint(Math.max(0, Number(e.target.value)))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db' }} />
              </label>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 6, background: '#fff', border: '1px solid #e5dcc9' }}>
            <div>
              <div style={{ fontSize: 12, color: '#6b7280' }}>Calculated Net Weight</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#8f6f2c' }}>
                {calculatedGrams.toFixed(3)} g
              </div>
            </div>
            <button
              type="button"
              onClick={copyGrams}
              style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #8f6f2c', background: '#fff', color: '#8f6f2c', cursor: 'pointer', fontWeight: 600 }}
            >
              Copy grams
            </button>
          </div>
          {syncPreview && (
            <div style={{ fontSize: 12, color: '#4b5563' }}>
              Last preview: scanned {syncPreview.totalScanned} variants • would update {syncPreview.totalUpdated} • skipped {syncPreview.skipped}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default defineDashboardExtension({
  routes: [
    {
      path: '/jewellery-prices',
      component: JewelleryPricesPage,
      navMenuItem: {
        sectionId: 'catalog',
        id: 'jewellery-prices-nav',
        title: 'Metal Rates & Pricing',
      },
    },
  ],
});
