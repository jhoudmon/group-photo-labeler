// Écriture du XMP : seules les données de l'outil sont remplacées, tout le reste est conservé tel quel

import type { Face, PhotoMetadata } from './model';
import { NS, childElements, descriptions, isRdf, parseXml } from './rdf';
import { mwgFace, regionItems } from './xmp-read';
import { extendedGuid } from './jpeg';

export interface BuiltXmp {
    main: string;
    /** XMP étendu, quand le principal dépasserait la place disponible */
    extended?: string;
}

/** Propriétés dont l'outil est seul maître : retirées puis réécrites */
const MANAGED: [string, string][] = [
    [NS.dc, 'title'],
    [NS.photoshop, 'DateCreated'],
    [NS.photoshop, 'City'],
    [NS.photoshop, 'Country'],
    [NS.iptcCore, 'Location'],
    [NS.iptcExt, 'PersonInImage'],
    [NS.mwgRs, 'Regions'],
    [NS.pdg, 'Faces'],
    [NS.xmpNote, 'HasExtendedXMP'],
];

const MANAGED_REGION_FIELDS: [string, string][] = [
    [NS.mwgRs, 'Area'],
    [NS.mwgRs, 'Name'],
    [NS.mwgRs, 'Type'],
    [NS.mwgRs, 'Extensions'],
];

export function buildXmp(
    existing: Document[],
    metadata: PhotoMetadata,
    size: { width: number; height: number },
    maxMainBytes = Number.POSITIVE_INFINITY,
): BuiltXmp {
    const nodes = existing.flatMap(descriptions);
    const serializer = new XMLSerializer();
    const otherRegions = regionItems(nodes)
        .filter(item => mwgFace(item) === undefined)
        .map(item => withoutRedundantDeclarations(serializer.serializeToString(item), REGION_PREFIXES));

    const kept: string[] = [];
    for (const node of nodes) {
        removeManaged(node);
        if (!isEmpty(node)) {
            kept.push(withoutRedundantDeclarations(serializer.serializeToString(node), { rdf: NS.rdf }));
        }
    }

    const general = [...kept, generalDescription(metadata)].filter((d): d is string => d !== undefined);
    const regions = regionsDescription(metadata.faces, otherRegions, size);
    const facesList = facesListDescription(metadata.faces);

    // Ce qui déborde part dans le XMP étendu, dans cet ordre : d'abord la liste de l'outil,
    // puis les visages (digiKam ne lit pas le XMP étendu : les visages restent dans la partie principale tant que possible)
    const movable = [facesList, regions].filter((d): d is string => d !== undefined);
    for (let moved = 0; moved <= movable.length; moved++) {
        const stay = movable.slice(moved);
        const away = movable.slice(0, moved);
        if (away.length === 0) {
            const main = packet([...general, ...stay]);
            if (byteLength(main) <= maxMainBytes) {
                return { main };
            }
            continue;
        }
        const extended = xmpmeta(away);
        const note = `<rdf:Description rdf:about="" xmlns:xmpNote="${NS.xmpNote}" xmpNote:HasExtendedXMP="${extendedGuid(extended)}"/>`;
        const main = packet([...general, ...stay, note]);
        if (byteLength(main) <= maxMainBytes) {
            return { main, extended };
        }
    }
    throw new Error('Les métadonnées de cette photo sont trop volumineuses.');
}

function removeManaged(node: Element): void {
    for (const [ns, name] of MANAGED) {
        node.removeAttributeNS(ns, name);
        for (const child of childElements(node)) {
            if (child.namespaceURI === ns && child.localName === name) {
                child.remove();
            }
        }
    }
}

function isEmpty(node: Element): boolean {
    if (childElements(node).length > 0) {
        return false;
    }
    return Array.from(node.attributes).every(a => a.namespaceURI === NS.rdf || a.namespaceURI === NS.xmlns || a.name === 'xmlns');
}

