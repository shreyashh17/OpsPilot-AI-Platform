from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings
from app.schemas import UserOut, UserRole


security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


# Seeded demo directory for local authentication (passwords hashed with bcrypt)
_DEFAULT_PASSWORD_HASH = hash_password("OpsPilot@2026")

USER_DIRECTORY: dict[str, dict] = {
    "employee.a@alloinnoware.com": {
        "user_id": "EMP-A",
        "name": "Employee A",
        "email": "employee.a@alloinnoware.com",
        "role": "employee",
        "department": "Daily Operations",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
    "employee.b@alloinnoware.com": {
        "user_id": "EMP-B",
        "name": "Employee B",
        "email": "employee.b@alloinnoware.com",
        "role": "employee",
        "department": "Portal Operations",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
    "employee.c@alloinnoware.com": {
        "user_id": "EMP-C",
        "name": "Employee C",
        "email": "employee.c@alloinnoware.com",
        "role": "employee",
        "department": "Portal Operations",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
    "employee.d@alloinnoware.com": {
        "user_id": "EMP-D",
        "name": "Employee D",
        "email": "employee.d@alloinnoware.com",
        "role": "employee",
        "department": "Compliance & Portal Ops",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
    "manager@alloinnoware.com": {
        "user_id": "MGR-01",
        "name": "Operations Manager",
        "email": "manager@alloinnoware.com",
        "role": "manager",
        "department": "AI Operations Management",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
    "leadership@alloinnoware.com": {
        "user_id": "LDR-01",
        "name": "Founder's Office Leadership",
        "email": "leadership@alloinnoware.com",
        "role": "leadership",
        "department": "Founder's Office",
        "password_hash": _DEFAULT_PASSWORD_HASH,
    },
}


def authenticate_user(email: str, password: str) -> Optional[UserOut]:
    normalized = email.strip().lower()
    record = USER_DIRECTORY.get(normalized)
    if not record:
        return None
    if not verify_password(password, record["password_hash"]):
        return None
    return UserOut(
        user_id=record["user_id"],
        name=record["name"],
        email=record["email"],
        role=record["role"],
        department=record["department"],
    )


def create_access_token(user: UserOut) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.email,
        "user_id": user.user_id,
        "name": user.name,
        "role": user.role,
        "department": user.department,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_ack_token(alert_id: str, manager_email: str) -> str:
    """Create a signed single-purpose token for authenticated manager acknowledgement links."""
    now = datetime.now(timezone.utc)
    payload = {
        "purpose": "manager_ack",
        "alert_id": alert_id,
        "manager_email": manager_email.lower(),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=7)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def verify_ack_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        if payload.get("purpose") != "manager_ack":
            raise HTTPException(status_code=403, detail="Invalid acknowledgement token purpose")
        return payload
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or expired acknowledgement token: {exc}")


def decode_access_token(token: str) -> UserOut:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        email = payload.get("sub", "").lower()
        # Re-verify against server directory so role/identity cannot be forged
        record = USER_DIRECTORY.get(email)
        if not record:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unknown user identity")
        return UserOut(
            user_id=record["user_id"],
            name=record["name"],
            email=record["email"],
            role=record["role"],
            department=record["department"],
        )
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session token")


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> UserOut:
    if credentials is None or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return decode_access_token(credentials.credentials)


def require_roles(allowed_roles: Iterable[UserRole]):
    allowed = set(allowed_roles)

    async def _dependency(user: UserOut = Depends(get_current_user)) -> UserOut:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized for this resource",
            )
        return user

    return _dependency
