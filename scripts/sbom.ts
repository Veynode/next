import type { Part } from "./notices";

/** One word or more of SPDX's, such as `MIT OR Apache-2.0`. What else a package may say is only a name. */
const IS_SPDX = /^\(*[\w.+-]+\)*( (AND|OR|WITH) \(*[\w.+-]+\)*)*$/;
const licencesOf = (licence: string) =>
  IS_SPDX.test(licence) ? [{ expression: licence }] : [{ license: { name: licence } }];

type About = { name: string; version: string; licence: string; commit?: string | undefined };

/**
 * What a program is made of, for whoever looks up whether a weakness that became known is in it: a "software bill of
 * materials", as CycloneDX 1.6 writes it. Like the notices it names a few too many.
 */
export function sbom({ name, version, licence, commit }: About, parts: Part[]): string {
  const purl = purlOf("npm", name, version);
  const known = new Set(parts.map(({ id }) => id));
  const needed = new Set(parts.flatMap(({ needs }) => needs));
  return `${JSON.stringify(
    {
      $schema: "http://cyclonedx.org/schema/bom-1.6.schema.json",
      bomFormat: "CycloneDX",
      specVersion: "1.6",
      serialNumber: `urn:uuid:${crypto.randomUUID()}`,
      version: 1,
      metadata: {
        timestamp: new Date().toISOString(),
        component: {
          ...{ type: "application", "bom-ref": purl, name, version, purl, licenses: licencesOf(licence) },
          ...(commit && { properties: [{ name: "veynode:commit", value: commit }] }),
        },
      },
      components: parts.map((part) => ({
        ...{ type: part.isProgram ? "application" : "library", "bom-ref": part.id, name: part.name },
        ...(part.version && { version: part.version }),
        ...(part.sha256 && { hashes: [{ alg: "SHA-256", content: part.sha256 }] }),
        ...(part.licence && { licenses: licencesOf(part.licence) }),
        ...(part.purl && { purl: part.purl }),
        ...(part.url && { externalReferences: [{ type: "distribution", url: part.url }] }),
      })),
      dependencies: [
        // What nothing else brings, we do.
        { ref: purl, dependsOn: parts.flatMap(({ id, isOurs }) => (isOurs || !needed.has(id) ? [id] : [])) },
        ...parts.map(({ id, needs }) => ({ ref: id, dependsOn: [...new Set(needs)].filter((one) => known.has(one)) })),
      ],
    },
    null,
    2,
  )}\n`;
}

/** The name that a package has in all registries together. */
export const purlOf = (kind: "npm" | "cargo", name: string, version: string): string =>
  `pkg:${kind}/${name.replace("@", "%40")}@${encodeURIComponent(version)}`;

/** The engine of the desktop, by the file that comes with it: `sourcesText` in build-screen-relay.ts writes that. */
export function partsOfEngine(sources: string): Part[] {
  const parts = sources.split("\n").flatMap((line): Part[] => {
    // Such as "Opus 1.6 (BSD-3-Clause): https://…", or a commit behind it.
    const [, name, version, licence, url, commit] =
      /(\S+?)(?: (\d[\w.]*))? \(([^)]+)\): (https:\S+)(?: at (\w+))?$/.exec(line) ?? [];
    return name && url ? [{ id: name, name, version: version ?? commit ?? "", licence, url, needs: [] }] : [];
  });
  const [engine, ...others] = parts;
  if (engine?.name !== "screen-relay" || others.length < 3 || parts.some(({ version }) => !version))
    throw new Error(`What the engine is built from cannot be read:\n${sources}`);
  return [{ ...engine, isProgram: true, isOurs: true, needs: others.map(({ id }) => id) }, ...others];
}
