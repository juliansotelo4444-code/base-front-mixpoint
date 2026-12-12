import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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
    plugins: [react(), emitVersionJsonPlugin(APP_VERSION)],
    define: {
        'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION)
    },
    server: {
        host: '0.0.0.0',
        port: 5173
    }
});
