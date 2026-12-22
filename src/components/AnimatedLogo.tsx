import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';

interface AnimatedLogoProps {
    size?: number;
    showWordmark?: boolean;
    playOnMount?: boolean;
}

interface SparkSpec {
    ox: number;
    oy: number;
    dx: number;
    dy: number;
    grav: number;
    len: number;
    w: number;
    color: string;
    delay: number;
    dur: number;
    angle: number;
}

const withAngle = (
    arr: Omit<SparkSpec, 'angle'>[]
): SparkSpec[] =>
    arr.map((s) => ({
        ...s,
        angle: Math.round((Math.atan2(s.dy, s.dx) * 180) / Math.PI),
    }));

// Phase A (0–420ms): Sparks shedding behind the descending 45° slash ("lkhett")
const DESCEND_SPARKS = withAngle([
    { ox: 82, oy: 27, dx: -26, dy: -16, grav: 22, len: 12, w: 2.2, color: '#FFFFFF', delay: 40, dur: 320 },
    { ox: 80, oy: 31, dx: 24, dy: -14, grav: 24, len: 10, w: 2.0, color: '#FFD166', delay: 80, dur: 340 },
    { ox: 74, oy: 41, dx: -32, dy: -10, grav: 28, len: 14, w: 2.4, color: '#FFF1C2', delay: 145, dur: 360 },
    { ox: 73, oy: 43, dx: 28, dy: 8, grav: 26, len: 11, w: 2.0, color: '#FE7733', delay: 185, dur: 350 },
    { ox: 67, oy: 54, dx: -28, dy: 14, grav: 30, len: 13, w: 2.2, color: '#FFFFFF', delay: 255, dur: 360 },
    { ox: 66, oy: 56, dx: 30, dy: -18, grav: 24, len: 12, w: 2.1, color: '#FFD166', delay: 300, dur: 340 },
]);

// Phase B (390–860ms): Explosive welding spark burst at collision point (62, 64)
const COLLISION_SPARKS = withAngle([
    { ox: 62, oy: 64, dx: -46, dy: -36, grav: 26, len: 18, w: 2.6, color: '#FFFFFF', delay: 395, dur: 430 },
    { ox: 62, oy: 64, dx: -52, dy: -10, grav: 32, len: 15, w: 2.2, color: '#FFD166', delay: 405, dur: 460 },
    { ox: 62, oy: 64, dx: -34, dy: 30, grav: 30, len: 14, w: 2.1, color: '#FE7733', delay: 415, dur: 440 },
    { ox: 62, oy: 64, dx: 14, dy: -48, grav: 28, len: 17, w: 2.5, color: '#FFF1C2', delay: 400, dur: 420 },
    { ox: 62, oy: 64, dx: 48, dy: -40, grav: 26, len: 19, w: 2.6, color: '#FFFFFF', delay: 410, dur: 450 },
    { ox: 62, oy: 64, dx: 58, dy: -12, grav: 30, len: 16, w: 2.3, color: '#FFD166', delay: 425, dur: 470 },
    { ox: 62, oy: 64, dx: 44, dy: 32, grav: 32, len: 15, w: 2.2, color: '#FE7733', delay: 435, dur: 460 },
    { ox: 62, oy: 64, dx: -16, dy: -44, grav: 24, len: 13, w: 2.0, color: '#FFD166', delay: 455, dur: 380 },
    { ox: 62, oy: 64, dx: 26, dy: 38, grav: 28, len: 12, w: 2.0, color: '#FFF1C2', delay: 470, dur: 390 },
    { ox: 62, oy: 64, dx: -28, dy: 40, grav: 26, len: 11, w: 1.9, color: '#FE7733', delay: 495, dur: 360 },
]);

