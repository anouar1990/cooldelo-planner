/**
 * 0machine Auto-Nesting Engine
 * 2D Irregular Polygon Nesting with Heuristic Packing, Kerf Spacing & Genetic Optimization
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./geometry.js'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./geometry.js'));
    } else {
        root.Nester = factory(root.GeometryUtil);
    }
}(typeof self !== 'undefined' ? self : this, function (GeometryUtil) {
    'use strict';

    class Nester {
        constructor(config = {}) {
            this.config = Object.assign({
                sheetWidth: 1000,
                sheetHeight: 600,
                spacing: 4,         // Spacing between parts (Kerf)
                margin: 8,          // Distance from sheet edge
                rotations: 4,       // 1 (0°), 2 (0, 180°), 4 (0, 90, 180, 270), 8 (45° steps)
                stepSize: 12,       // Grid step resolution in mm
                useHoles: true,     // Nest smaller parts inside holes of larger parts
                commonLine: true,   // Detect and optimize shared edge cutting
                maxGenerations: 15, // GA iterations (fast, responsive)
                populationSize: 8,
                mutationRate: 0.25
            }, config);

            this.parts = [];        // Input parts templates { id, name, polygon, quantity, color }
            this.isNesting = false;
            this.bestResult = null;
            this.currentIteration = 0;
            this.onProgress = null; // Callback for UI updates
        }

        setConfig(newConfig) {
            Object.assign(this.config, newConfig);
        }

        addPart(part) {
            // Normalize polygon to start at (0, 0)
            const normalizedPoly = GeometryUtil.normalizePolygon(part.polygon);
            if (part.holes && part.holes.length > 0) {
                const bounds = GeometryUtil.getBounds(part.polygon);
                normalizedPoly.holes = part.holes.map(hole => hole.map(p => ({
                    x: p.x - bounds.minX,
                    y: p.y - bounds.minY
                })));
            }

            let area = Math.abs(GeometryUtil.polygonArea(normalizedPoly));
            if (normalizedPoly.holes && normalizedPoly.holes.length > 0) {
                normalizedPoly.holes.forEach(h => {
                    area -= Math.abs(GeometryUtil.polygonArea(h));
                });
            }
            const bounds = GeometryUtil.getBounds(normalizedPoly);

            // Pre-simplify collision polygon (0.35mm tolerance) for 50x faster collision detection
            let collisionPoly = normalizedPoly;
            if (normalizedPoly.length > 20 && GeometryUtil.simplifyPolygon) {
                const simplified = GeometryUtil.simplifyPolygon(normalizedPoly, 0.35);
                if (simplified && simplified.length >= 3) {
                    collisionPoly = simplified;
                }
            }

            this.parts.push({
                id: part.id || 'part_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                name: part.name || 'Part ' + (this.parts.length + 1),
                polygon: normalizedPoly,
                collisionPolygon: collisionPoly,
                holes: normalizedPoly.holes || [],
                area: Math.max(area, 1),
                bounds: bounds,
                quantity: part.quantity || 1,
                color: part.color || '#FE7733'
            });
        }

        clearParts() {
            this.parts = [];
            this.bestResult = null;
        }

        getRotationAngles() {
            const r = this.config.rotations;
            if (r === 1) return [0];
            if (r === 2) return [0, 180];
            if (r === 4) return [0, 90, 180, 270];
            if (r === 8) return [0, 45, 90, 135, 180, 225, 270, 315];
            return [0, 90, 180, 270];
        }

        // Extract currently locked placements from bestResult so Auto-Nest & Repack keep them fixed
        extractLockedPlacementsBySheet() {
            const lockedMap = new Map();
            const lockedCountsByPartId = new Map();
            const lockedCountsByName = new Map();

            if (!this.bestResult || !Array.isArray(this.bestResult.sheets)) {
                return { lockedMap, lockedCountsByPartId, lockedCountsByName, totalLocked: 0 };
            }

            let totalLocked = 0;
            this.bestResult.sheets.forEach((sheet, sIdx) => {
                if (!sheet || !Array.isArray(sheet.placements)) return;
                const lockedOnSheet = sheet.placements.filter(p => p && p.locked);
                if (lockedOnSheet.length > 0) {
                    lockedMap.set(sIdx, lockedOnSheet.map(p => {
                        const clonedPoly = GeometryUtil.translatePolygon(p.polygon, 0, 0);
                        return Object.assign({}, p, {
                            polygon: clonedPoly,
                            bounds: GeometryUtil.getBounds(clonedPoly),
                            locked: true
                        });
                    }));
                    lockedOnSheet.forEach(lp => {
                        totalLocked++;
                        if (lp.partId) {
                            lockedCountsByPartId.set(lp.partId, (lockedCountsByPartId.get(lp.partId) || 0) + 1);
                        } else if (lp.name) {
                            lockedCountsByName.set(lp.name, (lockedCountsByName.get(lp.name) || 0) + 1);
                        }
                    });
                }
            });

            return { lockedMap, lockedCountsByPartId, lockedCountsByName, totalLocked };
        }

        // Expand input parts into individual instances based on quantity (excluding locked instances when provided)
        expandInstances(lockedInfo = null) {
            const instances = [];
            const skipByPartId = lockedInfo ? new Map(lockedInfo.lockedCountsByPartId) : null;
            const skipByName = lockedInfo ? new Map(lockedInfo.lockedCountsByName) : null;

            this.parts.forEach(part => {
                let toSkip = 0;
                if (skipByPartId && skipByPartId.get(part.id) > 0) {
                    toSkip = Math.min(part.quantity, skipByPartId.get(part.id));
                    skipByPartId.set(part.id, skipByPartId.get(part.id) - toSkip);
                } else if (skipByName && skipByName.get(part.name) > 0) {
                    toSkip = Math.min(part.quantity, skipByName.get(part.name));
                    skipByName.set(part.name, skipByName.get(part.name) - toSkip);
                }

                for (let q = toSkip; q < part.quantity; q++) {
                    instances.push({
                        instanceId: `${part.id}_${q}`,
                        partId: part.id,
                        name: part.name,
                        polygon: part.polygon,
                        collisionPolygon: part.collisionPolygon || part.polygon,
                        holes: part.holes || (part.polygon.holes || []),
                        area: part.area,
                        bounds: part.bounds,
                        color: part.color,
                        rotation: 0
                    });
                }
            });
            return instances;
        }

        // Search for placement inside available holes
        findBestPositionInHoles(sheet, rotationOptions, halfSpacing, stepSize) {
            if (!sheet.availableHoles || sheet.availableHoles.length === 0) return null;

            for (let h = 0; h < sheet.availableHoles.length; h++) {
                const holeObj = sheet.availableHoles[h];
                const holePoly = holeObj.polygon;
                const holeBounds = holeObj.bounds;

                for (let r = 0; r < rotationOptions.length; r++) {
                    const opt = rotationOptions[r];
                    // If part bounds are bigger than hole bounds, it cannot fit
                    if (opt.bounds.width > (holeBounds.width - halfSpacing * 2) || 
                        opt.bounds.height > (holeBounds.height - halfSpacing * 2)) {
                        continue;
                    }

                    const minX = holeBounds.minX + halfSpacing;
                    const maxX = holeBounds.maxX - opt.bounds.width - halfSpacing;
                    const minY = holeBounds.minY + halfSpacing;
                    const maxY = holeBounds.maxY - opt.bounds.height - halfSpacing;

                    if (minX > maxX || minY > maxY) continue;

                    const xStep = Math.max(stepSize || 6, 6);
                    const yStep = Math.max(stepSize || 6, 6);

                    for (let x = minX; x <= maxX; x += xStep) {
                        for (let y = minY; y <= maxY; y += yStep) {
                            const candidatePoly = GeometryUtil.translatePolygon(opt.poly, x, y);

                            // Check 1: Must be completely inside the hole polygon
                            if (!GeometryUtil.isPolygonInsidePolygon(candidatePoly, holePoly)) {
                                continue;
                            }

                            // Check 2: Must not intersect or breach clearance with already nested parts in this hole
                            let collision = false;
                            const checkPoly = opt.offsetPoly ?
                                GeometryUtil.translatePolygon(opt.offsetPoly, x, y) :
                                candidatePoly;

                            for (let p = 0; p < holeObj.nestedPlacements.length; p++) {
                                const placedCheckPoly = holeObj.nestedPlacements[p].offsetPolygon || holeObj.nestedPlacements[p].polygon;
                                if (GeometryUtil.clipperIntersect(checkPoly, placedCheckPoly, 100)) {
                                    collision = true;
                                    break;
                                }
                            }

                            if (!collision) {
                                return {
                                    holeObj: holeObj,
                                    x: x,
                                    y: y,
                                    angle: opt.angle,
                                    bounds: {
                                        minX: x,
                                        minY: y,
                                        maxX: x + opt.bounds.width,
                                        maxY: y + opt.bounds.height
                                    },
                                    finalPolygon: candidatePoly,
                                    offsetPolygon: checkPoly
                                };
                            }
                        }
                    }
                }
            }
            return null;
        }

        // Heuristic Packing for a specific ordering and rotation set
        evaluateSequence(instances, lockedInfo = null) {
            const { sheetWidth, sheetHeight, spacing, margin, stepSize } = this.config;
            const halfSpacing = (spacing || 0) / 2;
            const allowedRotations = this.getRotationAngles();

            const maxLockedSheetIdx = lockedInfo && lockedInfo.lockedMap && lockedInfo.lockedMap.size > 0
                ? Math.max(...Array.from(lockedInfo.lockedMap.keys()))
                : 0;

            const sheets = [];
            let totalPlacedArea = 0;
            let partsInHolesCount = 0;

            for (let sIdx = 0; sIdx <= maxLockedSheetIdx; sIdx++) {
                const sheetObj = {
                    id: sIdx + 1,
                    width: sheetWidth,
                    height: sheetHeight,
                    placements: [],
                    availableHoles: [],
                    bounds: { minX: sheetWidth, minY: sheetHeight, maxX: 0, maxY: 0 }
                };

                const preLocked = lockedInfo && lockedInfo.lockedMap ? (lockedInfo.lockedMap.get(sIdx) || []) : [];
                preLocked.forEach(lp => {
                    const offsetPoly = halfSpacing > 0 && GeometryUtil.offsetPolygon
                        ? (GeometryUtil.offsetPolygon(lp.polygon, halfSpacing)[0] || lp.polygon)
                        : lp.polygon;
                    const seeded = Object.assign({}, lp, {
                        offsetPolygon: offsetPoly,
                        collisionPolygon: lp.polygon,
                        collisionOffsetPoly: offsetPoly,
                        locked: true
                    });
                    sheetObj.placements.push(seeded);
                    totalPlacedArea += (seeded.area || 0);
                    if (seeded.isInsideHole) partsInHolesCount++;

                    if (seeded.bounds) {
                        sheetObj.bounds.minX = Math.min(sheetObj.bounds.minX, seeded.bounds.minX);
                        sheetObj.bounds.minY = Math.min(sheetObj.bounds.minY, seeded.bounds.minY);
                        sheetObj.bounds.maxX = Math.max(sheetObj.bounds.maxX, seeded.bounds.maxX);
                        sheetObj.bounds.maxY = Math.max(sheetObj.bounds.maxY, seeded.bounds.maxY);
                    }

                    if (seeded.polygon && seeded.polygon.holes && seeded.polygon.holes.length > 0) {
                        seeded.polygon.holes.forEach((hPoly, hIdx) => {
                            sheetObj.availableHoles.push({
                                parentInstanceId: seeded.instanceId,
                                parentPartId: seeded.partId,
                                holeIndex: hIdx,
                                polygon: hPoly,
                                bounds: GeometryUtil.getBounds(hPoly),
                                nestedPlacements: []
                            });
                        });
                    }
                });

                sheets.push(sheetObj);
            }

            const unplaced = [];

            for (let i = 0; i < instances.length; i++) {
                const item = instances[i];
                let placed = false;

                // Precompute rotated polygons for available rotations
                const rotationOptions = allowedRotations.map(angle => {
                    const rotPoly = GeometryUtil.rotatePolygon(item.polygon, angle);
                    const normRotPoly = GeometryUtil.normalizePolygon(rotPoly);
                    const bounds = GeometryUtil.getBounds(normRotPoly);

                    // Simplified collision polygon for fast math
                    const baseCol = item.collisionPolygon || item.polygon;
                    const rotCol = (baseCol !== item.polygon) ?
                        GeometryUtil.normalizePolygon(GeometryUtil.rotatePolygon(baseCol, angle)) :
                        normRotPoly;

                    const offsetPoly = halfSpacing > 0 && GeometryUtil.offsetPolygon ?
                        (GeometryUtil.offsetPolygon(rotCol, halfSpacing)[0] || rotCol) :
                        rotCol;

                    return {
                        angle: angle,
                        poly: normRotPoly,             // Full high-resolution polygon for display & export
                        collisionPoly: rotCol,         // Ultra-fast simplified polygon for intersection detection
                        offsetPoly: offsetPoly,
                        bounds: bounds
                    };
                });

                // Priority 1: Check if this item fits into any available hole on existing sheets!
                if (this.config.useHoles !== false) {
                    for (let s = 0; s < sheets.length; s++) {
                        const sheet = sheets[s];
                        const holePlacement = this.findBestPositionInHoles(sheet, rotationOptions, halfSpacing, stepSize);
                        if (holePlacement) {
                            holePlacement.holeObj.nestedPlacements.push({
                                polygon: holePlacement.finalPolygon,
                                offsetPolygon: holePlacement.offsetPolygon || holePlacement.finalPolygon
                            });

                            sheet.placements.push({
                                instanceId: item.instanceId,
                                partId: item.partId,
                                name: item.name,
                                color: item.color,
                                polygon: holePlacement.finalPolygon,
                                offsetPolygon: holePlacement.offsetPolygon || holePlacement.finalPolygon,
                                rotation: holePlacement.angle,
                                x: holePlacement.x,
                                y: holePlacement.y,
                                area: item.area,
                                bounds: holePlacement.bounds,
                                isInsideHole: true,
                                parentPartId: holePlacement.holeObj.parentPartId
                            });

                            totalPlacedArea += item.area;
                            partsInHolesCount++;
                            placed = true;
                            break;
                        }
                    }
                }

                // Priority 2: If not placed in a hole, try regular sheet placement
                if (!placed) {
                    for (let s = 0; s < sheets.length; s++) {
                        const sheet = sheets[s];
                        const bestPlacement = this.findBestPositionOnSheet(sheet, rotationOptions, margin, halfSpacing, stepSize);

                        if (bestPlacement) {
                            sheet.placements.push({
                                instanceId: item.instanceId,
                                partId: item.partId,
                                name: item.name,
                                color: item.color,
                                polygon: bestPlacement.finalPolygon,
                                collisionPolygon: bestPlacement.collisionPolygon,
                                collisionOffsetPoly: bestPlacement.collisionOffsetPoly,
                                offsetPolygon: bestPlacement.offsetPolygon || bestPlacement.finalPolygon,
                                rotation: bestPlacement.angle,
                                x: bestPlacement.x,
                                y: bestPlacement.y,
                                area: item.area,
                                bounds: bestPlacement.bounds,
                                isInsideHole: false
                            });

                            // If this placed part has holes, register them as available sub-bins!
                            if (bestPlacement.finalPolygon.holes && bestPlacement.finalPolygon.holes.length > 0) {
                                bestPlacement.finalPolygon.holes.forEach((hPoly, idx) => {
                                    sheet.availableHoles.push({
                                        parentInstanceId: item.instanceId,
                                        parentPartId: item.partId,
                                        holeIndex: idx,
                                        polygon: hPoly,
                                        bounds: GeometryUtil.getBounds(hPoly),
                                        nestedPlacements: []
                                    });
                                });
                            }

                            // Update sheet bounding box
                            sheet.bounds.minX = Math.min(sheet.bounds.minX, bestPlacement.bounds.minX);
                            sheet.bounds.minY = Math.min(sheet.bounds.minY, bestPlacement.bounds.minY);
                            sheet.bounds.maxX = Math.max(sheet.bounds.maxX, bestPlacement.bounds.maxX);
                            sheet.bounds.maxY = Math.max(sheet.bounds.maxY, bestPlacement.bounds.maxY);

                            totalPlacedArea += item.area;
                            placed = true;
                            break;
                        }
                    }
                }

                // Priority 3: If not placed in existing sheets, try a new sheet
                if (!placed) {
                    const newSheet = {
                        id: sheets.length + 1,
                        width: sheetWidth,
                        height: sheetHeight,
                        placements: [],
                        availableHoles: [],
                        bounds: { minX: sheetWidth, minY: sheetHeight, maxX: 0, maxY: 0 }
                    };
                    const bestPlacement = this.findBestPositionOnSheet(newSheet, rotationOptions, margin, halfSpacing, stepSize);

                    if (bestPlacement) {
                        newSheet.placements.push({
                            instanceId: item.instanceId,
                            partId: item.partId,
                            name: item.name,
                            color: item.color,
                            polygon: bestPlacement.finalPolygon,
                            collisionPolygon: bestPlacement.collisionPolygon,
                            collisionOffsetPoly: bestPlacement.collisionOffsetPoly,
                            offsetPolygon: bestPlacement.offsetPolygon || bestPlacement.finalPolygon,
                            rotation: bestPlacement.angle,
                            x: bestPlacement.x,
                            y: bestPlacement.y,
                            area: item.area,
                            bounds: bestPlacement.bounds,
                            isInsideHole: false
                        });

                        if (bestPlacement.finalPolygon.holes && bestPlacement.finalPolygon.holes.length > 0) {
                            bestPlacement.finalPolygon.holes.forEach((hPoly, idx) => {
                                newSheet.availableHoles.push({
                                    parentInstanceId: item.instanceId,
                                    parentPartId: item.partId,
                                    holeIndex: idx,
                                    polygon: hPoly,
                                    bounds: GeometryUtil.getBounds(hPoly),
                                    nestedPlacements: []
                                });
                            });
                        }

                        newSheet.bounds.minX = bestPlacement.bounds.minX;
                        newSheet.bounds.minY = bestPlacement.bounds.minY;
                        newSheet.bounds.maxX = bestPlacement.bounds.maxX;
                        newSheet.bounds.maxY = bestPlacement.bounds.maxY;

                        sheets.push(newSheet);
                        totalPlacedArea += item.area;
                        placed = true;
                    } else {
                        unplaced.push(item);
                    }
                }
            }

            // Calculate overall efficiency & cutting perimeters
            let totalUsedSheetArea = 0;
            let totalPerimeterMm = 0;

            sheets.forEach(sheet => {
                sheet.sharedSegments = [];
                if (sheet.placements.length > 0) {
                    const w = Math.max(0, sheet.bounds.maxX - sheet.bounds.minX);
                    const h = Math.max(0, sheet.bounds.maxY - sheet.bounds.minY);
                    totalUsedSheetArea += Math.max(w * h, 1);

                    const pls = sheet.placements;
                    for (let i = 0; i < pls.length; i++) {
                        totalPerimeterMm += GeometryUtil.polygonPerimeter(pls[i].polygon);
                    }
                }
            });

            const sheetCapacity = sheets.length * (sheetWidth * sheetHeight);
            const globalEfficiency = sheetCapacity > 0 ? (totalPlacedArea / sheetCapacity) * 100 : 0;
            const compactEfficiency = totalUsedSheetArea > 0 ? (totalPlacedArea / totalUsedSheetArea) * 100 : 0;
            const lockedCount = lockedInfo ? (lockedInfo.totalLocked || 0) : 0;

            return {
                sheets: sheets,
                totalPlaced: lockedCount + (instances.length - unplaced.length),
                totalItems: lockedCount + instances.length,
                partsInHoles: partsInHolesCount,
                unplaced: unplaced,
                totalPlacedArea: totalPlacedArea,
                totalPerimeterMm: Math.round(totalPerimeterMm),
                sharedCutMm: 0,
                sharedSegments: [],
                sheetCapacity: sheetCapacity,
                globalEfficiency: Math.min(100, Number(globalEfficiency.toFixed(2))),
                compactEfficiency: Math.min(100, Number(compactEfficiency.toFixed(2)))
            };
        }

        // Finalize best result by computing common-line shared cuts only once
        finalizeBestResult(result) {
            if (!result || !result.sheets || this.config.commonLine === false) return result;
            const edgeTolerance = Math.max((this.config.spacing || 0) * 1.25, 2.5);
            let totalSharedMm = 0;
            const allSharedSegments = [];

            result.sheets.forEach(sheet => {
                sheet.sharedSegments = [];
                const pls = sheet.placements;
                if (!pls || pls.length < 2) return;

                for (let i = 0; i < pls.length; i++) {
                    for (let j = i + 1; j < pls.length; j++) {
                        // Quick AABB pre-filter
                        const b1 = pls[i].bounds;
                        const b2 = pls[j].bounds;
                        if (b1 && b2) {
                            if (b1.maxX < b2.minX - edgeTolerance || b2.maxX < b1.minX - edgeTolerance ||
                                b1.maxY < b2.minY - edgeTolerance || b2.maxY < b1.minY - edgeTolerance) {
                                continue;
                            }
                        }
                        const segs = GeometryUtil.findSharedSegments(pls[i].polygon, pls[j].polygon, edgeTolerance);
                        segs.forEach(s => {
                            totalSharedMm += s.length;
                            sheet.sharedSegments.push(s);
                            allSharedSegments.push(s);
                        });
                    }
                }
            });

            result.sharedCutMm = Math.round(totalSharedMm);
            result.sharedSegments = allSharedSegments;
            return result;
        }

        // Search for the optimal bottom-left coordinate
        findBestPositionOnSheet(sheet, rotationOptions, margin, halfSpacing, stepSize) {
            const { width, height, placements } = sheet;
            let bestCandidate = null;
            let minScore = Infinity;

            for (let r = 0; r < rotationOptions.length; r++) {
                const opt = rotationOptions[r];
                const pWidth = opt.bounds.width;
                const pHeight = opt.bounds.height;

                const maxX = width - margin - pWidth;
                const maxY = height - margin - pHeight;

                if (maxX < margin || maxY < margin) continue;

                // Contact-point heuristic: candidates adjacent to placed bounds + margin
                const candidateXs = new Set([margin]);
                const candidateYs = new Set([margin]);

                for (let p = 0; p < placements.length; p++) {
                    const pb = placements[p].bounds;
                    const rightEdge = pb.maxX + halfSpacing * 2;
                    const topEdge = pb.maxY + halfSpacing * 2;
                    if (rightEdge <= maxX) candidateXs.add(Math.round(rightEdge));
                    if (topEdge <= maxY) candidateYs.add(Math.round(topEdge));
                    if (pb.minX <= maxX) candidateXs.add(Math.round(pb.minX));
                    if (pb.minY <= maxY) candidateYs.add(Math.round(pb.minY));
                }

                // Coarse grid steps to escape local minima without combinatorial explosion
                const coarseStep = Math.max(stepSize || 25, 35);
                for (let x = margin; x <= maxX; x += coarseStep) candidateXs.add(x);
                for (let y = margin; y <= maxY; y += coarseStep) candidateYs.add(y);

                const sortedXs = Array.from(candidateXs).sort((a, b) => a - b);
                const sortedYs = Array.from(candidateYs).sort((a, b) => a - b);

                for (let xi = 0; xi < sortedXs.length; xi++) {
                    const x = sortedXs[xi];
                    if (x > maxX) break;

                    // Score pruning on X: if minimum possible score for this X exceeds minScore, stop checking all further X's
                    if ((x * 2.5 + sortedYs[0] * 1.0) >= minScore) break;

                    for (let yi = 0; yi < sortedYs.length; yi++) {
                        const y = sortedYs[yi];
                        if (y > maxY) break;

                        // Gravity score: heavily prioritize bottom-left placement
                        const score = (x * 2.5) + (y * 1.0);
                        // Score pruning on Y: subsequent Y's are strictly larger
                        if (score >= minScore) break;

                        const candidateBounds = {
                            minX: x - halfSpacing,
                            minY: y - halfSpacing,
                            maxX: x + pWidth + halfSpacing,
                            maxY: y + pHeight + halfSpacing
                        };

                        // Fast AABB Collision Pre-check with already placed items
                        let collision = false;
                        for (let p = 0; p < placements.length; p++) {
                            const pb = placements[p].bounds;
                            if (!(candidateBounds.maxX < pb.minX ||
                                candidateBounds.minX > pb.maxX ||
                                candidateBounds.maxY < pb.minY ||
                                candidateBounds.minY > pb.maxY)) {
                                
                                // AABB overlaps: Perform fast vector polygon intersection using simplified collision geometry
                                const transPoly = opt.offsetPoly ?
                                    GeometryUtil.translatePolygon(opt.offsetPoly, x, y) :
                                    GeometryUtil.translatePolygon(opt.collisionPoly || opt.poly, x, y);
                                const checkPoly = placements[p].collisionOffsetPoly || placements[p].offsetPolygon || placements[p].collisionPolygon || placements[p].polygon;
                                if (GeometryUtil.doPolygonsIntersect(transPoly, checkPoly)) {
                                    collision = true;
                                    break;
                                }
                            }
                        }

                        if (!collision) {
                            minScore = score;
                            const finalPoly = GeometryUtil.translatePolygon(opt.poly, x, y);
                            bestCandidate = {
                                x: x,
                                y: y,
                                angle: opt.angle,
                                bounds: {
                                    minX: x,
                                    minY: y,
                                    maxX: x + pWidth,
                                    maxY: y + pHeight
                                },
                                finalPolygon: finalPoly, // Full resolution!
                                collisionPolygon: GeometryUtil.translatePolygon(opt.collisionPoly || opt.poly, x, y),
                                collisionOffsetPoly: opt.offsetPoly ? GeometryUtil.translatePolygon(opt.offsetPoly, x, y) : null,
                                offsetPolygon: opt.offsetPoly ? GeometryUtil.translatePolygon(opt.offsetPoly, x, y) : finalPoly
                            };
                            break; // Greedy step for this X
                        }
                    }
                }
            }

            return bestCandidate;
        }

        // Fast synchronous greedy pack respecting any locked placements (<25ms)
        packGreedyRespectingLocks() {
            const lockedInfo = this.extractLockedPlacementsBySheet();
            const instances = this.expandInstances(lockedInfo).sort((a, b) => b.area - a.area);
            if (instances.length === 0 && lockedInfo.totalLocked === 0) {
                this.bestResult = null;
                return null;
            }
            const result = this.evaluateSequence(instances, lockedInfo);
            this.finalizeBestResult(result);
            this.bestResult = result;
            return result;
        }

        // Run full optimization loop (preserving any locked placements on the sheet)
        async startNesting() {
            this.isNesting = true;
            this.currentIteration = 0;
            const startTime = performance.now();

            const lockedInfo = this.extractLockedPlacementsBySheet();
            let instances = this.expandInstances(lockedInfo);
            if (instances.length === 0 && lockedInfo.totalLocked === 0) {
                this.isNesting = false;
                return null;
            }

            // 1. Initial Greedy Solution: Sort by area descending (largest parts first)
            instances.sort((a, b) => b.area - a.area);
            let bestResult = this.evaluateSequence(instances, lockedInfo);
            bestResult.durationMs = Math.round(performance.now() - startTime);
            this.bestResult = bestResult;

            if (this.onProgress) {
                this.onProgress(bestResult, 0);
            }

            if (instances.length <= 1) {
                this.finalizeBestResult(this.bestResult);
                this.isNesting = false;
                return this.bestResult;
            }

            // Yield to browser event loop immediately after greedy pass
            await new Promise(r => setTimeout(r, 16));

            let stagnationCount = 0;
            const maxGenerations = Math.min(this.config.maxGenerations || 15, 25);

            // 2. Iterative Optimization (Simulated Annealing / Genetic Permutation)
            while (this.isNesting && this.currentIteration < maxGenerations) {
                this.currentIteration++;

                // Clone and mutate instance sequence
                const mutated = instances.slice(0);
                if (Math.random() < this.config.mutationRate) {
                    const idx1 = Math.floor(Math.random() * mutated.length);
                    const idx2 = Math.floor(Math.random() * mutated.length);
                    const temp = mutated[idx1];
                    mutated[idx1] = mutated[idx2];
                    mutated[idx2] = temp;
                } else {
                    const idx = Math.floor(Math.random() * (mutated.length - 1));
                    const item = mutated.splice(idx, 1)[0];
                    mutated.splice(idx + 1, 0, item);
                }

                const candidate = this.evaluateSequence(mutated, lockedInfo);

                // Higher placed count OR better efficiency on same sheet count
                const isBetter = (candidate.totalPlaced > bestResult.totalPlaced) ||
                    (candidate.totalPlaced === bestResult.totalPlaced &&
                     candidate.sheets.length < bestResult.sheets.length) ||
                    (candidate.totalPlaced === bestResult.totalPlaced &&
                     candidate.sheets.length === bestResult.sheets.length &&
                     candidate.compactEfficiency > bestResult.compactEfficiency);

                if (isBetter) {
                    instances = mutated;
                    bestResult = candidate;
                    bestResult.durationMs = Math.round(performance.now() - startTime);
                    this.bestResult = bestResult;
                    stagnationCount = 0;
                } else {
                    stagnationCount++;
                }

                if (this.onProgress) {
                    this.onProgress(this.bestResult, this.currentIteration);
                }

                // If optimal packing reached or stagnated for 4 generations, stop early
                if (stagnationCount >= 4 && this.currentIteration >= 6) {
                    break;
                }

                // Yield 16ms to keep UI 60fps responsive and handle clicks/stop
                await new Promise(r => setTimeout(r, 16));
            }

            // Finalize shared cut edges once for best solution
            this.finalizeBestResult(this.bestResult);
            if (this.bestResult) {
                this.bestResult.durationMs = Math.round(performance.now() - startTime);
            }

            this.isNesting = false;
            return this.bestResult;
        }

        stopNesting() {
            this.isNesting = false;
        }

        // Export result as clean LightBurn / RDWorks / xTool Hairline Production SVG (1:1 mm, fill="none")
        exportSVG(sheetIndex = 0) {
            if (!this.bestResult || !this.bestResult.sheets[sheetIndex]) return null;
            const sheet = this.bestResult.sheets[sheetIndex];
            const { width, height, placements } = sheet;

            let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">\n`;
            svg += `  <!-- 0machine CAM Nesting Export: Sheet ${sheet.id} (${width}x${height}mm) - Hairline Cut Ready -->\n`;

            // Layer 1: Inner Hole Cutouts FIRST (#FF0000 Red Hairline — inside-first laser cut order)
            svg += `  <g id="CUT_INNER" fill="none" stroke="#FF0000" stroke-width="0.2" stroke-linejoin="round">\n`;
            placements.forEach(p => {
                if (p.polygon && p.polygon.holes && p.polygon.holes.length > 0) {
                    p.polygon.holes.forEach((hole, hIdx) => {
                        if (hole && hole.length >= 3) {
                            const holePts = hole.map(pt => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(' ');
                            svg += `    <polygon id="${p.instanceId}_hole_${hIdx}" points="${holePts}" />\n`;
                        }
                    });
                }
            });
            svg += `  </g>\n`;

            // Layer 2: Outer Part Perimeters (#FF0000 Red Hairline, fill="none")
            svg += `  <g id="CUT_OUTER" fill="none" stroke="#FF0000" stroke-width="0.2" stroke-linejoin="round">\n`;
            placements.forEach(p => {
                if (p.polygon && p.polygon.length >= 3) {
                    const pointsStr = p.polygon.map(pt => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`).join(' ');
                    svg += `    <polygon id="${p.instanceId}" data-part="${p.partId}" data-in-hole="${!!p.isInsideHole}" points="${pointsStr}" />\n`;
                }
            });
            svg += `  </g>\n`;

            // Layer 3: Optional Common-Line Shared Edges (#00E5FF Cyan Layer)
            if (sheet.sharedSegments && sheet.sharedSegments.length > 0) {
                svg += `  <g id="COMMON_LINE_CUTS" fill="none" stroke="#00E5FF" stroke-width="0.2" stroke-linecap="round">\n`;
                sheet.sharedSegments.forEach(seg => {
                    svg += `    <line x1="${seg.p1.x.toFixed(3)}" y1="${seg.p1.y.toFixed(3)}" x2="${seg.p2.x.toFixed(3)}" y2="${seg.p2.y.toFixed(3)}" />\n`;
                });
                svg += `  </g>\n`;
            }

            svg += `</svg>`;
            return svg;
        }

        // Export full nested sheet as AutoCAD R2000 / LightBurn / Ruida ASCII DXF (1:1 mm LWPOLYLINE)
        exportDXF(sheetIndex = 0) {
            if (!this.bestResult || !this.bestResult.sheets[sheetIndex]) return null;
            const sheet = this.bestResult.sheets[sheetIndex];
            const { width, height, placements } = sheet;

            const lines = [
                '0', 'SECTION',
                '2', 'HEADER',
                '9', '$ACADVER', '1', 'AC1015',
                '9', '$INSUNITS', '70', '4',
                '9', '$MEASUREMENT', '70', '1',
                '9', '$EXTMIN', '10', '0.0', '20', '0.0', '30', '0.0',
                '9', '$EXTMAX', '10', width.toFixed(3), '20', height.toFixed(3), '30', '0.0',
                '0', 'ENDSEC',
                '0', 'SECTION',
                '2', 'TABLES',
                '0', 'TABLE',
                '2', 'LAYER',
                '70', '3',
                '0', 'LAYER', '2', 'CUT_INNER', '70', '0', '62', '1', '6', 'CONTINUOUS',
                '0', 'LAYER', '2', 'CUT_OUTER', '70', '0', '62', '1', '6', 'CONTINUOUS',
                '0', 'LAYER', '2', 'COMMON_LINE', '70', '0', '62', '4', '6', 'CONTINUOUS',
                '0', 'ENDTAB',
                '0', 'ENDSEC',
                '0', 'SECTION',
                '2', 'ENTITIES'
            ];

            const appendClosedLwPolyline = (pts, layerName) => {
                if (!pts || pts.length < 3) return;
                lines.push(
                    '0', 'LWPOLYLINE',
                    '8', layerName,
                    '90', String(pts.length),
                    '70', '1'
                );
                pts.forEach(pt => {
                    const cadX = Number(pt.x).toFixed(4);
                    const cadY = Number(height - pt.y).toFixed(4);
                    lines.push('10', cadX, '20', cadY);
                });
            };

            // 1. Inner holes first (CUT_INNER — inside-first laser cut sequence)
            placements.forEach(p => {
                if (p.polygon && p.polygon.holes && p.polygon.holes.length > 0) {
                    p.polygon.holes.forEach(hole => appendClosedLwPolyline(hole, 'CUT_INNER'));
                }
            });

            // 2. Outer cut contours (CUT_OUTER)
            placements.forEach(p => {
                if (p.polygon && p.polygon.length >= 3) {
                    appendClosedLwPolyline(p.polygon, 'CUT_OUTER');
                }
            });

            // 3. Common-line shared segments (COMMON_LINE)
            if (sheet.sharedSegments && sheet.sharedSegments.length > 0) {
                sheet.sharedSegments.forEach(seg => {
                    lines.push(
                        '0', 'LINE',
                        '8', 'COMMON_LINE',
                        '10', Number(seg.p1.x).toFixed(4),
                        '20', Number(height - seg.p1.y).toFixed(4),
                        '30', '0.0',
                        '11', Number(seg.p2.x).toFixed(4),
                        '21', Number(height - seg.p2.y).toFixed(4),
                        '31', '0.0'
                    );
                });
            }

            lines.push('0', 'ENDSEC', '0', 'EOF');
            return lines.join('\n');
        }
    }

    return Nester;
}));
