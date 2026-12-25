import { api } from '@vendure/dashboard';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

const BHORI_TO_GRAM = 11.664;
const ANA_TO_GRAM = 0.729;
const ROTTI_TO_GRAM = 0.1215;
// Keep in sync with WEIGHT_CONSTANTS.POINT_TO_GRAM (11.664 / 960; avoid importing @vendure/core in browser bundle)
const POINT_TO_GRAM = 0.01215;

interface MetalRateRow {
  id: string;
  metalType: 'Gold' | 'Silver' | 'Platinum';
  purity: string;
  displayName: string;
  purityLabel: string;
  ratePerGram: number;
  ratePerBhori: number;
  currencyCode: string;
  effectiveDate?: string | null;
  circularNote?: string | null;
  isActive: boolean;
}

interface JewellerySettingsState {
  makingChargeType: 'percentage' | 'fixed_per_gram' | 'fixed_per_bhori';
  makingChargeValue: number;
  enableGovtVat: boolean;
  govtVatRate: number;
  vatPricingMode: 'inclusive' | 'exclusive';
  effectiveDate: string;
  circularNote: string;
}

const GET_DASHBOARD_DATA_QUERY = /* GraphQL */ `
  query GetJewelleryPricingDashboard {
    metalRates {
      id
      metalType
      purity
      displayName
      purityLabel
      ratePerGram
      ratePerBhori
      currencyCode
      effectiveDate
      circularNote
      isActive
    }
    jewelleryPriceSettings {
      id
      makingChargeType
      makingChargeValue
      enableGovtVat
      govtVatRate
      vatPricingMode
      effectiveDate
      circularNote
    }
  }
`;

const BULK_UPDATE_RATES_MUTATION = /* GraphQL */ `
  mutation BulkUpdateMetalRates($input: [UpdateMetalRateInput!]!) {
    bulkUpdateMetalRates(input: $input) {
      id
      metalType
      purity
      ratePerGram
      ratePerBhori
      effectiveDate
      circularNote
    }
  }
`;

const UPDATE_SETTINGS_MUTATION = /* GraphQL */ `
  mutation UpdateJewelleryPriceSettings(
    $input: UpdateJewelleryPriceSettingsInput!
  ) {
    updateJewelleryPriceSettings(input: $input) {
      id
      makingChargeType
      makingChargeValue
      enableGovtVat
      govtVatRate
      vatPricingMode
      effectiveDate
      circularNote
    }
  }
`;

const DRY_RUN_SYNC_MUTATION = /* GraphQL */ `
  mutation DryRunSyncJewelleryPrices {
    syncJewelleryCatalogPrices(dryRun: true) {
      dryRun
      totalScanned
      totalUpdated
      skipped
    }
  }
`;

const QUEUE_SYNC_MUTATION = /* GraphQL */ `
  mutation QueueJewelleryCatalogSync($dryRun: Boolean) {
    queueJewelleryCatalogSync(dryRun: $dryRun) {
      id
      state
      queueName
      progress
    }
  }
`;

const cardStyle: React.CSSProperties = {
  border: '1px solid #e5e7eb',
  borderRadius: '8px',
  padding: '20px',
  background: '#ffffff',
  marginBottom: '20px',
};

const inputStyle: React.CSSProperties = {
  border: '1px solid #d1d5db',
  borderRadius: '6px',
  padding: '6px 10px',
  fontSize: '14px',
  width: '100%',
  boxSizing: 'border-box',
};

const buttonPrimaryStyle: React.CSSProperties = {
  background: '#8f6f2c',
  color: '#ffffff',
  border: 'none',
  borderRadius: '6px',
  padding: '8px 16px',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
};

const buttonSecondaryStyle: React.CSSProperties = {
  background: '#f3f4f6',
  color: '#1f2937',
  border: '1px solid #d1d5db',
  borderRadius: '6px',
  padding: '8px 16px',
  fontSize: '14px',
  fontWeight: 500,
  cursor: 'pointer',
};

