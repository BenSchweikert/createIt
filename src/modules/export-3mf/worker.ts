import { strToU8, zipSync } from 'fflate';
import { defineWorkerModule, type ExportBody, type ExportContext, type LengthUnit } from '@kernel/api';

const UNIT: Record<LengthUnit, string> = { mm: 'millimeter', cm: 'centimeter', m: 'meter', in: 'inch' };

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

/** Short decimal form without float noise, e.g. 20 instead of 20.000000381. */
const num = (v: number) => String(Number(v.toFixed(5)) || 0);

/** 3MF core model; each body becomes its own object so slicers can arrange them separately. */
export function buildModelXml(bodies: ExportBody[], context: ExportContext): string {
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<model unit="${UNIT[context.unit]}" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">`,
    `  <metadata name="Title">${escapeXml(context.name)}</metadata>`,
    '  <metadata name="Application">createIt</metadata>',
    '  <resources>',
  ];
  bodies.forEach((body, i) => {
    const p = body.positions;
    parts.push(`    <object id="${i + 1}" type="model" name="${escapeXml(body.name)}">`, '      <mesh>', '        <vertices>');
    for (let v = 0; v < p.length; v += 3) parts.push(`          <vertex x="${num(p[v]!)}" y="${num(p[v + 1]!)}" z="${num(p[v + 2]!)}"/>`);
    parts.push('        </vertices>', '        <triangles>');
    const t = body.indices;
    for (let k = 0; k < t.length; k += 3) parts.push(`          <triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
    parts.push('        </triangles>', '      </mesh>', '    </object>');
  });
  parts.push('  </resources>', '  <build>');
  bodies.forEach((_, i) => parts.push(`    <item objectid="${i + 1}"/>`));
  parts.push('  </build>', '</model>', '');
  return parts.join('\n');
}

export function write3mf(bodies: ExportBody[], context: ExportContext): Uint8Array {
  return zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      '_rels/.rels': strToU8(RELS),
      '3D/3dmodel.model': strToU8(buildModelXml(bodies, context)),
    },
    { level: 6 },
  );
}

export default defineWorkerModule({
  id: 'export-3mf',
  exporters: { 'export-3mf.3mf': write3mf },
});
