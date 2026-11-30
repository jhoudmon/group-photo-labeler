// Ouverture et enregistrement des fichiers : remplacement sur place quand le navigateur le permet (Chrome, Edge),
// sinon téléchargement d'une copie

import type { OpenedFile } from '../state/session';

const PICKER_TYPES = [{ description: 'Photos JPEG ou PNG', accept: { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'] } }];

interface PickerWindow {
    showOpenFilePicker?: (options: unknown) => Promise<FileSystemFileHandle[]>;
}

export function canReplaceFiles(): boolean {
    return typeof (window as PickerWindow).showOpenFilePicker === 'function';
}

async function fromFile(file: File, handle?: FileSystemFileHandle): Promise<OpenedFile> {
    return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), handle };
}

/** Choix d'une photo ; rien si l'utilisateur renonce */
export async function pickFile(): Promise<OpenedFile | undefined> {
    const picker = (window as PickerWindow).showOpenFilePicker;
    if (picker) {
        try {
            const [handle] = await picker({ types: PICKER_TYPES, multiple: false });
            return await fromFile(await handle.getFile(), handle);
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                return undefined;
            }
            throw error;
        }
    }
    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.jpg,.jpeg,.png,image/jpeg,image/png';
        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            resolve(file ? await fromFile(file) : undefined);
        });
        input.addEventListener('cancel', () => resolve(undefined));
        input.click();
    });
}

/** Photo déposée par glisser-déposer (avec de quoi la remplacer, quand le navigateur le permet) */
export async function droppedFile(transfer: DataTransfer): Promise<OpenedFile | undefined> {
    const item = Array.from(transfer.items).find(i => i.kind === 'file');
    if (!item) {
        return undefined;
    }
    const withHandle = item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };
    const handlePromise = withHandle.getAsFileSystemHandle?.();
    const file = item.getAsFile();
    if (!file) {
        return undefined;
    }
    let handle: FileSystemFileHandle | undefined;
    try {
        const found = await handlePromise;
        handle = found?.kind === 'file' ? (found as FileSystemFileHandle) : undefined;
    } catch {
        handle = undefined;
    }
    return fromFile(file, handle);
}

export async function replaceFile(handle: FileSystemFileHandle, bytes: Uint8Array): Promise<void> {
    const withPermission = handle as FileSystemFileHandle & {
        requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>;
    };
    if (withPermission.requestPermission && (await withPermission.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        throw new Error('Le navigateur n’a pas autorisé l’enregistrement dans ce fichier.');
    }
    const writable = await handle.createWritable();
    await writable.write(bytes as BlobPart);
    await writable.close();
}

export function download(bytes: Uint8Array, name: string, type: string): void {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
