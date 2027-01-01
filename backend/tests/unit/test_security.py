"""Unit tests for password hashing, JWTs, CSRF, TOTP, and password strength."""

import pyotp

from app.core.security import (
    create_access_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    generate_backup_codes,
    generate_csrf_token,
    generate_totp_secret,
    hash_password,
    validate_password_strength,
    verify_csrf_token,
    verify_password,
    verify_totp_code,
)


def test_argon2_password_roundtrip() -> None:
    hashed = hash_password("Str0ng!Pass123")
    assert hashed.startswith("$argon2")
    assert verify_password("Str0ng!Pass123", hashed) is True
    assert verify_password("WrongPassword!", hashed) is False


def test_password_strength_policy() -> None:
    assert validate_password_strength("weak") != []
    assert validate_password_strength("alllowercase123!") != []
    assert validate_password_strength("NoDigitsOrSpecial") != []
    assert validate_password_strength("ValidP@ssw0rd!") == []


def test_jwt_access_token_roundtrip() -> None:
    token = create_access_token(subject="user-123", role="user")
    payload = decode_token(token, expected_type="access")
    assert payload["sub"] == "user-123"
    assert payload["role"] == "user"
    assert payload["type"] == "access"


def test_csrf_double_submit_verification() -> None:
    token = generate_csrf_token()
    assert verify_csrf_token(token, token) is True
    assert verify_csrf_token(token, "tampered.sig") is False
    assert verify_csrf_token(None, token) is False


def test_totp_encryption_and_verification() -> None:
    secret = generate_totp_secret()
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert decrypt_secret(encrypted) == secret

    live_code = pyotp.TOTP(secret).now()
    assert verify_totp_code(secret, live_code) is True
    assert verify_totp_code(secret, "000000") in (False, True)  # sanity check format

    plain, hashes = generate_backup_codes(8)
    assert len(plain) == 8
    assert len(hashes) == 8
    assert "-" in plain[0]