// Phase C (520–1380ms): Sparks peeling off M -> A -> C -> H -> I -> N -> E and off the end of E
const MACHINE_SPARKS = withAngle([
    // M
    { ox: 132, oy: 64, dx: -12, dy: -32, grav: 26, len: 12, w: 2.1, color: '#FFFFFF', delay: 525, dur: 340 },
    { ox: 166, oy: 63, dx: 18, dy: 24, grav: 28, len: 11, w: 2.0, color: '#FFD166', delay: 575, dur: 360 },
    // A
    { ox: 216, oy: 66, dx: -8, dy: -36, grav: 28, len: 13, w: 2.2, color: '#FFF1C2', delay: 655, dur: 370 },
    { ox: 226, oy: 66, dx: 22, dy: 22, grav: 30, len: 11, w: 1.9, color: '#FE7733', delay: 690, dur: 350 },
    // C
    { ox: 274, oy: 64, dx: -10, dy: -34, grav: 26, len: 12, w: 2.1, color: '#FFFFFF', delay: 755, dur: 340 },
    { ox: 282, oy: 64, dx: 16, dy: 26, grav: 28, len: 10, w: 1.9, color: '#FFD166', delay: 790, dur: 350 },
    // H
    { ox: 337, oy: 64, dx: -6, dy: -38, grav: 30, len: 14, w: 2.2, color: '#FFF1C2', delay: 855, dur: 370 },
    { ox: 345, oy: 64, dx: 20, dy: 24, grav: 28, len: 11, w: 2.0, color: '#FE7733', delay: 890, dur: 360 },
    // I
    { ox: 381, oy: 64, dx: -10, dy: -30, grav: 24, len: 11, w: 2.0, color: '#FFFFFF', delay: 935, dur: 320 },
    // N
    { ox: 424, oy: 64, dx: 14, dy: -34, grav: 28, len: 13, w: 2.2, color: '#FFD166', delay: 1005, dur: 350 },
    { ox: 432, oy: 64, dx: 18, dy: 26, grav: 28, len: 11, w: 1.9, color: '#FE7733', delay: 1040, dur: 350 },
    // E + final pop right off the end of E (500, 64)
    { ox: 476, oy: 64, dx: 10, dy: -32, grav: 26, len: 12, w: 2.1, color: '#FFF1C2', delay: 1095, dur: 340 },
    { ox: 500, oy: 64, dx: 36, dy: -32, grav: 26, len: 17, w: 2.6, color: '#FFFFFF', delay: 1135, dur: 410 },
    { ox: 500, oy: 64, dx: 44, dy: -4, grav: 30, len: 15, w: 2.3, color: '#FFD166', delay: 1145, dur: 430 },
    { ox: 500, oy: 64, dx: 32, dy: 28, grav: 32, len: 14, w: 2.1, color: '#FE7733', delay: 1155, dur: 420 },
    { ox: 500, oy: 64, dx: 20, dy: -40, grav: 28, len: 12, w: 2.0, color: '#FFF1C2', delay: 1165, dur: 390 },
]);

const ALL_SPARKS: SparkSpec[] = [...DESCEND_SPARKS, ...COLLISION_SPARKS, ...MACHINE_SPARKS];