function generalDescription(metadata: PhotoMetadata): string | undefined {
    const parts: string[] = [];
    const title = metadata.title.trim();
    if (title) {
        parts.push(`<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escape(title)}</rdf:li></rdf:Alt></dc:title>`);
    }
    if (metadata.date.trim()) {
        parts.push(`<photoshop:DateCreated>${escape(metadata.date.trim())}</photoshop:DateCreated>`);
    }
    const { sublocation, city, country } = metadata.location;
    if (sublocation.trim()) {
        parts.push(`<Iptc4xmpCore:Location>${escape(sublocation.trim())}</Iptc4xmpCore:Location>`);
    }
    if (city.trim()) {
        parts.push(`<photoshop:City>${escape(city.trim())}</photoshop:City>`);
    }
    if (country.trim()) {
        parts.push(`<photoshop:Country>${escape(country.trim())}</photoshop:Country>`);
    }
    const persons = personsInImage(metadata.faces);
    if (persons.length > 0) {
        parts.push(`<Iptc4xmpExt:PersonInImage><rdf:Bag>${persons.map(p => `<rdf:li>${escape(p)}</rdf:li>`).join('')}</rdf:Bag></Iptc4xmpExt:PersonInImage>`);
    }
    if (parts.length === 0) {
        return undefined;
    }
    return `<rdf:Description rdf:about="" xmlns:dc="${NS.dc}" xmlns:photoshop="${NS.photoshop}" xmlns:Iptc4xmpCore="${NS.iptcCore}" xmlns:Iptc4xmpExt="${NS.iptcExt}">${parts.join('')}</rdf:Description>`;
}

/** Noms des personnes représentées, dans l'ordre des numéros, sans doublon ni visage sans nom */
export function personsInImage(faces: Face[]): string[] {
    const sorted = [...faces].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
    return [...new Set(sorted.map(f => f.name.trim()).filter(name => name !== ''))];
}

function regionsDescription(faces: Face[], otherRegions: string[], size: { width: number; height: number }): string | undefined {
    if (faces.length === 0 && otherRegions.length === 0) {
        return undefined;
    }
    const list = [...faces.map(faceItem), ...otherRegions].join('');
    return `<rdf:Description rdf:about="" xmlns:mwg-rs="${NS.mwgRs}" xmlns:stArea="${NS.stArea}" xmlns:stDim="${NS.stDim}">`
        + `<mwg-rs:Regions rdf:parseType="Resource">`
        + `<mwg-rs:AppliedToDimensions stDim:w="${size.width}" stDim:h="${size.height}" stDim:unit="pixel"/>`
        + `<mwg-rs:RegionList><rdf:Bag>${list}</rdf:Bag></mwg-rs:RegionList>`
        + `</mwg-rs:Regions></rdf:Description>`;
}

function faceItem(face: Face): string {
    const kept = face.source ? keptFields(face.source) : { fields: [], extensionFields: [] };
    const { x, y, w, h } = face.area;
    const parts = [`<mwg-rs:Area stArea:x="${decimal(x)}" stArea:y="${decimal(y)}" stArea:w="${decimal(w)}" stArea:h="${decimal(h)}" stArea:unit="normalized"/>`];
    if (face.name.trim()) {
        parts.push(`<mwg-rs:Name>${escape(face.name.trim())}</mwg-rs:Name>`);
    }
    parts.push('<mwg-rs:Type>Face</mwg-rs:Type>');
    if (kept.extensionFields.length > 0) {
        parts.push(`<mwg-rs:Extensions rdf:parseType="Resource">${kept.extensionFields.join('')}</mwg-rs:Extensions>`);
    }
    parts.push(...kept.fields);
    return `<rdf:li rdf:parseType="Resource">${parts.join('')}</rdf:li>`;
}

/**
 * Liste de l'outil, au niveau de la photo : numéro, rang et lien de chaque visage, avec sa zone pour l'y rattacher.
 * Elle est hors des régions, que d'autres logiciels (digiKam) réécrivent entièrement en perdant ce qu'ils ne connaissent pas
 */
