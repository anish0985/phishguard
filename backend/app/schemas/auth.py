"""Pydantic schemas for authentication, 2FA, and user preferences."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.core.security import validate_password_strength
from app.models.user import ThemeChoice, UserRole


class MessageResponse(BaseModel):
    message: str
    dev_verify_url: str | None = None


class SignupRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_passwords(self) -> "SignupRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        errors = validate_password_strength(self.password)
        if errors:
            raise ValueError(" ".join(errors))
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    totp_code: str | None = Field(default=None, max_length=16)


class TwoFactorLoginVerifyRequest(BaseModel):
    challenge_token: str = Field(min_length=10)
    code: str = Field(min_length=6, max_length=16)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_passwords(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        errors = validate_password_strength(self.new_password)
        if errors:
            raise ValueError(" ".join(errors))
        return self


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_passwords(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        errors = validate_password_strength(self.new_password)
        if errors:
            raise ValueError(" ".join(errors))
        return self


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class TwoFactorSetupResponse(BaseModel):
    secret: str
    provisioning_uri: str
    qr_data_uri: str
    backup_codes: list[str]


class TwoFactorVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=16)


class TwoFactorDisableRequest(BaseModel):
    password: str | None = Field(default=None, max_length=128)
    code: str = Field(min_length=6, max_length=16)


class GoogleCodeExchangeRequest(BaseModel):
    code: str = Field(min_length=4)
    state: str | None = None


class UserPreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    theme: ThemeChoice
    reduce_effects: bool
    language: str
    save_scan_history: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    name: str
    role: UserRole
    is_verified: bool
    totp_enabled: bool
    theme: ThemeChoice
    created_at: datetime
    preferences: UserPreferencesOut | None = None


class AuthTokenResponse(BaseModel):
    access_token: str | None = None
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = 900
    requires_2fa: bool = False
    challenge_token: str | None = None
    user: UserOut | None = None


class UserProfileUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class UserPreferencesUpdate(BaseModel):
    theme: ThemeChoice | None = None
    reduce_effects: bool | None = None
    language: str | None = Field(default=None, min_length=2, max_length=10)
    save_scan_history: bool | None = None


class DeleteAccountRequest(BaseModel):
    password: str | None = Field(default=None, max_length=128)
    confirm_text: Literal["DELETE"]