function prefersReducedMotion(): boolean {
    return (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

/**
 * Pixel-exact layered original 0Machine logo (512x128) choreography:
 * 1. CNC gear ("engrenage") rotates around the 0 center
 * 2. Orange zigzag arrow ("sahm") rises up from the bottom
 * 3. Diagonal orange slash ("lkhett") drops down from the top trailing sparks
 * 4. Collision at (62, 64) triggers a white-gold welding flash + spark burst
 * 5. Spark comet + molten masked glow travel through MACHINE to the end of E
 */
export function AnimatedLogo({
    size = 34,
    showWordmark: _showWordmark = true,
    playOnMount = false,
}: AnimatedLogoProps) {
    const rawId = useId();
    const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
    const glowId = `omWeldGlow_${uid}`;
    const sparkGradId = `omWeldGrad_${uid}`;
    const cometGradId = `omCometGrad_${uid}`;

    const height = size;
    const width = Math.round(size * 4);

    const [burstId, setBurstId] = useState(playOnMount ? 1 : 0);
    const [isBursting, setIsBursting] = useState(playOnMount && Platform.OS === 'web');
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastTriggerRef = useRef(0);

    useEffect(() => {
        if (!playOnMount || Platform.OS !== 'web') return undefined;
        if (prefersReducedMotion()) {
            setIsBursting(false);
            return undefined;
        }
        timerRef.current = setTimeout(() => {
            setIsBursting(false);
        }, 1620);
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, [playOnMount]);

    const triggerBurst = useCallback(() => {
        if (Platform.OS !== 'web' || prefersReducedMotion()) return;
        if (isBursting) return;
        const now = Date.now();
        if (now - lastTriggerRef.current < 300) return;
        lastTriggerRef.current = now;

        if (timerRef.current) clearTimeout(timerRef.current);
        setBurstId((id) => id + 1);
        setIsBursting(true);
        timerRef.current = setTimeout(() => {
            setIsBursting(false);
        }, 1620);
    }, [isBursting]);

    if (Platform.OS !== 'web') {
        return (
            <View style={[styles.wrap, { width, height }]}>
                <Image
                    source={{ uri: '/logo.png' }}
                    style={{ width, height }}
                    resizeMode="contain"
                    accessibilityLabel="0Machine"
                />
            </View>
        );
    }

    const layerStyle: React.CSSProperties = {
        position: 'absolute',
        inset: 0,
        display: 'block',
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        pointerEvents: 'none',
    };

    return React.createElement(
        'span',
        {
            'data-om-logo': 'true',
            'data-om-logo-mount': playOnMount ? 'true' : 'false',
            'data-bursting': isBursting ? 'true' : 'false',
            onMouseEnter: triggerBurst,
            onClick: triggerBurst,
            style: {
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                width,
                height,
                flexShrink: 0,
                overflow: 'visible',
                cursor: 'pointer',
                userSelect: 'none',
            } as React.CSSProperties,
        },
        // 5 persistent bit-exact original logo layers
        React.createElement('img', {
            src: '/logo-parts/logo-cad.png',
            alt: '0Machine',
            width,
            height,
            draggable: false,
            className: 'om-part-cad',
            style: layerStyle,
        }),
        React.createElement('img', {
            src: '/logo-parts/logo-gear.png',
            alt: '',
            'aria-hidden': true,
            width,
            height,
            draggable: false,
            className: 'om-part-gear',
            style: layerStyle,
        }),
        React.createElement('img', {
            src: '/logo-parts/logo-arrow.png',
            alt: '',
            'aria-hidden': true,
            width,
            height,
            draggable: false,
            className: 'om-part-arrow',
            style: layerStyle,
        }),
        React.createElement('img', {
            src: '/logo-parts/logo-slash.png',
            alt: '',
            'aria-hidden': true,
            width,
            height,
            draggable: false,
            className: 'om-part-slash',
            style: layerStyle,
        }),
        React.createElement('img', {
            src: '/logo-parts/logo-word.png',
            alt: '',
            'aria-hidden': true,
            width,
            height,
            draggable: false,
            className: 'om-part-word',
            style: layerStyle,
        }),
        // Molten spark highlight masked strictly inside the MACHINE letters
        React.createElement(
            'span',
            {
                'aria-hidden': true,
                className: 'om-word-spark-mask',
                style: {
                    position: 'absolute',
                    inset: 0,
                    overflow: 'hidden',
                    pointerEvents: 'none',
                } as React.CSSProperties,
            },
            isBursting
                ? React.createElement('span', {
                      key: `wordbeam-${burstId}`,
                      className: 'om-word-spark-beam',
                  })
                : null
        ),
        // Overflow-visible SVG spark choreography overlay (exact 512x128 viewBox units)
        isBursting
            ? React.createElement(
                  'svg',
                  {
                      key: `spark-${burstId}`,
                      viewBox: '0 0 512 128',
                      fill: 'none',
                      xmlns: 'http://www.w3.org/2000/svg',
                      'aria-hidden': true,
                      className: 'om-spark-overlay',
                      style: {
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          overflow: 'visible',
                          pointerEvents: 'none',
                      } as React.CSSProperties,
                  },
                  React.createElement(
                      'defs',
                      null,
                      React.createElement(
                          'filter',
                          {
                              id: glowId,
                              x: '-60%',
                              y: '-60%',
                              width: '220%',
                              height: '220%',
                          },
                          React.createElement('feGaussianBlur', {
                              stdDeviation: '2.6',
                              result: 'blur',
                          }),
                          React.createElement(
                              'feMerge',
                              null,
                              React.createElement('feMergeNode', { in: 'blur' }),
                              React.createElement('feMergeNode', { in: 'SourceGraphic' })
                          )
                      ),
                      React.createElement(
                          'linearGradient',
                          {
                              id: sparkGradId,
                              x1: '0%',
                              y1: '0%',
                              x2: '100%',
                              y2: '0%',
                          },
                          React.createElement('stop', {
                              offset: '0%',
                              stopColor: '#FE7733',
                              stopOpacity: '0.1',
                          }),
                          React.createElement('stop', {
                              offset: '65%',
                              stopColor: '#FFE08A',
                              stopOpacity: '0.95',
                          }),
                          React.createElement('stop', {
                              offset: '100%',
                              stopColor: '#FFFFFF',
                              stopOpacity: '1',
                          })
                      ),
                      React.createElement(
                          'linearGradient',
                          {
                              id: cometGradId,
                              x1: '0%',
                              y1: '0%',
                              x2: '100%',
                              y2: '0%',
                          },
                          React.createElement('stop', {
                              offset: '0%',
                              stopColor: '#FE7733',
                              stopOpacity: '0',
                          }),
                          React.createElement('stop', {
                              offset: '55%',
                              stopColor: '#FE7733',
                              stopOpacity: '0.7',
                          }),
                          React.createElement('stop', {
                              offset: '88%',
                              stopColor: '#FFE08A',
                              stopOpacity: '0.98',
                          }),
                          React.createElement('stop', {
                              offset: '100%',
                              stopColor: '#FFFFFF',
                              stopOpacity: '1',
                          })
                      )
                  ),
                  // Phase A: Descending laser slash beam core
                  React.createElement('line', {
                      className: 'om-top-cut-line',
                      x1: '88',
                      y1: '21',
                      x2: '58',
                      y2: '66',
                      stroke: '#FFF7ED',
                      strokeWidth: '4.2',
                      strokeLinecap: 'round',
                      filter: `url(#${glowId})`,
                  }),
                  // Phase A: Descending white-hot laser tip
                  React.createElement(
                      'g',
                      { className: 'om-top-cut-head' },
                      React.createElement('circle', {
                          r: '13',
                          fill: '#FE7733',
                          opacity: '0.58',
                          filter: `url(#${glowId})`,
                      }),
                      React.createElement('circle', {
                          r: '7.5',
                          fill: '#FFD166',
                          opacity: '0.88',
                      }),
                      React.createElement('circle', {
                          r: '3.8',
                          fill: '#FFFFFF',
                      })
                  ),
                  // Phase B: Collision welding flash at (62, 64)
                  React.createElement(
                      'g',
                      { className: 'om-collision-flash' },
                      React.createElement('circle', {
                          r: '24',
                          fill: '#FE7733',
                          opacity: '0.52',
                          filter: `url(#${glowId})`,
                      }),
                      React.createElement('circle', {
                          r: '14',
                          fill: '#FFD166',
                          opacity: '0.9',
                      }),
                      React.createElement('circle', {
                          r: '7.5',
                          fill: '#FFFFFF',
                      })
                  ),
                  // Phase C: Horizontal spark comet racing straight through MACHINE
                  React.createElement(
                      'g',
                      { className: 'om-word-comet' },
                      React.createElement('rect', {
                          x: '-58',
                          y: '-3.5',
                          width: '58',
                          height: '7',
                          rx: '3.5',
                          fill: `url(#${cometGradId})`,
                          filter: `url(#${glowId})`,
                      }),
                      React.createElement('circle', {
                          r: '12',
                          fill: '#FE7733',
                          opacity: '0.5',
                          filter: `url(#${glowId})`,
                      }),
                      React.createElement('circle', {
                          r: '6.5',
                          fill: '#FFD166',
                          opacity: '0.9',
                      }),
                      React.createElement('circle', {
                          r: '3.4',
                          fill: '#FFFFFF',
                      })
                  ),
                  // All ballistic sparks (Phase A + Phase B + Phase C)
                  ALL_SPARKS.map((s, idx) =>
                      React.createElement(
                          'g',
                          {
                              key: idx,
                              transform: `translate(${s.ox}, ${s.oy})`,
                          },
                          React.createElement(
                              'g',
                              {
                                  className: 'om-weld-spark',
                                  style: {
                                      '--dx': `${s.dx}px`,
                                      '--dy': `${s.dy}px`,
                                      '--grav': `${s.grav}px`,
                                      '--delay': `${s.delay}ms`,
                                      '--dur': `${s.dur}ms`,
                                  } as React.CSSProperties,
                              },
                              React.createElement('line', {
                                  x1: -s.len,
                                  y1: 0,
                                  x2: 0,
                                  y2: 0,
                                  transform: `rotate(${s.angle})`,
                                  stroke:
                                      s.color === '#FFFFFF'
                                          ? `url(#${sparkGradId})`
                                          : s.color,
                                  strokeWidth: s.w,
                                  strokeLinecap: 'round',
                              })
                          )
                      )
                  )
              )
            : null
    ) as unknown as React.ReactElement;
}

const styles = StyleSheet.create({
    wrap: {
        position: 'relative',
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 0,
        overflow: 'visible',
    },
});
