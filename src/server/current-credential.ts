// Copyright (c) 2026 OpenAgenet contributors
//
// Initial author: JINLIANG XU
// Email: jlxufly@gmail.com

import crypto from "node:crypto";

const contexts = [
  "https://www.w3.org/ns/credentials/v2",
  "https://www.openagenet.xyz/ns/credentials",
];
const schemaId = "https://www.openagenet.xyz/schemas/credentials/OANResourceRegistrationCredential.json";
const multikeyPrefix = Buffer.from([0xed, 0x01]);

export function verifyCurrentResourceRegistrationCredential(
  credential: any,
  resourcePackage: any,
  registrarDidDocument: any,
  statusResponse: any,
  now = new Date(),
): { type: string[]; issuer: string; subject: string } {
  if (!sameArray(credential?.["@context"], contexts)) throw new Error("service_registration_credential_context_invalid");
  if (credential?.issuanceDate !== undefined || credential?.expirationDate !== undefined) {
    throw new Error("service_registration_credential_legacy_time_invalid");
  }
  const validFrom = parseTimestamp(credential?.validFrom, "service_registration_credential_valid_from_invalid");
  if (validFrom.getTime() > now.getTime() + 30_000) throw new Error("service_registration_credential_not_yet_valid");
  if (credential?.validUntil !== undefined
    && parseTimestamp(credential.validUntil, "service_registration_credential_valid_until_invalid").getTime() <= now.getTime()) {
    throw new Error("service_registration_credential_expired");
  }
  const types = credentialTypes(credential);
  if (!types.has("OANResourceRegistrationCredential")) throw new Error("service_registration_credential_type_invalid");
  const issuer = credential?.issuer;
  if (issuer !== registrarDidDocument?.id) throw new Error("service_registration_credential_issuer_mismatch");
  if (credential?.credentialSchema?.id !== schemaId || credential?.credentialSchema?.type !== "JsonSchema") {
    throw new Error("service_registration_credential_schema_invalid");
  }
  const proof = credential?.proof;
  if (!sameArray(proof?.["@context"], contexts)
    || proof?.type !== "DataIntegrityProof"
    || proof?.cryptosuite !== "eddsa-jcs-2022"
    || proof?.proofPurpose !== "assertionMethod"
    || typeof proof?.created !== "string"
    || typeof proof?.verificationMethod !== "string"
    || typeof proof?.proofValue !== "string") {
    throw new Error("service_registration_credential_proof_invalid");
  }
  parseTimestamp(proof.created, "service_registration_credential_proof_invalid");
  const method = (registrarDidDocument?.verificationMethod ?? []).find((candidate: any) => candidate?.id === proof.verificationMethod);
  if (!method
    || method.type !== "Multikey"
    || method.controller !== issuer
    || !(registrarDidDocument?.assertionMethod ?? []).includes(method.id)
    || typeof method.publicKeyMultibase !== "string") {
    throw new Error("service_registration_credential_verification_method_invalid");
  }
  const publicKeyBytes = decodeMultikey(method.publicKeyMultibase);
  const publicKey = crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: publicKeyBytes.toString("base64url") },
    format: "jwk",
  });
  const proofConfig = structuredClone(proof);
  delete proofConfig.proofValue;
  const unsecured = structuredClone(credential);
  delete unsecured.proof;
  const signatureInput = Buffer.concat([
    crypto.createHash("sha256").update(canonicalJson(proofConfig)).digest(),
    crypto.createHash("sha256").update(canonicalJson(unsecured)).digest(),
  ]);
  if (!crypto.verify(null, signatureInput, publicKey, decodeBase58Multibase(proof.proofValue))) {
    throw new Error("service_registration_credential_signature_invalid");
  }
  const subject = credential?.credentialSubject;
  const resourceDid = resourcePackage?.resourceDid ?? resourcePackage?.did;
  const status = credential?.credentialStatus;
  if (typeof credential?.id !== "string"
    || status?.type !== "OANCredentialStatus"
    || status?.credentialId !== credential.id
    || status?.subjectDid !== resourceDid
    || status?.issuerDid !== issuer
    || typeof status?.id !== "string") {
    throw new Error("service_registration_credential_status_invalid");
  }
  let statusUrl: URL;
  try {
    statusUrl = new URL(status.id);
  } catch {
    throw new Error("service_registration_credential_status_invalid");
  }
  if (!(["http:", "https:"].includes(statusUrl.protocol))
    || statusResponse?.credentialId !== credential.id
    || statusResponse?.subjectDid !== resourceDid
    || statusResponse?.issuerDid !== issuer) {
    throw new Error("service_registration_credential_status_invalid");
  }
  if ((statusResponse?.state ?? statusResponse?.status) !== "active") {
    throw new Error("service_registration_credential_status_not_active");
  }
  if (subject?.id !== resourceDid || (subject?.resourceDid ?? resourceDid) !== resourceDid) {
    throw new Error("service_registration_credential_subject_mismatch");
  }
  if (subject?.resourceType !== resourcePackage?.resourceType) throw new Error("service_registration_credential_resource_type_mismatch");
  const documentHash = stripSha256(resourcePackage?.didDocumentHash ?? `sha256:${sha256(resourcePackage?.didDocument ?? {})}`);
  if (stripSha256(subject?.didDocumentHash) !== documentHash) throw new Error("service_registration_credential_did_document_hash_mismatch");
  if (resourcePackage?.metadataHash && stripSha256(subject?.metadataHash) !== stripSha256(resourcePackage.metadataHash)) {
    throw new Error("service_registration_credential_metadata_hash_mismatch");
  }
  return { type: [...types].sort(), issuer, subject: resourceDid };
}

function credentialTypes(credential: any): Set<string> {
  if (Array.isArray(credential?.type)) return new Set(credential.type.map(String));
  return credential?.type ? new Set([String(credential.type)]) : new Set();
}

function parseTimestamp(value: unknown, code: string): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) throw new Error(code);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error(code);
  return parsed;
}

function sameArray(actual: unknown, expected: readonly string[]): boolean {
  return Array.isArray(actual) && actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function canonicalJson(value: any): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
}

function sha256(value: unknown): string {
  return crypto.createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function stripSha256(value: unknown): string {
  return String(value ?? "").replace(/^sha256:/, "");
}

function decodeMultikey(value: string): Buffer {
  const decoded = decodeBase58Multibase(value);
  if (decoded.length !== 34 || !decoded.subarray(0, 2).equals(multikeyPrefix)) {
    throw new Error("service_registration_credential_verification_method_invalid");
  }
  return decoded.subarray(2);
}

function decodeBase58Multibase(value: string): Buffer {
  if (!value.startsWith("z")) throw new Error("service_registration_credential_proof_invalid");
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = 0n;
  for (const character of value.slice(1)) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("service_registration_credential_proof_invalid");
    number = number * 58n + BigInt(index);
  }
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.push(Number(number & 0xffn));
    number >>= 8n;
  }
  bytes.reverse();
  const leading = value.slice(1).match(/^1*/)?.[0].length ?? 0;
  return Buffer.concat([Buffer.alloc(leading), Buffer.from(bytes)]);
}
