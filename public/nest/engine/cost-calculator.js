/**
 * 0machine Cost & Material Quotation Engine
 * Real-time calculation of Sheet Weight, Material Cost, Laser Cutting Time,
 * Scrap Value, and Common-Line Savings in USD ($), EUR (€), or MAD (DH).
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.CostCalculator = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const CURRENCIES = {
        USD: { code: 'USD', symbol: '$', position: 'prefix', rateFromMad: 0.10, decimals: 2 },
        EUR: { code: 'EUR', symbol: '€', position: 'prefix', rateFromMad: 0.092, decimals: 2 },
        MAD: { code: 'MAD', symbol: 'DH', position: 'suffix', rateFromMad: 1.0, decimals: 0 }
    };

    const MATERIALS = {
        'mdf': {
            id: 'mdf',
            name: 'Wood / MDF / Plywood',
            density: 0.75, // g/cm3
            pricePerKg: 14.0, // base MAD/kg (~$1.40/kg)
            cuttingSpeedBase: 4.5, // m/min for 2mm laser
            pierceTime: 0.25 // sec per pierce
        },
        'acrylic': {
            id: 'acrylic',
            name: 'Acrylic / Plexiglass (PMMA)',
            density: 1.18, // g/cm3
            pricePerKg: 48.0, // base MAD/kg (~$4.80/kg)
            cuttingSpeedBase: 3.8,
            pierceTime: 0.25
        },
        'steel': {
            id: 'steel',
            name: 'Mild Steel (S235)',
            density: 7.85,
            pricePerKg: 18.0, // ~$1.80/kg
            cuttingSpeedBase: 2.8,
            pierceTime: 0.8
        },
        'inox': {
            id: 'inox',
            name: 'Stainless Steel (304)',
            density: 7.93,
            pricePerKg: 52.0, // ~$5.20/kg
            cuttingSpeedBase: 2.2,
            pierceTime: 1.2
        },
        'aluminum': {
            id: 'aluminum',
            name: 'Aluminum (5083)',
            density: 2.70,
            pricePerKg: 62.0, // ~$6.20/kg
            cuttingSpeedBase: 3.2,
            pierceTime: 0.6
        },
        'brass': {
            id: 'brass',
            name: 'Brass / Copper (CuZn37)',
            density: 8.50,
            pricePerKg: 88.0, // ~$8.80/kg
            cuttingSpeedBase: 2.0,
            pierceTime: 1.0
        }
    };

    class CostCalculator {
        constructor() {
            this.machineHourlyRate = 350; // Base MAD/hr ($35/hr standard laser shop rate)
        }

        getMaterials() {
            return MATERIALS;
        }

        getCurrencies() {
            return CURRENCIES;
        }

        formatMoney(amountInCurrency, currencyCode = 'USD') {
            const cur = CURRENCIES[currencyCode] || CURRENCIES.USD;
            const fixed = Number(amountInCurrency || 0).toFixed(cur.decimals);
            return cur.position === 'prefix' ? `${cur.symbol}${fixed}` : `${fixed} ${cur.symbol}`;
        }

        /**
         * Calculate detailed quotation for a nested job
         */
        calculate(params = {}) {
            const {
                materialId = 'steel',
                thickness = 2.0,
                sheetWidth = 1000,
                sheetHeight = 600,
                sheetCount = 1,
                totalPlacedArea = 0,
                totalPartsCount = 0,
                totalPerimeterMm = 0,
                sharedCutMm = 0,
                currency = 'USD'
            } = params;

            const mat = MATERIALS[materialId] || MATERIALS.steel;
            const cur = CURRENCIES[currency] || CURRENCIES.USD;

            // Sheet Dimensions in m²
            const sheetAreaM2 = (sheetWidth * sheetHeight) / 1e6;
            const totalSheetAreaM2 = sheetAreaM2 * sheetCount;
            const usedAreaM2 = totalPlacedArea / 1e6;
            const utilizationPercent = totalSheetAreaM2 > 0 ? (usedAreaM2 / totalSheetAreaM2) * 100 : 0;

            // Weight calculation: Area (m2) * Thickness (mm) * Density (g/cm3) = kg
            const weightPerSheetKg = sheetAreaM2 * thickness * mat.density;
            const totalWeightKg = weightPerSheetKg * sheetCount;
            const usedWeightKg = usedAreaM2 * thickness * mat.density;
            const wasteWeightKg = Math.max(0, totalWeightKg - usedWeightKg);

            // Base Material Cost (MAD)
            const totalMaterialCostMAD = totalWeightKg * mat.pricePerKg;
            const usedMaterialCostMAD = usedWeightKg * mat.pricePerKg;
            const wasteMaterialCostMAD = wasteWeightKg * mat.pricePerKg;

            // Cutting Speed adjusted by thickness
            const speedFactor = Math.max(0.3, Math.min(2.0, 2.0 / thickness));
            const actualCutSpeedMMin = mat.cuttingSpeedBase * speedFactor;

            // Net cutting distance (total perimeter minus shared common line)
            const netCuttingDistanceM = Math.max(0, (totalPerimeterMm - sharedCutMm) / 1000);
            const savedCuttingDistanceM = sharedCutMm / 1000;

            // Laser Cutting Time (Minutes)
            const cuttingMinutes = actualCutSpeedMMin > 0 ? (netCuttingDistanceM / actualCutSpeedMMin) : 0;
            const pierceSeconds = totalPartsCount * mat.pierceTime;
            const totalTimeMinutes = cuttingMinutes + (pierceSeconds / 60);

            // Savings from Common-Line Cutting
            const savedTimeMinutes = actualCutSpeedMMin > 0 ? (savedCuttingDistanceM / actualCutSpeedMMin) : 0;
            const savedMoneyMAD = (savedTimeMinutes / 60) * this.machineHourlyRate;

            // Machining Cost
            const machiningCostMAD = (totalTimeMinutes / 60) * this.machineHourlyRate;

            // Total Job Estimate
            const totalCostMAD = totalMaterialCostMAD + machiningCostMAD;
            const unitPricePerPartMAD = totalPartsCount > 0 ? (totalCostMAD / totalPartsCount) : 0;

            // Convert to selected display currency (default USD)
            const totalCost = Number((totalCostMAD * cur.rateFromMad).toFixed(cur.decimals));
            const unitPrice = Number((unitPricePerPartMAD * cur.rateFromMad).toFixed(cur.decimals));
            const savedMoney = Number((savedMoneyMAD * cur.rateFromMad).toFixed(cur.decimals));

            return {
                material: mat,
                currency: cur.code,
                currencySymbol: cur.symbol,
                thickness: thickness,
                sheetCount: sheetCount,
                weightKg: Number(totalWeightKg.toFixed(2)),
                utilizationPercent: Number(utilizationPercent.toFixed(1)),
                // Selected currency values
                totalCost,
                unitPrice,
                savedMoney,
                formattedTotal: this.formatMoney(totalCost, cur.code),
                formattedUnit: this.formatMoney(unitPrice, cur.code),
                formattedSaved: this.formatMoney(savedMoney, cur.code),
                // Legacy MAD fields preserved for backward compatibility
                totalMaterialCostMAD: Math.round(totalMaterialCostMAD),
                usedMaterialCostMAD: Math.round(usedMaterialCostMAD),
                wasteMaterialCostMAD: Math.round(wasteMaterialCostMAD),
                cuttingTimeMinutes: Number(totalTimeMinutes.toFixed(1)),
                machiningCostMAD: Math.round(machiningCostMAD),
                totalCostMAD: Math.round(totalCostMAD),
                unitPricePerPart: Number(unitPricePerPartMAD.toFixed(1)),
                sharedCutMm: Math.round(sharedCutMm),
                savedTimeMinutes: Number(savedTimeMinutes.toFixed(1)),
                savedMoneyMAD: Math.round(savedMoneyMAD)
            };
        }
    }

    return CostCalculator;
}));
