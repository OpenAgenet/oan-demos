// Copyright (c) 2026 OpenAgenet contributors
//
// Initial author: JINLIANG XU
// Email: jlxufly@gmail.com

import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { verifyCurrentResourceRegistrationCredential } from "../src/server/current-credential.js";

const context = [
  "https://www.w3.org/ns/credentials/v2",
  "https://www.openagenet.xyz/ns/credentials",
];
const issuer = "did:oan:INRG:6HkPq7Vm3RdT9Ya2WcX8Ns4Bf6GjLeZu";
const subject = "did:oan:AGDM:5HkPq7Vm3RdT9Ya2WcX8Ns4Bf6GjLeZu";
const privateKeyJwk = {
  kty: "OKP",
  crv: "Ed25519",
  d: "nWGxne_9Wm-2iBE5YB_DJ77j8l_uFZxA7pY9n7o8lOE",
  x: "bIWse64ejDbFqk_oLVrUMY62tQX0ggU_ICp_Li4vB_M",
};
const methodId = `${issuer}#key-multikey`;
const publicKeyBytes = Buffer.from(privateKeyJwk.x, "base64url");
const didDocument = {
  id: issuer,
  verificationMethod: [{
    id: methodId,
    type: "Multikey",
    controller: issuer,
    publicKeyMultibase: encodeBase58Multibase(Buffer.concat([Buffer.from([0xed, 0x01]), publicKeyBytes])),
  }],
  assertionMethod: [methodId],
};
const resourcePackage = {
  resourceDid: subject,
  resourceType: "agent_service",
  didDocumentHash: `sha256:${"a".repeat(64)}`,
  metadataHash: `sha256:${"b".repeat(64)}`,
};

test("TypeScript consumer accepts the current credential and rejects tamper, expiry and inactive status", () => {
  const credential = signedCredential();
  const active = status("active");
  assert.equal(
    verifyCurrentResourceRegistrationCredential(credential, resourcePackage, didDocument, active).subject,
    subject,
  );

  const tampered = structuredClone(credential);
  tampered.credentialSubject.metadataHash = `sha256:${"c".repeat(64)}`;
  assert.throws(
    () => verifyCurrentResourceRegistrationCredential(tampered, resourcePackage, didDocument, active),
    /signature_invalid/,
  );

  const expired = signedCredential("2020-01-01T00:00:00.000Z");
  assert.throws(
    () => verifyCurrentResourceRegistrationCredential(expired, resourcePackage, didDocument, active),
    /credential_expired/,
  );

  for (const state of ["revoked", "unknown"]) {
    assert.throws(
      () => verifyCurrentResourceRegistrationCredential(credential, resourcePackage, didDocument, status(state)),
      /status_not_active/,
    );
  }
});

test("TypeScript consumer rejects historical fields, wrong Schema and non-Multikey methods", () => {
  const active = status("active");
  const historical = { ...signedCredential(), issuanceDate: "2026-11-29T00:00:00.000Z" };
  assert.throws(
    () => verifyCurrentResourceRegistrationCredential(historical, resourcePackage, didDocument, active),
    /legacy_time_invalid/,
  );
  const wrongSchema = structuredClone(signedCredential());
  wrongSchema.credentialSchema.id = "https://example.invalid/schema";
  assert.throws(
    () => verifyCurrentResourceRegistrationCredential(wrongSchema, resourcePackage, didDocument, active),
    /schema_invalid/,
  );
  const wrongDocument = structuredClone(didDocument);
  wrongDocument.verificationMethod[0].publicKeyMultibase = encodeBase58Multibase(
    Buffer.concat([Buffer.from([0xec, 0x01]), publicKeyBytes]),
  );
  assert.throws(
    () => verifyCurrentResourceRegistrationCredential(signedCredential(), resourcePackage, wrongDocument, active),
    /verification_method_invalid/,
  );
});

function signedCredential(validUntil?: string): any {
  const credential: any = {
    "@context": context,
    id: "urn:oan:credential:resource-registration:test",
    type: ["VerifiableCredential", "OANResourceRegistrationCredential"],
    issuer,
    validFrom: "2026-11-29T00:00:00.000Z",
    ...(validUntil ? { validUntil } : {}),
    credentialSubject: {
      id: subject,
      resourceDid: subject,
      resourceType: "agent_service",
      didDocumentHash: resourcePackage.didDocumentHash,
      metadataHash: resourcePackage.metadataHash,
    },
    credentialStatus: {
      id: "https://registrar.example/credentials/status-id/status",
      type: "OANCredentialStatus",
      credentialId: "urn:oan:credential:resource-registration:test",
      subjectDid: subject,
      issuerDid: issuer,
    },
    credentialSchema: {
      id: "https://www.openagenet.xyz/schemas/credentials/OANResourceRegistrationCredential.json",
      type: "JsonSchema",
    },
  };
  const proof: any = {
    "@context": context,
    type: "DataIntegrityProof",
    cryptosuite: "eddsa-jcs-2022",
    created: "2026-11-29T00:00:00.000Z",
    verificationMethod: methodId,
    proofPurpose: "assertionMethod",
  };
  const signatureInput = Buffer.concat([
    crypto.createHash("sha256").update(canonicalJson(proof)).digest(),
    crypto.createHash("sha256").update(canonicalJson(credential)).digest(),
  ]);
  const signature = crypto.sign(null, signatureInput, crypto.createPrivateKey({ key: privateKeyJwk, format: "jwk" }));
  return { ...credential, proof: { ...proof, proofValue: encodeBase58Multibase(signature) } };
}

function status(state: string): any {
  return {
    issuerDid: issuer,
    credentialId: "urn:oan:credential:resource-registration:test",
    subjectDid: subject,
    state,
  };
}

function canonicalJson(value: any): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
}

function encodeBase58Multibase(value: Buffer): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = BigInt(`0x${value.toString("hex")}`);
  let encoded = "";
  while (number > 0n) {
    const remainder = Number(number % 58n);
    encoded = alphabet[remainder] + encoded;
    number /= 58n;
  }
  let leading = 0;
  while (leading < value.length && value[leading] === 0) leading += 1;
  return `z${"1".repeat(leading)}${encoded}`;
}
