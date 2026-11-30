// Lecture du XMP (RDF/XML) sous toutes ses formes : propriété en attribut ou en élément, structure abrégée ou non

export const NS = {
    x: 'adobe:ns:meta/',
    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    xml: 'http://www.w3.org/XML/1998/namespace',
    xmlns: 'http://www.w3.org/2000/xmlns/',
    dc: 'http://purl.org/dc/elements/1.1/',
    photoshop: 'http://ns.adobe.com/photoshop/1.0/',
    iptcCore: 'http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/',
    iptcExt: 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/',
    exif: 'http://ns.adobe.com/exif/1.0/',
    tiff: 'http://ns.adobe.com/tiff/1.0/',
    xmpNote: 'http://ns.adobe.com/xmp/note/',
    mwgRs: 'http://www.metadataworkinggroup.com/schemas/regions/',
    stArea: 'http://ns.adobe.com/xmp/sType/Area#',
    stDim: 'http://ns.adobe.com/xap/1.0/sType/Dimensions#',
    mp: 'http://ns.microsoft.com/photo/1.2/',
    mpri: 'http://ns.microsoft.com/photo/1.2/t/RegionInfo#',
    mpreg: 'http://ns.microsoft.com/photo/1.2/t/Region#',
    /** Espace de noms de l'outil : numéro, rang et lien de chaque visage */
    pdg: 'http://ns.photos-de-groupe.org/1.0/',
} as const;

export type Value = string | Element;

export function parseXml(text: string): Document {
    const doc = new DOMParser().parseFromString(text.replace(/\0+$/, '').trim(), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
        throw new Error('Les métadonnées XMP de cette photo sont illisibles.');
    }
    return doc;
}

export function rdfRoot(doc: Document): Element | undefined {
    return doc.getElementsByTagNameNS(NS.rdf, 'RDF')[0];
}

export function childElements(node: Element): Element[] {
    return Array.from(node.children);
}

export function isRdf(node: Element, localName: string): boolean {
    return node.namespaceURI === NS.rdf && node.localName === localName;
}

/** Descriptions de premier niveau d'un document XMP */
export function descriptions(doc: Document): Element[] {
    const root = rdfRoot(doc);
    return root ? childElements(root).filter(e => isRdf(e, 'Description')) : [];
}

/**
 * Champ d'une structure ou propriété d'une description : en attribut, en élément enfant,
 * ou dans une rdf:Description intermédiaire
 */
export function field(node: Element, ns: string, name: string): Value | undefined {
    const candidates = [node, ...childElements(node).filter(e => isRdf(e, 'Description'))];
    for (const candidate of candidates) {
        if (candidate.hasAttributeNS(ns, name)) {
            return candidate.getAttributeNS(ns, name) ?? '';
        }
        const child = childElements(candidate).find(e => e.namespaceURI === ns && e.localName === name);
        if (child) {
            return child;
        }
    }
    return undefined;
}

/** Première valeur trouvée parmi plusieurs descriptions */
export function property(nodes: Element[], ns: string, name: string): Value | undefined {
    for (const node of nodes) {
        const value = field(node, ns, name);
        if (value !== undefined) {
            return value;
        }
    }
    return undefined;
}

/** Valeur simple : texte de l'attribut ou de l'élément (sans structure) */
export function text(value: Value | undefined): string | undefined {
    if (value === undefined || typeof value === 'string') {
        return value;
    }
    if (value.hasAttributeNS(NS.rdf, 'resource')) {
        return value.getAttributeNS(NS.rdf, 'resource') ?? '';
    }
    if (childElements(value).length > 0) {
        return undefined;
    }
    return value.textContent ?? '';
}

/** Éléments d'une liste (rdf:Bag, rdf:Seq ou rdf:Alt) */
export function items(value: Value | undefined): Element[] {
    if (value === undefined || typeof value === 'string') {
        return [];
    }
    const container = childElements(value).find(e => isRdf(e, 'Bag') || isRdf(e, 'Seq') || isRdf(e, 'Alt'));
    return container ? childElements(container).filter(e => isRdf(e, 'li')) : [];
}

/** Texte d'une valeur multilingue : la langue par défaut, sinon la première */
export function altText(value: Value | undefined): string | undefined {
    const list = items(value);
    if (list.length === 0) {
        return text(value);
    }
    const preferred = list.find(li => li.getAttributeNS(NS.xml, 'lang') === 'x-default') ?? list[0];
    return text(preferred);
}

export function numberValue(value: Value | undefined): number | undefined {
    const raw = text(value);
    if (raw === undefined || raw.trim() === '') {
        return undefined;
    }
    const number = Number(raw.trim());
    return Number.isFinite(number) ? number : undefined;
}