/**
 * Vendure v3 React Admin Dashboard page for BAJUS metal rate management,
 * two-way Bhori ↔ Gram editing, Making Charge / NBR 5% VAT configuration,
 * Bengali weight calculator, and background catalog price sync.
 */
export function JewelleryPricesPage(): React.ReactElement {
  const [rates, setRates] = useState<MetalRateRow[]>([]);
  const [settings, setSettings] = useState<JewellerySettingsState>({
    makingChargeType: 'percentage',
    makingChargeValue: 12,
    enableGovtVat: true,
    govtVatRate: 5,
    vatPricingMode: 'inclusive',
    effectiveDate: new Date().toISOString().slice(0, 10),
    circularNote: 'BAJUS Approved Standard Market Rate',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Traditional Bengali Weight Calculator state
  const [bhori, setBhori] = useState(0);
  const [ana, setAna] = useState(0);
  const [rotti, setRotti] = useState(0);
  const [point, setPoint] = useState(0);

  const calculatedGrams = useMemo(() => {
    const g =
      bhori * BHORI_TO_GRAM +
      ana * ANA_TO_GRAM +
      rotti * ROTTI_TO_GRAM +
      point * POINT_TO_GRAM;
    return (Math.round(g * 1000) / 1000).toFixed(3);
  }, [bhori, ana, rotti, point]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const result = await api.query(GET_DASHBOARD_DATA_QUERY);
      setRates(result.metalRates ?? []);
      if (result.jewelleryPriceSettings) {
        setSettings({
          makingChargeType: result.jewelleryPriceSettings.makingChargeType,
          makingChargeValue: Number(
            result.jewelleryPriceSettings.makingChargeValue,
          ),
          enableGovtVat: Boolean(result.jewelleryPriceSettings.enableGovtVat),
          govtVatRate: Number(result.jewelleryPriceSettings.govtVatRate),
          vatPricingMode: result.jewelleryPriceSettings.vatPricingMode,
          effectiveDate:
            result.jewelleryPriceSettings.effectiveDate ??
            new Date().toISOString().slice(0, 10),
          circularNote: result.jewelleryPriceSettings.circularNote ?? '',
        });
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load BAJUS rates.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time two-way Bhori <-> Gram converter
  const handleRatePerGramChange = (id: string, rawValue: string) => {
    const val = parseFloat(rawValue);
    setRates((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              ratePerGram: Number.isFinite(val) ? val : 0,
              ratePerBhori: Number.isFinite(val)
                ? Math.round(val * BHORI_TO_GRAM)
                : 0,
            }
          : row,
      ),
    );
  };

  const handleRatePerBhoriChange = (id: string, rawValue: string) => {
    const val = parseFloat(rawValue);
    setRates((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              ratePerBhori: Number.isFinite(val) ? val : 0,
              ratePerGram: Number.isFinite(val)
                ? Math.round((val / BHORI_TO_GRAM) * 10000) / 10000
                : 0,
            }
          : row,
      ),
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.mutate(BULK_UPDATE_RATES_MUTATION, {
        input: rates.map((r) => ({
          metalType: r.metalType,
          purity: r.purity,
          ratePerGram: Number(r.ratePerGram),
          effectiveDate: settings.effectiveDate,
          circularNote: settings.circularNote,
        })),
      });

      await api.mutate(UPDATE_SETTINGS_MUTATION, {
        input: {
          makingChargeType: settings.makingChargeType,
          makingChargeValue: Number(settings.makingChargeValue),
          enableGovtVat: settings.enableGovtVat,
          govtVatRate: Number(settings.govtVatRate),
          vatPricingMode: settings.vatPricingMode,
          effectiveDate: settings.effectiveDate,
          circularNote: settings.circularNote,
        },
      });

      setStatusMessage('BAJUS metal rates and pricing settings saved.');
      await loadData();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save changes.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDryRunSync = async () => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.mutate(DRY_RUN_SYNC_MUTATION);
      const r = res.syncJewelleryCatalogPrices;
      setStatusMessage(
        `Dry run complete: ${r.totalScanned} variant(s) scanned, ${r.totalUpdated} would update, ${r.skipped} skipped.`,
      );
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Dry run failed.');
    }
  };

  const handleQueueSync = async () => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await api.mutate(QUEUE_SYNC_MUTATION, { dryRun: false });
      const job = res.queueJewelleryCatalogSync;
      setStatusMessage(
        `Background catalog price sync queued (Job #${job.id}, state: ${job.state}).`,
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to queue sync job.',
      );
    }
  };

  const handleCopyGrams = async () => {
    try {
      await navigator.clipboard.writeText(calculatedGrams);
      setStatusMessage(`Copied ${calculatedGrams} g to clipboard.`);
    } catch {
      setStatusMessage(`Calculated weight: ${calculatedGrams} g`);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '24px' }}>Loading BAJUS Metal Rates...</div>
    );
  }

  return (
    <div style={{ padding: '24px', maxWidth: '1100px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700 }}>
            BAJUS Metal Rates & Jewellery Pricing
          </h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '14px' }}>
            Two-way Bhori ↔ Gram conversion (1 Bhori = 11.664 g), making
            charges, NBR VAT, and background catalog price sync.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            style={buttonSecondaryStyle}
            onClick={handleDryRunSync}
          >
            Preview Catalog Sync
          </button>
          <button
            type="button"
            style={buttonSecondaryStyle}
            onClick={handleQueueSync}
          >
            Queue Background Sync
          </button>
          <button
            type="button"
            style={buttonPrimaryStyle}
            onClick={handleSaveAll}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save Rates & Settings'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '6px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            marginBottom: '16px',
            fontSize: '14px',
          }}
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '6px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            marginBottom: '16px',
            fontSize: '14px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* Circular Notice */}
      <div style={cardStyle}>
        <h2 style={{ margin: '0 0 12px', fontSize: '16px' }}>
          BAJUS Circular Reference
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '220px 1fr',
            gap: '16px',
          }}
        >
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Effective Date
            <input
              type="date"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={settings.effectiveDate}
              onChange={(e) =>
                setSettings((s) => ({ ...s, effectiveDate: e.target.value }))
              }
            />
          </label>
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Circular Note / Memo No.
            <input
              type="text"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={settings.circularNote}
              placeholder="e.g. BAJUS circular no. 2026/12"
              onChange={(e) =>
                setSettings((s) => ({ ...s, circularNote: e.target.value }))
              }
            />
          </label>
        </div>
      </div>

      {/* Live Metal Rates Table */}
      <div style={cardStyle}>
        <h2 style={{ margin: '0 0 12px', fontSize: '16px' }}>
          Live Metal Rates (1 Bhori = 11.664 g)
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid #e5e7eb',
                  textAlign: 'left',
                  fontSize: '13px',
                  color: '#4b5563',
                }}
              >
                <th style={{ padding: '8px' }}>Metal / Karat</th>
                <th style={{ padding: '8px' }}>Purity Label</th>
                <th style={{ padding: '8px', textAlign: 'right' }}>
                  Rate per Gram
                </th>
                <th style={{ padding: '8px', textAlign: 'center' }}>⇄</th>
                <th style={{ padding: '8px', textAlign: 'right' }}>
                  Rate per Bhori
                </th>
              </tr>
            </thead>
            <tbody>
              {rates.map((rate) => (
                <tr
                  key={rate.id}
                  style={{ borderBottom: '1px solid #f3f4f6' }}
                >
                  <td style={{ padding: '10px 8px', fontWeight: 600 }}>
                    {rate.displayName}
                  </td>
                  <td
                    style={{
                      padding: '10px 8px',
                      fontSize: '13px',
                      color: '#6b7280',
                    }}
                  >
                    {rate.purityLabel}
                  </td>
                  <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      style={{
                        ...inputStyle,
                        maxWidth: '150px',
                        textAlign: 'right',
                      }}
                      value={rate.ratePerGram}
                      onChange={(e) =>
                        handleRatePerGramChange(rate.id, e.target.value)
                      }
                    />
                  </td>
                  <td style={{ textAlign: 'center', color: '#8f6f2c' }}>⇄</td>
                  <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      style={{
                        ...inputStyle,
                        maxWidth: '160px',
                        textAlign: 'right',
                      }}
                      value={rate.ratePerBhori}
                      onChange={(e) =>
                        handleRatePerBhoriChange(rate.id, e.target.value)
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Making Charge & VAT Settings */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '20px',
        }}
      >
        <div style={cardStyle}>
          <h2 style={{ margin: '0 0 12px', fontSize: '16px' }}>
            Making Charge (কারিগর মজুরি)
          </h2>
          <div style={{ display: 'grid', gap: '12px' }}>
            <label style={{ fontSize: '13px', fontWeight: 500 }}>
              Calculation Mode
              <select
                style={{ ...inputStyle, marginTop: '4px' }}
                value={settings.makingChargeType}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    makingChargeType: e.target
                      .value as JewellerySettingsState['makingChargeType'],
                  }))
                }
              >
                <option value="percentage">Percentage of metal value (%)</option>
                <option value="fixed_per_gram">Fixed per gram</option>
                <option value="fixed_per_bhori">Fixed per Bhori</option>
              </select>
            </label>
            <label style={{ fontSize: '13px', fontWeight: 500 }}>
              Default Value
              <input
                type="number"
                step="0.1"
                min="0"
                style={{ ...inputStyle, marginTop: '4px' }}
                value={settings.makingChargeValue}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    makingChargeValue: parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </label>
          </div>
        </div>

        <div style={cardStyle}>
          <h2 style={{ margin: '0 0 12px', fontSize: '16px' }}>
            Govt. VAT (NBR 5%)
          </h2>
          <div style={{ display: 'grid', gap: '12px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '14px',
              }}
            >
              <input
                type="checkbox"
                checked={settings.enableGovtVat}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    enableGovtVat: e.target.checked,
                  }))
                }
              />
              Enable Govt. VAT calculation
            </label>
            <label style={{ fontSize: '13px', fontWeight: 500 }}>
              VAT Rate (%)
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                style={{ ...inputStyle, marginTop: '4px' }}
                value={settings.govtVatRate}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    govtVatRate: parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </label>
            <label style={{ fontSize: '13px', fontWeight: 500 }}>
              Pricing Display Mode
              <select
                style={{ ...inputStyle, marginTop: '4px' }}
                value={settings.vatPricingMode}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    vatPricingMode: e.target
                      .value as JewellerySettingsState['vatPricingMode'],
                  }))
                }
              >
                <option value="inclusive">VAT Inclusive (recommended)</option>
                <option value="exclusive">VAT Exclusive</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Bengali Weight Calculator */}
      <div style={cardStyle}>
        <h2 style={{ margin: '0 0 12px', fontSize: '16px' }}>
          Bengali Weight Calculator (ভরি – আনা – রতি – পয়েন্ট → Gram)
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(80px, 1fr))',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Bhori (ভরি)
            <input
              type="number"
              min="0"
              step="1"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={bhori}
              onChange={(e) => setBhori(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Ana (আনা)
            <input
              type="number"
              min="0"
              max="15"
              step="1"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={ana}
              onChange={(e) => setAna(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Rotti (রতি)
            <input
              type="number"
              min="0"
              max="5"
              step="1"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={rotti}
              onChange={(e) => setRotti(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label style={{ fontSize: '13px', fontWeight: 500 }}>
            Point (পয়েন্ট)
            <input
              type="number"
              min="0"
              max="999"
              step="1"
              style={{ ...inputStyle, marginTop: '4px' }}
              value={point}
              onChange={(e) => setPoint(Math.max(0, Number(e.target.value)))}
            />
          </label>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '15px' }}>
            Total Net Weight:{' '}
            <strong style={{ color: '#8f6f2c', fontSize: '18px' }}>
              {calculatedGrams} g
            </strong>
          </span>
          <button
            type="button"
            style={buttonSecondaryStyle}
            onClick={handleCopyGrams}
          >
            Copy Grams
          </button>
        </div>
      </div>
    </div>
  );
}
