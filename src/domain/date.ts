// Date du cliché : saisie à la française (jour, mois ou année) et format XMP

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export type DateInput = { ok: true; xmp: string } | { ok: false; message: string };

/** Saisie « 12/06/1987 », « 06/1987 » ou « 1987 » (séparateurs / . - ou espace) ; vide = pas de date */
export function parseDateInput(input: string): DateInput {
    const text = input.trim();
    if (text === '') {
        return { ok: true, xmp: '' };
    }
    const iso = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(text);
    const parts: (string | undefined)[] | undefined = iso
        ? [iso[3], iso[2], iso[1]]
        : /^(?:(\d{1,2})[/.\- ])?(?:(\d{1,2})[/.\- ])?(\d{4})$/.exec(text)?.slice(1);
    if (!parts) {
        return invalid();
    }
    let day: string | undefined = parts[0];
    let month: string | undefined = parts[1];
    const year = parts[2] as string;
    if (day !== undefined && month === undefined) {
        month = day;
        day = undefined;
    }
    if (month === undefined) {
        return { ok: true, xmp: year };
    }
    const m = Number(month);
    if (m < 1 || m > 12) {
        return invalid();
    }
    const mm = String(m).padStart(2, '0');
    if (day === undefined) {
        return { ok: true, xmp: `${year}-${mm}` };
    }
    const d = Number(day);
    const lastDay = new Date(Number(year), m, 0).getDate();
    if (d < 1 || d > lastDay) {
        return invalid();
    }
    return { ok: true, xmp: `${year}-${mm}-${String(d).padStart(2, '0')}` };
}

function invalid(): DateInput {
    return { ok: false, message: 'Date attendue : jour, mois ou année (12/06/1987, 06/1987 ou 1987).' };
}

/** Date XMP vers la saisie (l'heure éventuelle n'est pas montrée) */
export function formatDateInput(xmp: string): string {
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(xmp.trim());
    if (!match) {
        return xmp;
    }
    const [, year, month, day] = match;
    if (day) {
        return `${day}/${month}/${year}`;
    }
    return month ? `${month}/${year}` : year;
}

/** Date XMP en toutes lettres, pour la légende : « 12 juin 1987 », « juin 1987 », « 1987 » */
export function formatDateLong(xmp: string): string {
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(xmp.trim());
    if (!match) {
        return xmp;
    }
    const [, year, month, day] = match;
    if (!month) {
        return year;
    }
    const name = MONTHS[Number(month) - 1];
    if (!day) {
        return `${name} ${year}`;
    }
    return `${Number(day) === 1 ? '1er' : Number(day)} ${name} ${year}`;
}
