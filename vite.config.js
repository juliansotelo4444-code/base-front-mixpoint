import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const APP_VERSION = String(Date.now());

function emitVersionJsonPlugin(version) {
    return {
        name: 'emit-version-json',
        writeBundle(options) {
            const outDir = options?.dir || path.resolve(process.cwd(), 'dist');
            fs.mkdirSync(outDir, { recursive: true });
            fs.writeFileSync(
                path.join(outDir, 'version.json'),
                JSON.stringify({ version, generated_at: new Date().toISOString() }, null, 2)
            );
        }
    };
}

export default defineConfig({
    plugins: [
        react(),
        emitVersionJsonPlugin(APP_VERSION),
        VitePWA({
            registerType: 'autoUpdate',
            strategies: 'generateSW',
            filename: 'sw.js',
            injectRegister: false,
            includeAssets: [
                'favicon.svg',
                'icons.svg',
                'logo-mixpoint.png',
                'sw-push.js',
                'tactical_hud.jpg'
            ],
            manifest: {
                name: 'Mix Point Gestión',
                short_name: 'Mix Point',
                description: 'Sistema de gestión, logística y repartos Mix Point',
                lang: 'es-AR',
                start_url: '/',
                scope: '/',
                display: 'standalone',
                orientation: 'portrait-primary',
                theme_color: '#131722',
                background_color: '#0d111a',
                icons: [
                    {
                        src: '/logo-mixpoint.png',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'any maskable'
                    },
                    {
                        src: '/logo-mixpoint.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'any maskable'
                    },
                    {
                        src: '/favicon.svg',
                        sizes: 'any',
                        type: 'image/svg+xml'
                    }
                ]
            },
            workbox: {
                importScripts: ['/sw-push.js'],
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,webmanifest}'],
                globIgnores: [
                    '**/version.json',
                    'catalogo/**',
                    'manual/**',
                    'assets/*.{jpg,jpeg,png,webp}',
                    'tactical_hud.jpg'
                ],
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
                clientsClaim: true,
                skipWaiting: true,
                cleanupOutdatedCaches: true,
                navigateFallback: '/index.html',
                navigateFallbackDenylist: [/^\/api\//, /^\/version\.json/],
                runtimeCaching: [
                    {
                        urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-stylesheets',
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365
                            }
                        }
                    },
                    {
                        urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-webfonts',
                            expiration: {
                                maxEntries: 25,
                                maxAgeSeconds: 60 * 60 * 24 * 365
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    },
                    {
                        urlPattern: ({ request }) => request.destination === 'image' || request.destination === 'font',
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'mixpoint-static-media',
                            expiration: {
                                maxEntries: 150,
                                maxAgeSeconds: 60 * 60 * 24 * 30
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    },
                    {
                        urlPattern: ({ url, request }) => (
                            request.method === 'GET' &&
                            url.pathname.startsWith('/api/') &&
                            !url.pathname.startsWith('/api/health') &&
                            !url.pathname.startsWith('/api/auth/')
                        ),
                        handler: 'NetworkFirst',
                        options: {
                            cacheName: 'mixpoint-api-get-cache',
                            networkTimeoutSeconds: 4,
                            expiration: {
                                maxEntries: 200,
                                maxAgeSeconds: 60 * 60 * 24 * 7
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    }
                ]
            },
            devOptions: {
                enabled: false
            }
        })
    ],
    define: {
        'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION)
    },
    server: {
        host: '0.0.0.0',
        port: 5173
    }
});