function facesListDescription(faces: Face[]): string | undefined {
    const items = faces
        .filter(face => face.number !== undefined || face.row !== undefined || face.link?.trim())
        .map(face => {
            const { x, y, w, h } = face.area;
            const attributes: [string, string][] = [];
            if (face.number !== undefined) {
                attributes.push(['Number', String(face.number)]);
            }
            if (face.row !== undefined) {
                attributes.push(['Row', String(face.row)]);
            }
            if (face.link?.trim()) {
                attributes.push(['Link', face.link.trim()]);
            }
            attributes.push(['X', decimal(x)], ['Y', decimal(y)], ['W', decimal(w)], ['H', decimal(h)]);
            return `<rdf:li ${attributes.map(([k, v]) => `pdg:${k}="${escape(v)}"`).join(' ')}/>`;
        });
    if (items.length === 0) {
        return undefined;
    }
    return `<rdf:Description rdf:about="" xmlns:pdg="${NS.pdg}"><pdg:Faces><rdf:Bag>${items.join('')}</rdf:Bag></pdg:Faces></rdf:Description>`;
}

/** Champs d'une région d'origine écrits par d'autres logiciels, à conserver */
function keptFields(source: string): { fields: string[]; extensionFields: string[] } {
    const item = parseXml(source).documentElement;
    const fields = structFields(item).filter(f => !isField(f, MANAGED_REGION_FIELDS));
    const extension = structFields(item).find(f => isField(f, [[NS.mwgRs, 'Extensions']]));
    const extensionFields = extension?.element ? structFields(extension.element).filter(f => f.ns !== NS.pdg) : [];
    const compact = (f: StructField) => withoutRedundantDeclarations(f.xml, REGION_PREFIXES);
    return { fields: fields.map(compact), extensionFields: extensionFields.map(compact) };
}

interface StructField {
    ns: string;
    name: string;
    xml: string;
    element?: Element;
}

/** Champs d'une structure, quelle que soit sa forme d'écriture, chacun rendu en élément XML autonome */
function structFields(node: Element): StructField[] {
    const serializer = new XMLSerializer();
    const result: StructField[] = [];
    const holders = [node, ...childElements(node).filter(e => isRdf(e, 'Description'))];
    for (const holder of holders) {
        for (const attribute of Array.from(holder.attributes)) {
            const ns = attribute.namespaceURI;
            if (!ns || ns === NS.rdf || ns === NS.xmlns || ns === NS.xml) {
                continue;
            }
            const qualified = `${attribute.prefix}:${attribute.localName}`;
            result.push({
                ns,
                name: attribute.localName,
                xml: `<${qualified} xmlns:${attribute.prefix}="${escape(ns)}">${escape(attribute.value)}</${qualified}>`,
            });
        }
        for (const child of childElements(holder)) {
            if (isRdf(child, 'Description') || !child.namespaceURI) {
                continue;
            }
            result.push({ ns: child.namespaceURI, name: child.localName, xml: serializer.serializeToString(child), element: child });
        }
    }
    return result;
}

function isField(field: StructField, list: [string, string][]): boolean {
    return list.some(([ns, name]) => field.ns === ns && field.name === name);
}

/** Préfixes déclarés par la description des régions, valables pour tout ce qu'elle contient */
const REGION_PREFIXES: Record<string, string> = { rdf: NS.rdf, 'mwg-rs': NS.mwgRs, stArea: NS.stArea, stDim: NS.stDim };

/**
 * Retire d'un fragment recopié les déclarations d'espaces de noms déjà faites plus haut avec la même adresse
 * (le sérialiseur du navigateur les répète sur chaque élément) : le XML reste équivalent, et plus court
 */
function withoutRedundantDeclarations(xml: string, declared: Record<string, string>): string {
    return xml.replace(/\s+xmlns:([\w.-]+)="([^"]*)"/g, (declaration, prefix: string, uri: string) =>
        declared[prefix] === uri.replace(/&amp;/g, '&') ? '' : declaration);
}

function packet(content: string[]): string {
    return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n${xmpmeta(content)}\n<?xpacket end="w"?>`;
}

function xmpmeta(content: string[]): string {
    return `<x:xmpmeta xmlns:x="${NS.x}" x:xmptk="Photos de groupe"><rdf:RDF xmlns:rdf="${NS.rdf}">\n${content.join('\n')}\n</rdf:RDF></x:xmpmeta>`;
}

function decimal(value: number): string {
    return String(Number(Math.min(1, Math.max(0, value)).toFixed(4)));
}

function escape(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/\r/g, '&#xD;')
        .replace(/\n/g, '&#xA;')
        .replace(/\t/g, '&#x9;');
}

function byteLength(text: string): number {
    return new TextEncoder().encode(text).length;
}
