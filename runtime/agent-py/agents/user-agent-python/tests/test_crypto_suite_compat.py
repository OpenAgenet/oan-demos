# Copyright (c) 2026 OpenAgenet contributors
#
# Initial author: JINLIANG XU
# Email: jlxufly@gmail.com

from __future__ import annotations

import base64
import copy
import hashlib
import json
import sys
import unittest
from datetime import UTC, datetime
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC_ROOT = PROJECT_ROOT / "src"
if str(SRC_ROOT) not in sys.path:
    sys.path.insert(0, str(SRC_ROOT))

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from user_agent.main import (
    canonical_json,
    crypto_suite_from_proof,
    crypto_suite_from_verification_method,
    ensure_candidate_matches_verified_package,
    payload_hash,
    signature_input,
    sign_value,
    verify_proof_payload,
    verify_service_registration_credential,
    verify_signed_value,
)


def b64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def base58_encode(value: bytes) -> str:
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    number = int.from_bytes(value, "big")
    encoded = ""
    while number:
        number, remainder = divmod(number, 58)
        encoded = alphabet[remainder] + encoded
    return "1" * (len(value) - len(value.lstrip(b"\x00"))) + (encoded or "1")


class UserAgentCryptoSuiteCompatTests(unittest.TestCase):
    def setUp(self) -> None:
        private_key = Ed25519PrivateKey.generate()
        public_key = private_key.public_key()
        private_bytes = private_key.private_bytes_raw()
        public_bytes = public_key.public_bytes_raw()
        did = "did:oan:AGUS:7YpQm9Kx2VnRb6Ts3WfHa4Cd5Ej8LgNz"
        self.key_id = f"{did}#key-1"
        self.keypair = {
            "did": did,
            "keyId": self.key_id,
            "cryptoSuite": "Ed25519Sha256Legacy",
            "privateKeyJwk": {
                "kty": "OKP",
                "crv": "Ed25519",
                "x": b64url_encode(public_bytes),
                "d": b64url_encode(private_bytes),
            },
        }
        self.did_document = {
            "@context": ["https://www.w3.org/ns/did/v1"],
            "id": did,
            "verificationMethod": [
                {
                    "id": self.key_id,
                    "type": "Ed25519VerificationKey2020",
                    "controller": did,
                    "cryptoSuite": "Ed25519Sha256Legacy",
                    "publicKeyJwk": {
                        "kty": "OKP",
                        "crv": "Ed25519",
                        "x": b64url_encode(public_bytes),
                    },
                }
            ],
        }
        self.multikey_id = f"{did}#key-multikey"
        self.registrar_did_document = {
            "@context": ["https://www.w3.org/ns/did/v1"],
            "id": did,
            "verificationMethod": [
                {
                    "id": self.multikey_id,
                    "type": "Multikey",
                    "controller": did,
                    "publicKeyMultibase": "z" + base58_encode(b"\xed\x01" + public_bytes),
                }
            ],
            "assertionMethod": [self.multikey_id],
        }
        self.registration_private_key = private_key

    def test_sign_and_verify_current_self_describing_payload(self) -> None:
        payload = {"hello": "world"}
        signed = sign_value(payload, self.keypair)

        self.assertEqual(signed["proof"]["cryptoSuite"], "Ed25519Sha256Legacy")
        self.assertEqual(signed["proof"]["verificationMethod"], self.key_id)
        self.assertTrue(verify_signed_value(signed, self.did_document))

    def test_verify_historical_payload_without_crypto_metadata(self) -> None:
        payload = {"hello": "world"}
        signed = sign_value(payload, self.keypair)
        legacy = copy.deepcopy(signed)
        legacy["proof"].pop("cryptoSuite", None)
        legacy["proof"].pop("hashAlgorithm", None)
        legacy["proof"].pop("verificationMethod", None)

        self.assertEqual(crypto_suite_from_proof(legacy["proof"]), "Ed25519Sha256Legacy")
        self.assertTrue(verify_signed_value(legacy, self.did_document))

    def test_explicit_modern_suite_is_accepted(self) -> None:
        payload = {"hello": "world"}
        modern_keypair = {**self.keypair, "cryptoSuite": "Ed25519Sha256"}
        modern = sign_value(payload, modern_keypair)

        self.assertTrue(verify_signed_value(modern, self.did_document))

    def test_verification_method_prefers_explicit_suite(self) -> None:
        method = copy.deepcopy(self.did_document["verificationMethod"][0])
        method["cryptoSuite"] = "Ed25519Sha256"
        self.assertEqual(
            crypto_suite_from_verification_method(method),
            "Ed25519Sha256",
        )

    def test_payload_hash_matches_legacy_sha256_of_canonical_json(self) -> None:
        payload = {"b": 2, "a": 1}
        expected = __import__("hashlib").sha256(
            canonical_json(payload).encode("utf-8")
        ).hexdigest().encode("utf-8")
        self.assertEqual(payload_hash(payload), expected)

    def test_verify_proof_payload_accepts_legacy_signature_input(self) -> None:
        payload = {"eventHash": "abc123"}
        private_key = Ed25519PrivateKey.from_private_bytes(
            __import__("base64").urlsafe_b64decode(self.keypair["privateKeyJwk"]["d"] + "==")
        )
        proof = {
            "type": "Ed25519Signature2020",
            "creator": self.key_id,
            "created": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "proofPurpose": "assertionMethod",
            "proofValue": b64url_encode(
                private_key.sign(signature_input(payload, "Ed25519Sha256Legacy"))
            ),
            "cryptoSuite": "Ed25519Sha256Legacy",
            "hashAlgorithm": "SHA-256",
            "verificationMethod": self.key_id,
        }
        self.assertTrue(verify_proof_payload(payload, proof, self.did_document))

    def test_candidate_must_match_verified_package_endpoint(self) -> None:
        candidate = {
            "resourceDid": self.did_document["id"],
            "resourceType": "agent_service",
            "services": [
                {
                    "type": "AgentService",
                    "serviceEndpoint": "https://good.example/agent/invoke",
                }
            ],
        }
        package = {
            "resourceDid": self.did_document["id"],
            "resourceType": "agent_service",
            "didDocument": {
                "service": [
                    {
                        "type": "AgentService",
                        "serviceEndpoint": "https://good.example/agent/invoke",
                    }
                ]
            },
        }
        service = ensure_candidate_matches_verified_package(candidate, package)
        self.assertEqual(service["serviceEndpoint"], "https://good.example/agent/invoke")

        bad_candidate = copy.deepcopy(candidate)
        bad_candidate["services"][0]["serviceEndpoint"] = "https://evil.example/agent/invoke"
        with self.assertRaisesRegex(ValueError, "candidate_service_endpoint_mismatch"):
            ensure_candidate_matches_verified_package(bad_candidate, package)

    def test_candidate_accepts_oan_agent_service_type(self) -> None:
        candidate = {
            "resourceDid": self.did_document["id"],
            "resourceType": "agent_service",
            "services": [
                {
                    "type": "OANAgentService",
                    "serviceEndpoint": "https://good.example/agent/invoke",
                }
            ],
        }
        package = {
            "resourceDid": self.did_document["id"],
            "resourceType": "agent_service",
            "didDocument": {
                "service": [
                    {
                        "type": "OANAgentService",
                        "serviceEndpoint": "https://good.example/agent/invoke",
                    }
                ]
            },
        }
        service = ensure_candidate_matches_verified_package(candidate, package)
        self.assertEqual(service["type"], "OANAgentService")
        self.assertEqual(service["serviceEndpoint"], "https://good.example/agent/invoke")

    def test_service_registration_credential_binds_to_verified_package(self) -> None:
        package = {
            "resourceDid": self.did_document["id"],
            "resourceType": "agent_service",
            "didDocument": self.did_document,
            "didDocumentHash": hashlib.sha256(
                canonical_json(self.did_document).encode("utf-8")
            ).hexdigest(),
            "metadataHash": "sha256:abc123",
        }
        credential = {
            "@context": [
                "https://www.w3.org/ns/credentials/v2",
                "https://www.openagenet.xyz/ns/credentials",
            ],
            "id": "urn:oan:credential:resource-registration:test",
            "type": ["VerifiableCredential", "OANResourceRegistrationCredential"],
            "issuer": self.did_document["id"],
            "validFrom": datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "credentialSubject": {
                "id": self.did_document["id"],
                "resourceDid": self.did_document["id"],
                "resourceType": "agent_service",
                "didDocumentHash": package["didDocumentHash"],
                "metadataHash": package["metadataHash"],
            },
            "credentialStatus": {
                "id": "https://registrar.example/credentials/test/status",
                "type": "OANCredentialStatus",
                "credentialId": "urn:oan:credential:resource-registration:test",
                "subjectDid": self.did_document["id"],
                "issuerDid": self.did_document["id"],
            },
            "credentialSchema": {
                "id": "https://www.openagenet.xyz/schemas/credentials/OANResourceRegistrationCredential.json",
                "type": "JsonSchema",
            },
        }
        proof = {
            "@context": [
                "https://www.w3.org/ns/credentials/v2",
                "https://www.openagenet.xyz/ns/credentials",
            ],
            "type": "DataIntegrityProof",
            "cryptosuite": "eddsa-jcs-2022",
            "created": credential["validFrom"],
            "verificationMethod": self.multikey_id,
            "proofPurpose": "assertionMethod",
        }
        proof_hash = hashlib.sha256(canonical_json(proof).encode("utf-8")).digest()
        document_hash = hashlib.sha256(canonical_json(credential).encode("utf-8")).digest()
        signed_credential = {
            **credential,
            "proof": {
                **proof,
                "proofValue": "z" + base58_encode(
                    self.registration_private_key.sign(proof_hash + document_hash)
                ),
            },
        }
        active_status = {
            "issuerDid": self.did_document["id"],
            "credentialId": credential["id"],
            "subjectDid": self.did_document["id"],
            "state": "active",
        }

        check = verify_service_registration_credential(
            signed_credential,
            package,
            self.registrar_did_document,
            active_status,
        )
        self.assertEqual(check["issuer"], self.did_document["id"])
        self.assertEqual(check["subject"], self.did_document["id"])

        tampered = copy.deepcopy(package)
        tampered["resourceDid"] = "did:oan:AGDM:wrong"
        with self.assertRaisesRegex(ValueError, "status_invalid|subject_mismatch"):
            verify_service_registration_credential(signed_credential, tampered, self.registrar_did_document, active_status)

        legacy = copy.deepcopy(signed_credential)
        legacy["@context"][0] = "https://www.w3.org/2018/credentials/v1"
        with self.assertRaisesRegex(ValueError, "context_invalid"):
            verify_service_registration_credential(legacy, package, self.registrar_did_document, active_status)

        old_proof = copy.deepcopy(signed_credential)
        old_proof["proof"]["type"] = "Ed25519Signature2020"
        with self.assertRaisesRegex(ValueError, "proof_invalid"):
            verify_service_registration_credential(old_proof, package, self.registrar_did_document, active_status)

        missing_proof_context = copy.deepcopy(signed_credential)
        missing_proof_context["proof"].pop("@context")
        with self.assertRaisesRegex(ValueError, "proof_invalid"):
            verify_service_registration_credential(
                missing_proof_context, package, self.registrar_did_document, active_status
            )

        jwk_document = copy.deepcopy(self.registrar_did_document)
        jwk_document["verificationMethod"][0]["publicKeyJwk"] = self.did_document["verificationMethod"][0]["publicKeyJwk"]
        with self.assertRaisesRegex(ValueError, "verification_method_invalid"):
            verify_service_registration_credential(signed_credential, package, jwk_document, active_status)

        missing_assertion = copy.deepcopy(self.registrar_did_document)
        missing_assertion["assertionMethod"] = []
        with self.assertRaisesRegex(ValueError, "verification_method_invalid"):
            verify_service_registration_credential(signed_credential, package, missing_assertion, active_status)

        wrong_multicodec = copy.deepcopy(self.registrar_did_document)
        raw_key = self.registration_private_key.public_key().public_bytes_raw()
        wrong_multicodec["verificationMethod"][0]["publicKeyMultibase"] = "z" + base58_encode(b"\xec\x01" + raw_key)
        with self.assertRaisesRegex(ValueError, "verification_method_invalid"):
            verify_service_registration_credential(signed_credential, package, wrong_multicodec, active_status)

        tampered_subject = copy.deepcopy(signed_credential)
        tampered_subject["credentialSubject"]["metadataHash"] = "sha256:tampered"
        with self.assertRaises(Exception):
            verify_service_registration_credential(tampered_subject, package, self.registrar_did_document, active_status)

        expired = copy.deepcopy(signed_credential)
        expired["validUntil"] = "2020-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "credential_expired"):
            verify_service_registration_credential(expired, package, self.registrar_did_document, active_status)

        for state in ["revoked", "unknown"]:
            inactive_status = {**active_status, "state": state}
            with self.assertRaisesRegex(ValueError, "status_not_active"):
                verify_service_registration_credential(
                    signed_credential, package, self.registrar_did_document, inactive_status
                )


if __name__ == "__main__":
    unittest.main()
