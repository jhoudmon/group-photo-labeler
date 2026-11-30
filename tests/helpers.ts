import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'pdg-'));
let counter = 0;

export function fixture(name: string): Uint8Array {
    return new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));
}

/** Lecture indépendante par exiftool : contrôle des fichiers écrits par l'outil */
export function exiftool(bytes: Uint8Array, extension: string, ...args: string[]): Record<string, unknown> {
    const file = join(directory, `photo-${counter++}.${extension}`);
    writeFileSync(file, bytes);
    const output = execFileSync('exiftool', ['-j', '-struct', ...args, file], { encoding: 'utf8' });
    return JSON.parse(output)[0];
}

/** Modification par exiftool (pour imiter un autre logiciel qui réécrit la photo) */
export function exiftoolRewrite(bytes: Uint8Array, extension: string, ...args: string[]): Uint8Array {
    const file = join(directory, `photo-${counter++}.${extension}`);
    writeFileSync(file, bytes);
    execFileSync('exiftool', ['-q', '-overwrite_original', ...args, file]);
    return new Uint8Array(readFileSync(file));
}

/** Avertissements et erreurs d'exiftool sur la structure du fichier et de son XMP (à comparer à ceux de l'original) */
export function exiftoolValidate(bytes: Uint8Array, extension: string): string[] {
    const result = exiftool(bytes, extension, '-validate', '-warning', '-error', '-a');
    return Object.entries(result)
        .filter(([key]) => key.startsWith('Warning') || key.startsWith('Error'))
        .map(([, value]) => String(value));
}
