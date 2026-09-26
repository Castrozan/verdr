import { XMLParser, XMLValidator } from "fast-xml-parser";

export type XmlElement = Record<string, unknown>;

export class UnsupportedEvidenceError extends Error {}

export function parseXml(text: string): XmlElement {
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new UnsupportedEvidenceError(
      "XML document type and entity declarations are unsupported",
    );
  const validation = XMLValidator.validate(text);
  if (validation !== true) throw new Error(validation.err.msg);
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    alwaysCreateTextNode: true,
  }).parse(text) as XmlElement;
}

export function element(value: unknown, label: string): XmlElement {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`Expected XML element: ${label}`);
  return value as XmlElement;
}

export function children(parent: XmlElement, name: string): XmlElement[] {
  const value = parent[name];
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value]).map((item) =>
    item === "" ? {} : element(item, name),
  );
}

export function attribute(
  parent: XmlElement,
  name: string,
): string | undefined {
  const value = parent[`@${name}`];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`Invalid ${name} attribute`);
  return value;
}

export function requiredAttribute(parent: XmlElement, name: string): string {
  const value = attribute(parent, name);
  if (!value?.trim()) throw new Error(`Missing ${name} attribute`);
  return value;
}

export function numberAttribute(
  parent: XmlElement,
  name: string,
  integer = false,
): number | undefined {
  const value = attribute(parent, name);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (
    !value.trim() ||
    !Number.isFinite(parsed) ||
    parsed < 0 ||
    (integer && !Number.isInteger(parsed))
  )
    throw new Error(`Invalid nonnegative ${name} attribute: ${value}`);
  return parsed;
}

export function content(parent: XmlElement): string {
  const value = parent["#text"];
  return typeof value === "string" ? value : "";
}

export function reconcile(
  parent: XmlElement,
  name: string,
  actual: number,
): void {
  const declared = numberAttribute(parent, name, true);
  if (declared !== undefined && declared !== actual)
    throw new Error(
      `Declared ${name}=${declared} disagrees with observed ${actual}`,
    );
}
